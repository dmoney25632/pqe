/**
 * The default `pqe scan` report: a grade, a plain-English verdict, four counts and the top few
 * issues grouped by kind. Every finding, line by line, is one flag away (`--details`).
 */
import { suppressedLine, type Finding, type ScanResult } from "@pqe/core";
import { algorithmName, learnUrl, PRIMITIVE_LABEL } from "@pqe/core/mcp";
import { displayPath, gradeColor, mostUrgentAlgorithm } from "./render";
import { box, type Colors, safe, termWidth, wrap } from "./ui";

/** What each grade means, in plain words. */
export const VERDICT: Record<string, string> = {
  A: "Quantum-ready",
  B: "Nearly ready",
  C: "Some work to do",
  D: "Needs work",
  F: "Not ready yet",
};

/** The four buckets a finding can fall into, most urgent first. */
export type Bucket = "first" | "now" | "plan" | "good";

const URGENT_PRIMITIVES = new Set(["key-exchange", "public-key-encryption"]);
const SEVERITY_RANK = { critical: 4, high: 3, medium: 2, low: 1, info: 0 } as const;
const BUCKET_RANK: Record<Bucket, number> = { first: 3, now: 2, plan: 1, good: 0 };

export function bucketOf(f: Finding): Bucket | undefined {
  if (f.algorithmId === "crypto-library" || f.ruleId.startsWith("dep.")) return undefined; // inventory, not a verdict
  if (f.quantumRisk === "safe" || f.quantumRisk === "pq-safe") return "good";
  if (f.quantumRisk === "classically-broken") return "now";
  if (f.quantumRisk === "broken" && URGENT_PRIMITIVES.has(f.primitive)) return "first";
  return "plan"; // broken signatures, certificates and keys; weakened (Grover) symmetric crypto
}

interface Group {
  key: string;
  label: string;
  bucket: Bucket;
  findings: Finding[];
  rank: number;
}

/** Group open, not-good findings by algorithm and job, most urgent first. */
export function issueGroups(open: Finding[]): Group[] {
  const groups = new Map<string, Group>();
  for (const f of open) {
    const bucket = bucketOf(f);
    if (!bucket || bucket === "good") continue;
    const key = `${f.algorithmId}|${f.primitive}`;
    let g = groups.get(key);
    if (!g) {
      const job = PRIMITIVE_LABEL[f.primitive] ?? f.primitive;
      const name = algorithmName(f.algorithmId);
      groups.set(key, (g = { key, label: name.toLowerCase().includes(job.split(" ")[0]!) ? name : `${name} ${job}`, bucket, findings: [], rank: 0 }));
    }
    g.findings.push(f);
    if (BUCKET_RANK[bucket] > BUCKET_RANK[g.bucket]) g.bucket = bucket;
  }
  for (const g of groups.values()) {
    const worst = Math.max(...g.findings.map((f) => SEVERITY_RANK[f.severity]));
    const inCode = g.findings.filter((f) => !f.inTestOrVendor).length;
    // Bucket, then severity, then whether it's in real code, then how often.
    g.rank = BUCKET_RANK[g.bucket] * 1e9 + worst * 1e7 + (inCode > 0 ? 1e6 : 0) + Math.min(g.findings.length, 999_999);
  }
  return [...groups.values()].sort((a, b) => b.rank - a.rank);
}

export interface SummaryOptions {
  cwd?: string;
  version?: string;
  /** How many issue groups to list (default 5). */
  top?: number;
}

export function renderScanSummary(r: ScanResult, c: Colors, o: SummaryOptions = {}): string {
  const width = Math.min(termWidth(), 100);
  const s = r.summary;
  const gc = gradeColor(s.grade, c);
  const out: string[] = [""];
  const secs = r.durationMs < 1000 ? `${r.durationMs} ms` : `${(r.durationMs / 1000).toFixed(1)} s`;

  out.push(
    box(
      [
        `${c.bold("pqe")} ${c.dim("post-quantum readiness")}${o.version ? c.dim(`  v${o.version}`) : ""}`,
        "",
        `${gc(c.bold(c.inverse(` Grade ${s.grade} `)))}  ${c.bold(VERDICT[s.grade] ?? "")}  ${c.dim(`${s.score}/100`)}`,
        "",
        c.dim(`${s.filesScanned} file${s.filesScanned === 1 ? "" : "s"} checked in ${secs}`),
      ],
      c,
      gc,
    ),
  );

  const open = r.findings.filter((f) => !f.suppression);
  const count = (b: Bucket) => open.filter((f) => bucketOf(f) === b);
  const rows: { b: Bucket; icon: string; label: string; what: string }[] = [
    { b: "first", icon: c.red("✗"), label: c.red(c.bold("Fix first")), what: "quantum-breakable key exchange or encryption: data sent today can be decrypted later" },
    { b: "now", icon: c.red("!"), label: c.red("Fix now"), what: "broken today, no quantum computer needed (MD5, SHA-1, DES, TLS 1.0, small RSA keys)" },
    { b: "plan", icon: c.yellow("~"), label: c.yellow("Plan to fix"), what: "signatures, certificates and keys to move to post-quantum over time" },
    { b: "good", icon: c.green("✓"), label: c.green("Good"), what: "already post-quantum or quantum-safe" },
  ];

  out.push("");
  out.push(`  ${c.bold("What pqe found")}`);
  const indent = 23; // "  ✗  1234  Fix first    "
  for (const row of rows) {
    const items = count(row.b);
    if (!items.length) continue;
    const tests = items.filter((f) => f.inTestOrVendor).length;
    const n = String(items.length).padStart(5);
    const note = row.b === "good" ? "" : tests && tests < items.length ? c.dim(` (${tests} in tests or examples)`) : tests === items.length ? c.dim(" (all in tests or examples)") : "";
    out.push(`  ${row.icon}${c.bold(n)}  ${row.label}${" ".repeat(Math.max(1, 13 - row.label.replace(/\x1b\[[0-9;]*m/g, "").length))}${c.dim(wrap(row.what, width - indent, " ".repeat(indent)))}${note}`);
  }

  const accepted = (r.suppressed ? r.suppressed.inline + r.suppressed.baseline : 0) || r.findings.filter((f) => f.suppression).length;
  const problems = issueGroups(open);

  if (!problems.length) {
    out.push("");
    out.push(c.green(`  ${accepted ? "Nothing open to fix." : open.some((f) => bucketOf(f) === "good") ? "Nothing to fix: all the cryptography pqe recognised is quantum-safe." : "No quantum-vulnerable cryptography found."}`));
    if (accepted) out.push(acceptedLine(r, accepted, c));
    out.push(c.dim("  " + wrap("Crypto also lives in dependencies, TLS terminators and cloud key services: check your sites with `pqe check <domain>`.", width - 4, "  ")));
    out.push("");
    return out.join("\n");
  }

  const top = o.top ?? 5;
  out.push("");
  out.push(`  ${c.bold("Top issues")}`);
  problems.slice(0, top).forEach((g, i) => {
    const first = g.findings.find((f) => !f.inTestOrVendor) ?? g.findings[0]!;
    const where = `${displayPath(r, first, o.cwd)}:${first.line}`;
    const more = g.findings.length > 1 ? c.dim(` +${g.findings.length - 1} more`) : "";
    const tag = g.bucket === "first" ? c.red("fix first") : g.bucket === "now" ? c.red("fix now") : c.yellow("plan");
    const places = `${g.findings.length} place${g.findings.length === 1 ? "" : "s"}`;
    out.push(`  ${c.bold(`${i + 1}.`)} ${c.bold(safe(g.label))}  ${c.dim("·")} ${places} ${c.dim("·")} ${tag}`);
    out.push(`     ${c.cyan(where)}${more}${first.inTestOrVendor ? c.dim("  (test or example code)") : ""}`);
    const fix = first.remediation?.summary;
    if (fix) {
      const names = (first.remediation.replaceWith ?? []).map(algorithmName);
      const text = names.length && !names.every((n) => fix.includes(n)) ? `${fix} Use ${names.join(" or ")}.` : fix;
      out.push(`     ${c.green("→")} ${wrap(text, width - 8, "       ")}`);
    }
  });
  if (problems.length > top) out.push(c.dim(`     …and ${problems.length - top} more kind${problems.length - top === 1 ? "" : "s"} of issue.`));
  if (accepted) out.push(acceptedLine(r, accepted, c));

  const urgent = mostUrgentAlgorithm(open);
  const next: [string, string][] = [["pqe scan --details", "every finding, with file, line, why and how to fix"]];
  if (urgent) next.push([`pqe explain ${urgent}`, `what ${algorithmName(urgent)} is and what replaces it`]);
  next.push(["npx -y pqe-cli mcp", "let your AI assistant fix these with you"]);
  out.push("");
  out.push(`  ${c.bold("Next")}`);
  const w = Math.max(...next.map(([cmd]) => cmd.length)) + 2;
  for (const [cmd, what] of next) out.push(`    ${c.cyan(cmd.padEnd(w))}${c.dim(what)}`);
  out.push(`    ${c.dim(learnUrl())}`);
  out.push("");
  return out.join("\n");
}

/** Accepted findings lower the grade on purpose (accepting a risk doesn't remove it): say so plainly. */
function acceptedLine(r: ScanResult, n: number, c: Colors): string {
  const them = n === 1 ? "it" : "them";
  const counts = suppressedLine(r) || `${n} finding${n === 1 ? "" : "s"} suppressed`;
  return c.dim("  " + wrap(`${counts}. The grade still includes ${them}: accepting a risk doesn't remove it. See ${them} with --details --show-suppressed.`, Math.min(termWidth(), 100) - 4, "  "));
}
