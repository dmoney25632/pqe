/**
 * Plain-text / Markdown renderers for tool output. Written for AI agents first (compact,
 * scannable, every finding says why it matters and what to do), and readable by humans too.
 * The CLI uses its own colourful renderer but shares the helpers here.
 */
import { getAlgorithm } from "../knowledge";
import type {
  Algorithm,
  DomainCheckResult,
  Finding,
  MigrationGuide,
  QuantumRisk,
  ScanResult,
  Severity,
} from "../types";
import { learnUrl, siteUrl } from "./site";

export const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];

export function severityRank(s: Severity): number {
  return SEVERITIES.indexOf(s);
}

/** True when `s` is at least as severe as `min`. */
export function atLeast(s: Severity, min: Severity): boolean {
  return severityRank(s) <= severityRank(min);
}

export const RISK_LABEL: Record<QuantumRisk, string> = {
  broken: "broken by quantum (Shor)",
  weakened: "weakened by quantum (Grover)",
  "classically-broken": "insecure today",
  safe: "quantum-resistant",
  "pq-safe": "post-quantum",
};

export const PRIMITIVE_LABEL: Record<string, string> = {
  "key-exchange": "key exchange",
  signature: "signature",
  "public-key-encryption": "public-key encryption",
  "symmetric-encryption": "symmetric encryption",
  hash: "hash",
  mac: "MAC",
  kdf: "KDF",
  random: "randomness",
  protocol: "protocol",
  certificate: "certificate",
  "key-material": "key material",
};

/** Sort: severity, then non-test before test, then file, then line. */
export function sortFindings(findings: Finding[]): Finding[] {
  return findings
    .slice()
    .sort(
      (a, b) =>
        severityRank(a.severity) - severityRank(b.severity) ||
        Number(a.inTestOrVendor) - Number(b.inTestOrVendor) ||
        a.file.localeCompare(b.file) ||
        a.line - b.line,
    );
}

export function algorithmName(id: string): string {
  return getAlgorithm(id)?.name ?? id;
}

function replacementNames(ids: string[]): string {
  return ids.map(algorithmName).join(" or ");
}

/** First sentence of a paragraph, for compact "why" lines. */
export function firstSentence(s: string): string {
  const m = /^(.+?[.!?])(\s|$)/.exec(s.trim());
  return (m ? m[1]! : s.trim()).trim();
}

export function countsLine(r: ScanResult): string {
  const parts = SEVERITIES.filter((s) => r.summary.bySeverity[s] > 0).map((s) => `${r.summary.bySeverity[s]} ${s}`);
  return parts.length ? parts.join(", ") : "none";
}

export interface SummaryOptions {
  /** Max findings to list. Default 50. */
  limit?: number;
  /** Skip this many (for paging). Default 0. */
  offset?: number;
  /** The name of the tool to call again for more, shown in the paging hint. */
  toolName?: string;
}

/**
 * The agent-friendly scan summary: headline and grade, findings grouped by severity with
 * file:line, why and fix, the crypto inventory with a one-line "why it matters" per algorithm,
 * and what to call next.
 */
export function formatScanSummary(r: ScanResult, opts: SummaryOptions = {}): string {
  const limit = Math.max(1, opts.limit ?? 50);
  const offset = Math.max(0, opts.offset ?? 0);
  const tool = opts.toolName ?? "scan_path";
  const s = r.summary;
  const out: string[] = [];
  out.push(`# pqe scan: grade ${s.grade} (${s.score}/100)`);
  out.push(s.headline);
  out.push("");
  out.push(
    `Scanned ${s.filesScanned} file${s.filesScanned === 1 ? "" : "s"}` +
      (s.filesSkipped ? ` (${s.filesSkipped} skipped)` : "") +
      ` in ${r.durationMs} ms under ${r.root}. Findings: ${s.findings} (${countsLine(r)}).`,
  );

  if (r.findings.length === 0) {
    out.push("");
    out.push(
      "No quantum-vulnerable cryptography was detected by pqe's rules. This is not proof the code is quantum-safe: " +
        "crypto can hide in dependencies, config, infrastructure (TLS terminators, KMS, HSMs) and protocols pqe cannot see.",
    );
    out.push(`Check public endpoints with check_domain, and see ${learnUrl()} for what to look at next.`);
    return out.join("\n");
  }

  const sorted = sortFindings(r.findings);
  const page = sorted.slice(offset, offset + limit);
  let current: Severity | undefined;
  // Repeated issues (same rule, same advice) are listed once in full, then by location only.
  const seen = new Map<string, string>();
  for (const f of page) {
    if (f.severity !== current) {
      current = f.severity;
      const n = sorted.filter((x) => x.severity === current).length;
      out.push("");
      out.push(`## ${current.toUpperCase()} (${n})`);
    }
    const key = `${f.ruleId}|${f.message}|${f.remediation?.summary ?? ""}`;
    const first = seen.get(key);
    if (first) out.push(formatFindingLine(f, first));
    else {
      seen.set(key, `${f.file}:${f.line}`);
      out.push(formatFindingLine(f));
    }
  }

  const shown = page.length;
  if (offset + shown < sorted.length || offset > 0) {
    out.push("");
    out.push(
      `Showing findings ${offset + 1}-${offset + shown} of ${sorted.length}.` +
        (offset + shown < sorted.length
          ? ` For more call ${tool} again with offset=${offset + shown}, or narrow with minSeverity="high" or exclude patterns.`
          : ""),
    );
  }

  if (r.inventory.length) {
    out.push("");
    out.push("## Crypto inventory (why each matters)");
    for (const inv of r.inventory.slice().sort((a, b) => b.count - a.count).slice(0, 25)) {
      const a = getAlgorithm(inv.algorithmId);
      const why = a ? ` - ${RISK_LABEL[a.quantumRisk]}: ${firstSentence(a.whyAtRisk || a.summary)}` : "";
      out.push(`- ${a?.name ?? inv.algorithmId} x${inv.count} in ${inv.files} file${inv.files === 1 ? "" : "s"}${why}`);
    }
  }

  if (r.warnings.length) {
    out.push("");
    out.push(`Warnings (${r.warnings.length}): ${r.warnings.slice(0, 5).join("; ")}${r.warnings.length > 5 ? "; ..." : ""}`);
  }

  out.push("");
  out.push("## Next steps");
  out.push("- explain_algorithm {id}: plain-English background on any algorithm above.");
  out.push("- get_migration_guide {algorithmId, language}: concrete before/after code for a fix.");
  out.push("- pq_readiness_plan: a prioritised migration plan (key exchange first, because of harvest-now-decrypt-later).");
  out.push("- generate_cbom: a CycloneDX cryptographic bill of materials for compliance.");
  out.push(
    "Note: findings in tests/fixtures/vendored code are marked [test] and have lowered severity. " +
      "Increasing RSA/ECC key sizes does NOT fix quantum risk; migrate to ML-KEM / ML-DSA (or hybrids).",
  );
  return out.join("\n");
}

/** One finding as 2-3 compact lines. */
export function formatFindingLine(f: Finding, sameAs?: string): string {
  const tags = [PRIMITIVE_LABEL[f.primitive] ?? f.primitive, RISK_LABEL[f.quantumRisk]];
  if (f.inTestOrVendor) tags.push("test");
  if (f.confidence !== "high") tags.push(`${f.confidence} confidence`);
  const lines = [`- ${f.file}:${f.line}:${f.column} ${f.title} [${tags.join(", ")}]`];
  if (sameAs) {
    if (f.snippet) lines.push(`  code: ${f.snippet.length > 140 ? f.snippet.slice(0, 137) + "..." : f.snippet}`);
    lines.push(`  (same why/fix as ${sameAs})`);
    return lines.join("\n");
  }
  if (f.snippet) lines.push(`  code: ${f.snippet.length > 140 ? f.snippet.slice(0, 137) + "..." : f.snippet}`);
  if (f.message) lines.push(`  why: ${f.message}`);
  const fix = f.remediation?.summary;
  if (fix) {
    const to = f.remediation.replaceWith?.length ? ` -> ${replacementNames(f.remediation.replaceWith)}` : "";
    const guide = f.remediation.guideId ? ` (guide: ${f.remediation.guideId})` : "";
    lines.push(`  fix: ${fix}${to}${guide}`);
  }
  return lines.join("\n");
}

/** Plain-English explanation of one algorithm. */
export function formatAlgorithm(
  a: Algorithm,
  alternatives: Algorithm[] = [],
  hint = "For code changes call get_migration_guide with this algorithm id and your language.",
): string {
  const out: string[] = [];
  out.push(`# ${a.name} (${a.id})`);
  out.push(a.summary);
  out.push("");
  const bits: string[] = [];
  if (a.classicalBits !== undefined) bits.push(`classical security ~${a.classicalBits} bits`);
  if (a.quantumBits !== undefined) bits.push(`against a quantum computer ~${a.quantumBits} bits`);
  out.push(`- Family: ${a.family}`);
  out.push(`- Job: ${PRIMITIVE_LABEL[a.primitive] ?? a.primitive}`);
  out.push(`- Quantum status: ${RISK_LABEL[a.quantumRisk]}${bits.length ? ` (${bits.join("; ")})` : ""}`);
  if (a.standards.length) out.push(`- Standards: ${a.standards.join(", ")}`);
  out.push("");
  out.push("## Why");
  out.push(a.whyAtRisk);
  if (a.quantumRisk === "broken" && (a.primitive === "key-exchange" || a.primitive === "public-key-encryption")) {
    out.push("");
    out.push(
      "Harvest now, decrypt later: anyone recording this traffic today can decrypt it once a large quantum computer exists. " +
        "Data that must stay secret for years is already at risk, which is why key exchange is migrated first.",
    );
  }
  if (a.quantumRisk === "broken" && a.primitive === "signature") {
    out.push("");
    out.push(
      "Signatures can't be attacked retroactively the way encrypted traffic can, but long-lived keys (root CAs, firmware signing, " +
        "code signing, documents that must stay verifiable) need to move well before a quantum computer arrives.",
    );
  }
  if (a.replacements.length) {
    out.push("");
    out.push("## Move to");
    for (const id of a.replacements) {
      const r = getAlgorithm(id);
      out.push(`- ${r ? `${r.name} (${id}) - ${r.summary}` : id}`);
    }
    if (a.quantumRisk === "broken" && /rsa|ec|dh|dsa/i.test(a.family + a.id)) {
      out.push("Bigger RSA/ECC/DH keys do not help: Shor's algorithm breaks every key size. Change the algorithm.");
    }
  }
  out.push("");
  out.push(`Learn more: ${a.learnSlug ? learnUrl(a.learnSlug) : learnUrl()}`);
  if (alternatives.length) {
    out.push(`Related: ${alternatives.map((x) => `${x.name} (${x.id})`).join(", ")}`);
  }
  if (hint) out.push(hint);
  return out.join("\n");
}

export function formatGuide(g: MigrationGuide): string {
  const maturity = {
    ready: "ready: production-grade PQ option available today",
    "available-experimental": "available, experimental: works today, APIs or libraries may still change",
    "not-yet": "not yet: no mature PQ option on this stack; prepare (crypto-agility, hybrids at the edge) and track it",
  }[g.maturity];
  return [
    `# ${g.title}`,
    `id: ${g.id} | language: ${g.language} | library: ${g.library}`,
    `from: ${g.from.map(algorithmName).join(", ")} -> to: ${g.to.map(algorithmName).join(", ")}`,
    `maturity: ${maturity}`,
    "",
    g.body.trim(),
  ].join("\n");
}

const NOTE_ICON = { good: "[ok]", warn: "[warn]", bad: "[bad]", info: "[info]" } as const;

export function formatDomain(r: DomainCheckResult): string {
  const out: string[] = [];
  const target = `${r.host}${r.port === 443 ? "" : `:${r.port}`}`;
  if (!r.reachable) {
    out.push(`# ${target}: unreachable`);
    out.push(r.error ? `Error: ${r.error}` : "Could not connect.");
    out.push("Check the host name and port, and that the server accepts TLS connections from the internet.");
    return out.join("\n");
  }
  out.push(`# ${target}: grade ${r.grade} (${r.score}/100)`);
  out.push(r.headline);
  out.push("");
  const pqGroups = [
    r.pq.x25519mlkem768 ? "X25519MLKEM768" : "",
    r.pq.x25519kyber768Draft ? "X25519Kyber768 (draft, obsolete)" : "",
    ...r.pq.otherGroups,
  ].filter(Boolean);
  out.push(`- Post-quantum key exchange: ${pqGroups.length ? `yes (${pqGroups.join(", ")})` : "no"}`);
  if (r.pq.negotiatedGroup) out.push(`- Negotiated group (browser-like offer): ${r.pq.negotiatedGroup}`);
  out.push(`- TLS: ${r.tls.version ?? "unknown"}${r.tls.cipher ? `, ${r.tls.cipher}` : ""}`);
  out.push(`- TLS 1.3: ${r.tls.supportsTls13 ? "yes" : "no"}`);
  if (r.tls.acceptsLegacyTls !== undefined) out.push(`- Accepts TLS 1.0/1.1: ${r.tls.acceptsLegacyTls ? "yes (disable it)" : "no"}`);
  if (r.certificate) {
    const c = r.certificate;
    const key = c.curve ? `${c.keyType} ${c.curve}` : `${c.keyType}${c.keyBits ? `-${c.keyBits}` : ""}`;
    out.push(
      `- Certificate: ${key}${c.signatureAlgorithm ? `, signed with ${c.signatureAlgorithm}` : ""}, issuer ${c.issuer}, ` +
        `expires in ${c.daysRemaining} days`,
    );
  }
  if (r.notes.length) {
    out.push("");
    out.push("## Notes");
    for (const n of r.notes) out.push(`- ${NOTE_ICON[n.level]} ${n.title}: ${n.detail}`);
  }
  const notesExplainHndl = r.notes.some((n) => /decrypt/i.test(n.detail));
  if (!r.pq.x25519mlkem768 && !notesExplainHndl) {
    out.push("");
    out.push(
      "Why it matters: without a hybrid post-quantum key exchange, traffic recorded today can be decrypted later by a quantum " +
        "computer (harvest now, decrypt later). Enabling X25519MLKEM768 is usually a TLS library / CDN setting, not a code change.",
    );
  }
  out.push("");
  out.push(`Learn more: ${learnUrl()}`);
  return out.join("\n");
}

export { siteUrl };
