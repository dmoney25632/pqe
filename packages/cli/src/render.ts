/** Colourful terminal renderers for scan and domain-check results. */
import { join, relative } from "node:path";
import { suppressedLine, type DomainCheckResult, type Finding, type ScanResult, type Severity, type SshCheckResult } from "@pqe/core";
import { algorithmName, learnUrl, PRIMITIVE_LABEL, RISK_LABEL, SEVERITIES, sortFindings } from "@pqe/core/mcp";
import { getAlgorithm } from "@pqe/core/knowledge";
import { box, type Colors, padEnd, safe, termWidth, visibleLength, wrap } from "./ui";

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
        ...(suppressedLine(r) ? [c.dim(`${suppressedLine(r)}${r.findings.some((f) => f.suppression) ? "" : "; --show-suppressed lists them"}`)] : []),
      ].flatMap((l) => l.split("\n")),
      c,
      gc,
    ),
  );

  const open = r.findings.filter((f) => !f.suppression);
  const accepted = r.findings.filter((f) => f.suppression);
  if (!open.length) {
    out.push("");
    if (suppressedLine(r)) out.push(c.green("  No open findings: everything pqe found has been accepted (pqe-ignore comments or the baseline)."));
    else out.push(c.green("  No quantum-vulnerable cryptography found by pqe's rules."));
    if (accepted.length) out.push(renderSuppressed(r, accepted, c, width, o.cwd));
    out.push(
      c.dim(
        "  " + wrap("That isn't proof of safety: crypto also lives in dependencies, TLS terminators, KMS/HSMs and protocols. Check your endpoints with `pqe check <domain>`.", width - 4, "  "),
      ),
    );
    out.push("");
    return out.join("\n");
  }

  const sorted = sortFindings(open);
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

  if (accepted.length) out.push(renderSuppressed(r, accepted, c, width, o.cwd));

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

  const top = mostUrgentAlgorithm(open);
  out.push("");
  out.push(`  ${c.bold("Next")}`);
  const next: [string, string][] = [];
  if (top) next.push([`pqe explain ${top}`, "why it's at risk and what replaces it"]);
  next.push(["pqe scan --cbom -o cbom.json", "crypto bill of materials (CycloneDX)"]);
  next.push(["npx -y pqe-cli mcp", "let your AI assistant triage and fix these"]);
  const w = Math.max(...next.map(([cmd]) => cmd.length)) + 2;
  for (const [cmd, what] of next) out.push(`    ${c.cyan(cmd.padEnd(w))}${c.dim(what)}`);
  out.push(`    ${c.dim(learnUrl())}`);
  out.push(c.dim("  Tip: bigger RSA/ECC keys don't fix quantum risk. Migrate to ML-KEM / ML-DSA."));
  out.push("");
  return out.join("\n");
}

/** --show-suppressed: accepted findings, one line each, with the reason. */
function renderSuppressed(r: ScanResult, accepted: Finding[], c: Colors, _width: number, cwd?: string): string {
  const lines = ["", `  ${c.dim(c.inverse(" SUPPRESSED "))} ${c.dim(String(accepted.length))} ${c.dim("(not counted in the grade or --fail-on)")}`];
  for (const f of sortFindings(accepted)) {
    const why = f.suppression!.reason ? `: ${safe(f.suppression!.reason)}` : "";
    lines.push(`    ${c.dim(`${displayPath(r, f, cwd)}:${f.line}:${f.column}`)}  ${f.title} ${c.dim(`· ${f.severity} · ${f.suppression!.kind}${why}`)}`);
  }
  return lines.join("\n");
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

/** Detailed output for one SSH server, in the style of renderDomain. */
export function renderSsh(r: SshCheckResult, c: Colors): string {
  const out: string[] = [""];
  const target = `${r.host}${r.port === 22 ? "" : `:${r.port}`}`;
  if (!r.reachable) {
    out.push(box([`${c.bold(safe(target))}`, c.red("Unreachable"), r.error ? c.dim(safe(r.error)) : "", r.banner ? c.dim(`banner: ${safe(r.banner)}`) : ""].filter(Boolean), c, c.red));
    out.push("");
    return out.join("\n");
  }
  const gc = gradeColor(r.grade, c);
  out.push(
    box(
      [
        `${c.bold(safe(target))}  ${c.dim("post-quantum SSH check")}`,
        "",
        `${gc(c.bold(` Grade ${r.grade} `))}  ${c.bold(String(r.score))}${c.dim("/100")}`,
        ...wrap(r.headline, 70).split("\n"),
      ],
      c,
      gc,
    ),
  );
  const w = termWidth();
  const row = (label: string, value: string) => out.push(`  ${label.padEnd(20)} ${value}`);
  const pq = [r.pq.mlkem768x25519 ? "mlkem768x25519-sha256" : "", r.pq.sntrup761x25519 ? "sntrup761x25519-sha512" : "", ...r.pq.otherPqKex].filter(Boolean);
  out.push("");
  row("PQ key exchange", r.pq.mlkem768x25519 ? c.green(`yes  ${pq.join(", ")}`) : pq.length ? c.yellow(`yes  ${safe(pq.join(", "))}`) : c.red("no"));
  if (r.software) row("Server", safe(r.software));
  row("Key exchange", c.dim(wrap(safe(r.kexAlgorithms.join(", ")), w - 26, " ".repeat(23))));
  row("Host keys", c.dim(wrap(safe(r.hostKeyAlgorithms.join(", ")), w - 26, " ".repeat(23))));
  row("Strict KEX", r.strictKex ? c.green("yes") : c.yellow("no"));
  if (r.weak.length) {
    const sev = { high: c.red, medium: c.yellow, low: c.dim } as const;
    row("Weak / legacy", wrap(r.weak.map((x) => sev[x.severity](safe(x.algorithm))).join(", "), w - 26, " ".repeat(23)));
  }
  if (r.notes.length) {
    out.push("");
    const icon = { good: c.green("✓"), warn: c.yellow("!"), bad: c.red("✗"), info: c.blue("i") };
    for (const n of r.notes) {
      out.push(`  ${icon[n.level]} ${c.bold(safe(n.title))}`);
      if (n.detail) out.push(`    ${c.dim(wrap(safe(n.detail), w - 6, "    "))}`);
    }
  }
  if (r.fix) {
    out.push("");
    out.push(`  ${c.bold("Fix")}`);
    out.push(`    ${wrap(safe(r.fix.summary), w - 6, "    ")}`);
    if (r.fix.sshdConfig) {
      out.push("");
      out.push(`    ${c.dim("# /etc/ssh/sshd_config")}`);
      for (const l of r.fix.sshdConfig.split("\n")) out.push(`    ${l.startsWith("#") ? c.dim(safe(l)) : c.cyan(safe(l))}`);
    }
    out.push("");
    out.push(`    ${c.dim("# verify")}`);
    for (const v of r.fix.verify) {
      const [cmd, comment] = v.split(/\s{3}#\s/);
      out.push(`    ${c.cyan(safe(cmd))}${comment ? c.dim(`   # ${safe(comment)}`) : ""}`);
    }
  }
  out.push("");
  out.push(c.dim(`  ${learnUrl()}`));
  out.push("");
  return out.join("\n");
}

/** Simple left-aligned table; cells may contain ANSI colour. */
export function table(headers: string[], rows: string[][], c: Colors): string {
  const widths = headers.map((h, i) => Math.max(visibleLength(h), ...rows.map((r) => visibleLength(r[i] ?? ""))));
  const line = (cells: string[]) => "  " + cells.map((cell, i) => (i === cells.length - 1 ? cell : padEnd(cell, widths[i]!))).join("  ").trimEnd();
  return [line(headers.map((h) => c.bold(h))), line(widths.map((n) => c.dim("─".repeat(n)))), ...rows.map(line)].join("\n");
}

const short = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

/** "yes" when visitors get PQ, "partial" when supported but not preferred, else "no". */
export function domainPqStatus(r: DomainCheckResult): "yes" | "partial" | "no" | "error" {
  if (!r.reachable) return "error";
  // `preferred` is always set by checkDomain; fall back to the negotiated group for older/cached results.
  if (r.pq.preferred ?? /mlkem|kyber/i.test(r.pq.negotiatedGroup ?? "")) return "yes";
  if (r.pq.x25519mlkem768 || r.pq.otherGroups.length) return "partial";
  return "no";
}

export function renderDomainTable(results: DomainCheckResult[], c: Colors): string {
  const pqc = { yes: c.green("yes"), partial: c.yellow("partial"), no: c.red("no"), error: c.dim("-") };
  const rows = results.map((r) => {
    const target = safe(short(`${r.host}${r.port === 443 ? "" : `:${r.port}`}`, 40));
    if (!r.reachable) return [target, c.red("—"), pqc.error, c.red("unreachable"), "", "", ""];
    const k = r.certificate;
    const key = k ? (k.curve ? `${k.keyType} ${k.curve}` : `${k.keyType}${k.keyBits ? `-${k.keyBits}` : ""}`) : "";
    const days = k ? (k.daysRemaining < 0 ? c.red(String(k.daysRemaining)) : k.daysRemaining <= 14 ? c.yellow(String(k.daysRemaining)) : String(k.daysRemaining)) : "";
    return [target, gradeColor(r.grade, c)(r.grade), pqc[domainPqStatus(r)], safe(short(r.pq.negotiatedGroup ?? "?", 24)), safe(short((r.tls.version ?? "?").replace(/^TLSv/, ""), 8)), safe(short(key, 20)), days];
  });
  const out = ["", table(["Host", "Grade", "PQ", "Group", "TLS", "Cert key", "Days"], rows, c), ""];
  const n = results.length;
  const yes = results.filter((r) => domainPqStatus(r) === "yes").length;
  const partial = results.filter((r) => domainPqStatus(r) === "partial").length;
  const down = results.filter((r) => !r.reachable);
  const extra = [partial ? `${partial} more support${partial === 1 ? "s" : ""} it but ${partial === 1 ? "doesn't" : "don't"} prefer it` : "", down.length ? `${down.length} unreachable` : ""].filter(Boolean);
  out.push(`  ${c.bold(`${yes} of ${n} host${n === 1 ? "" : "s"} use${n === 1 ? "s" : ""} post-quantum key exchange`)}${extra.length ? c.dim(` (${extra.join(", ")})`) : ""}.`);
  for (const r of down) out.push(c.dim(`  ${safe(r.host)}: ${safe(r.error ?? "unreachable")}`));
  out.push(c.dim(`  Details for one host: pqe check <host>`));
  out.push("");
  return out.join("\n");
}

export function sshPqStatus(r: SshCheckResult): "mlkem" | "sntrup" | "other" | "no" | "error" {
  if (!r.reachable) return "error";
  return r.pq.mlkem768x25519 ? "mlkem" : r.pq.sntrup761x25519 ? "sntrup" : r.pq.otherPqKex.length ? "other" : "no";
}

export function renderSshTable(results: SshCheckResult[], c: Colors): string {
  const pqc = { mlkem: c.green("yes (ML-KEM)"), sntrup: c.green("yes (sntrup)"), other: c.yellow("non-standard"), no: c.red("no"), error: c.dim("-") };
  const rows = results.map((r) => {
    const target = safe(short(`${r.host}${r.port === 22 ? "" : `:${r.port}`}`, 40));
    if (!r.reachable) return [target, c.red("—"), pqc.error, c.red("unreachable"), ""];
    const high = r.weak.filter((w) => w.severity === "high").length;
    const med = r.weak.filter((w) => w.severity === "medium").length;
    const weak = high ? c.red(`${high + med}`) : med ? c.yellow(String(med)) : c.green("0");
    return [target, gradeColor(r.grade, c)(r.grade), pqc[sshPqStatus(r)], safe(short(r.software ?? "?", 32)), weak];
  });
  const out = ["", table(["Host", "Grade", "PQ kex", "Server", "Weak"], rows, c), ""];
  const n = results.length;
  const yes = results.filter((r) => r.reachable && r.pq.offered).length;
  const down = results.filter((r) => !r.reachable);
  out.push(`  ${c.bold(`${yes} of ${n} SSH server${n === 1 ? "" : "s"} offer${n === 1 ? "s" : ""} post-quantum key exchange`)}${down.length ? c.dim(` (${down.length} unreachable)`) : ""}.`);
  for (const r of down) out.push(c.dim(`  ${safe(r.host)}: ${safe(r.error ?? "unreachable")}`));
  out.push(c.dim(`  Details and fixes for one server: pqe ssh <host>`));
  out.push("");
  return out.join("\n");
}

const SEVERITY_RANK: Record<Severity, number> = { critical: 4, high: 3, medium: 2, low: 1, info: 0 };

/**
 * The algorithm to suggest `pqe explain` for: the one behind the most severe open finding that is
 * actually at risk (ties go to the most frequent). Never a post-quantum or quantum-resistant one.
 */
export function mostUrgentAlgorithm(findings: Finding[]): string | undefined {
  const stats = new Map<string, { rank: number; count: number }>();
  for (const f of findings) {
    if (f.quantumRisk === "safe" || f.quantumRisk === "pq-safe") continue;
    const s = stats.get(f.algorithmId) ?? { rank: -1, count: 0 };
    stats.set(f.algorithmId, { rank: Math.max(s.rank, SEVERITY_RANK[f.severity]), count: s.count + 1 });
  }
  let best: [string, { rank: number; count: number }] | undefined;
  for (const e of stats) {
    if (!best || e[1].rank > best[1].rank || (e[1].rank === best[1].rank && e[1].count > best[1].count)) best = e;
  }
  return best?.[0];
}
