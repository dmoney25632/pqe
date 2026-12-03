/** Colourful terminal renderers for scan and domain-check results. */
import { join, relative } from "node:path";
import type { DomainCheckResult, Finding, ScanResult, Severity } from "@pqe/core";
import { algorithmName, learnUrl, PRIMITIVE_LABEL, RISK_LABEL, SEVERITIES, sortFindings } from "@pqe/core/mcp";
import { getAlgorithm } from "@pqe/core/knowledge";
import { box, type Colors, safe, termWidth, wrap } from "./ui";

export function severityColor(s: Severity, c: Colors): (t: string) => string {
  switch (s) {
    case "critical":
      return (t) => c.bold(c.red(t));
    case "high":
      return c.red;
    case "medium":
      return c.yellow;
    case "low":
      return c.blue;
    default:
      return c.dim;
  }
}

export function gradeColor(g: string, c: Colors): (t: string) => string {
  return g === "A" || g === "B" ? c.green : g === "C" ? c.yellow : c.red;
}

/** Path to show for a finding: relative to the current directory, so terminals/editors can open file:line:col. */
export function displayPath(r: ScanResult, f: Finding, cwd = process.cwd()): string {
  if (r.root === "(memory)") return safe(f.file);
  const abs = join(r.root, f.file);
  const rel = relative(cwd, abs);
  return safe(rel && !rel.startsWith("..") ? rel : abs);
}

export interface RenderScanOptions {
  /** Show every finding (default: up to `perGroup` per severity). */
  all?: boolean;
  perGroup?: number;
  cwd?: string;
  version?: string;
}

export function renderScan(r: ScanResult, c: Colors, o: RenderScanOptions = {}): string {
  const width = termWidth();
  const s = r.summary;
  const perGroup = o.all ? Infinity : (o.perGroup ?? 15);
  const out: string[] = [];
  const gc = gradeColor(s.grade, c);

  const sev = SEVERITIES.filter((k) => s.bySeverity[k] > 0)
    .map((k) => severityColor(k, c)(`${s.bySeverity[k]} ${k}`))
    .join(c.dim("  ·  "));
  const secs = r.durationMs < 1000 ? `${r.durationMs} ms` : `${(r.durationMs / 1000).toFixed(1)} s`;
  out.push("");
  out.push(
    box(
      [
        `${c.bold("pqe")} ${c.dim("post-quantum readiness")}${o.version ? c.dim(`  v${o.version}`) : ""}`,
        "",
        `${gc(c.bold(` Grade ${s.grade} `))}  ${c.bold(String(s.score))}${c.dim("/100")}`,
        wrap(s.headline, Math.min(70, width - 8)).split("\n").join("\n"),
        "",
        c.dim(`${s.filesScanned} files scanned${s.filesSkipped ? `, ${s.filesSkipped} skipped` : ""} in ${secs}`),
        `${s.findings} finding${s.findings === 1 ? "" : "s"}${sev ? "  " + sev : ""}`,
      ].flatMap((l) => l.split("\n")),
      c,
      gc,
    ),
  );

  if (!r.findings.length) {
    out.push("");
    out.push(c.green("  No quantum-vulnerable cryptography found by pqe's rules."));
    out.push(
      c.dim(
        "  " + wrap("That isn't proof of safety: crypto also lives in dependencies, TLS terminators, KMS/HSMs and protocols. Check your endpoints with `pqe check <domain>`.", width - 4, "  "),
      ),
    );
    out.push("");
    return out.join("\n");
  }

  const sorted = sortFindings(r.findings);
  const seen = new Map<string, string>();
  for (const level of SEVERITIES) {
    const group = sorted.filter((f) => f.severity === level);
    if (!group.length) continue;
    const col = severityColor(level, c);
    out.push("");
    out.push(`  ${col(c.inverse(` ${level.toUpperCase()} `))} ${c.dim(String(group.length))}`);
    for (const f of group.slice(0, perGroup)) {
      const key = `${f.ruleId}|${f.message}|${f.remediation?.summary ?? ""}`;
      const first = seen.get(key);
      if (!first) seen.set(key, `${displayPath(r, f, o.cwd)}:${f.line}`);
      out.push(renderFinding(r, f, c, width, o.cwd, first));
    }
    if (group.length > perGroup) {
      out.push(c.dim(`    … ${group.length - perGroup} more ${level} finding${group.length - perGroup === 1 ? "" : "s"} (use --all, or --json / --md for the full list)`));
    }
  }

  if (r.inventory.length) {
    out.push("");
    out.push(`  ${c.bold("Crypto inventory")}`);
    for (const inv of r.inventory.slice().sort((a, b) => b.count - a.count).slice(0, 12)) {
      const a = getAlgorithm(inv.algorithmId);
      const risk = a ? a.quantumRisk : undefined;
      const mark = inv.algorithmId === "crypto-library" ? c.dim("•") :
        risk === "broken" ? c.red("✗") : risk === "classically-broken" ? c.red("!") : risk === "weakened" ? c.yellow("~") : risk ? c.green("✓") : c.dim("?");
      const label = inv.algorithmId === "crypto-library" ? c.dim("inventory only") : a ? c.dim(RISK_LABEL[a.quantumRisk]) : "";
      out.push(`    ${mark} ${(a?.name ?? inv.algorithmId).padEnd(18)} ${String(inv.count).padStart(4)}× ${c.dim(`in ${inv.files} file${inv.files === 1 ? "" : "s"}`)}  ${label}`);
    }
  }

  if (r.warnings.length) {
    out.push("");
    out.push(c.yellow(`  ${r.warnings.length} warning${r.warnings.length === 1 ? "" : "s"}: `) + c.dim(r.warnings.slice(0, 3).map(safe).join("; ")));
  }

  const top = r.inventory.slice().sort((a, b) => b.count - a.count)[0];
  out.push("");
  out.push(`  ${c.bold("Next")}`);
  const next: [string, string][] = [];
  if (top) next.push([`pqe explain ${top.algorithmId}`, "why it's at risk and what replaces it"]);
  next.push(["pqe scan --cbom -o cbom.json", "crypto bill of materials (CycloneDX)"]);
  next.push(["npx -y pqe mcp", "let your AI assistant triage and fix these"]);
  const w = Math.max(...next.map(([cmd]) => cmd.length)) + 2;
  for (const [cmd, what] of next) out.push(`    ${c.cyan(cmd.padEnd(w))}${c.dim(what)}`);
  out.push(`    ${c.dim(learnUrl())}`);
  out.push(c.dim("  Tip: bigger RSA/ECC keys don't fix quantum risk. Migrate to ML-KEM / ML-DSA."));
  out.push("");
  return out.join("\n");
}

function renderFinding(r: ScanResult, f: Finding, c: Colors, width: number, cwd?: string, sameAs?: string): string {
  const path = `${displayPath(r, f, cwd)}:${f.line}:${f.column}`;
  // Library inventory makes no safety claim: never label it "quantum-resistant".
  const tags = f.algorithmId === "crypto-library" ? ["dependency inventory"] : [PRIMITIVE_LABEL[f.primitive] ?? f.primitive, RISK_LABEL[f.quantumRisk]];
  if (f.inTestOrVendor) tags.push("test");
  if (f.confidence !== "high") tags.push(`${f.confidence} confidence`);
  const lines = [`    ${c.bold(path)}  ${f.title} ${c.dim(`· ${tags.join(" · ")}`)}`];
  if (f.snippet) {
    const s = safe(f.snippet);
    const snip = s.length > width - 12 ? s.slice(0, width - 13) + "…" : s;
    lines.push(`      ${c.dim("│")} ${c.cyan(snip)}`);
  }
  if (sameAs) {
    lines.push(`      ${c.dim(`same issue as ${sameAs}`)}`);
    return lines.join("\n");
  }
  const ind = "           ";
  if (f.message) lines.push(`      ${c.dim("why")}  ${wrap(f.message, width - 13, ind)}`);
  if (f.remediation?.summary) {
    const to = f.remediation.replaceWith?.length ? ` → ${f.remediation.replaceWith.map(algorithmName).join(" or ")}` : "";
    lines.push(`      ${c.green("fix")}  ${wrap(f.remediation.summary + to, width - 13, ind)}`);
  }
  return lines.join("\n");
}

export function renderDomain(r: DomainCheckResult, c: Colors): string {
  const out: string[] = [""];
  const target = `${r.host}${r.port === 443 ? "" : `:${r.port}`}`;
  if (!r.reachable) {
    out.push(box([`${c.bold(safe(target))}`, c.red("Unreachable"), r.error ? c.dim(safe(r.error)) : ""].filter(Boolean), c, c.red));
    out.push("");
    return out.join("\n");
  }
  const gc = gradeColor(r.grade, c);
  out.push(
    box(
      [
        `${c.bold(safe(target))}  ${c.dim("post-quantum TLS check")}`,
        "",
        `${gc(c.bold(` Grade ${r.grade} `))}  ${c.bold(String(r.score))}${c.dim("/100")}`,
        ...wrap(r.headline, 70).split("\n"),
      ],
      c,
      gc,
    ),
  );
  const yes = (b: boolean | undefined, good = true) => (b === undefined ? c.dim("not tested") : b === good ? c.green(b ? "yes" : "no") : c.red(b ? "yes" : "no"));
  const pq = [r.pq.x25519mlkem768 ? "X25519MLKEM768" : "", r.pq.x25519kyber768Draft ? "X25519Kyber768 (draft)" : "", ...r.pq.otherGroups].filter(Boolean);
  out.push("");
  out.push(`  ${"PQ key exchange".padEnd(20)} ${r.pq.x25519mlkem768 ? c.green(`yes  ${pq.join(", ")}`) : pq.length ? c.yellow(`partial  ${pq.join(", ")}`) : c.red("no")}`);
  if (r.pq.negotiatedGroup) out.push(`  ${"Negotiated group".padEnd(20)} ${safe(r.pq.negotiatedGroup)}`);
  out.push(`  ${"TLS version".padEnd(20)} ${safe(r.tls.version ?? "unknown")}${r.tls.cipher ? c.dim(`  ${safe(r.tls.cipher)}`) : ""}`);
  out.push(`  ${"TLS 1.3".padEnd(20)} ${yes(r.tls.supportsTls13)}`);
  out.push(`  ${"Legacy TLS 1.0/1.1".padEnd(20)} ${yes(r.tls.acceptsLegacyTls, false)}`);
  if (r.certificate) {
    const k = r.certificate;
    out.push(`  ${"Certificate".padEnd(20)} ${safe(k.curve ? `${k.keyType} ${k.curve}` : `${k.keyType}${k.keyBits ? `-${k.keyBits}` : ""}`)}${k.signatureAlgorithm ? c.dim(`  signed ${safe(k.signatureAlgorithm)}`) : ""}`);
    out.push(`  ${"".padEnd(20)} ${c.dim(`${safe(k.issuer)} · expires in ${k.daysRemaining} days`)}`);
  }
  if (r.notes.length) {
    out.push("");
    const icon = { good: c.green("✓"), warn: c.yellow("!"), bad: c.red("✗"), info: c.blue("i") };
    const w = termWidth();
    for (const n of r.notes) {
      out.push(`  ${icon[n.level]} ${c.bold(safe(n.title))}`);
      if (n.detail) out.push(`    ${c.dim(wrap(safe(n.detail), w - 6, "    "))}`);
    }
  }
  out.push("");
  if (!r.pq.x25519mlkem768 && !r.notes.some((n) => /decrypt/i.test(n.detail))) {
    out.push(c.dim("  " + wrap("Without hybrid PQ key exchange, traffic recorded today could be decrypted by a future quantum computer (harvest now, decrypt later). Turning on X25519MLKEM768 is usually a TLS library, CDN or load-balancer setting.", termWidth() - 4, "  ")));
  }
  out.push(c.dim(`  ${learnUrl()}`));
  out.push("");
  return out.join("\n");
}
