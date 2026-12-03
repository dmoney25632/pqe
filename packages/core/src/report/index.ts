// OWNER: scanner agent.
import { createHash } from "node:crypto";
import { ALGOS } from "../scanner/algorithms";
import { SEVERITY_ORDER, severityRank } from "../scanner/severity";
import { stripControl } from "../scanner/text";
import type { Finding, Primitive, QuantumRisk, ScanResult, Severity } from "../types";


/** Key size: the finding's own keyBits, else recovered from an older title ("RSA-2048 key generation", "Diffie-Hellman (2048-bit)"). */
function keyBits(f: Finding): number | undefined {
  if (f.keyBits) return f.keyBits;
  const m = f.title.match(/\bRSA-(\d{3,5})\b/) ?? f.title.match(/\((\d{3,5})-bit\)/);
  return m ? Number(m[1]) : undefined;
}

/**
 * Every finding in a result, accepted ones included: `findings` plus `suppressed.findings`.
 * Reports that inventory crypto (CBOM) or carry native suppression (SARIF) use this.
 */
export function allFindings(r: ScanResult): Finding[] {
  const extra = r.suppressed?.findings ?? [];
  return extra.length ? [...r.findings, ...extra] : r.findings;
}

/** "3 findings suppressed (2 inline, 1 baseline)", or "" when nothing was suppressed. */
export function suppressedLine(r: ScanResult): string {
  const s = r.suppressed;
  const n = (s?.inline ?? 0) + (s?.baseline ?? 0);
  if (!s || n === 0) return "";
  return `${n} finding${n === 1 ? "" : "s"} suppressed (${s.inline} inline, ${s.baseline} baseline)`;
}

/** Library/dependency inventory entries make no claim about quantum safety. */
export function isInventoryOnly(algorithmId: string): boolean {
  return algorithmId === "crypto-library";
}

function algoName(id: string): string {
  return ALGOS[id]?.name ?? id;
}

function maxSeverity(fs: Finding[]): Severity {
  return fs.reduce<Severity>((m, f) => (severityRank(f.severity) > severityRank(m) ? f.severity : m), "info");
}

// ---------------------------------------------------------------------------
// CycloneDX 1.6 CBOM
// ---------------------------------------------------------------------------

type CdxPrimitive = "drbg" | "mac" | "block-cipher" | "stream-cipher" | "signature" | "hash" | "pke" | "xof" | "kdf" | "key-agree" | "kem" | "ae" | "combiner" | "other" | "unknown";

function cdxPrimitive(id: string, p: Primitive): CdxPrimitive {
  if (/^ml-kem|x25519mlkem768|xwing|sntrup/.test(id)) return "kem";
  switch (p) {
    case "key-exchange": return "key-agree";
    case "signature": return "signature";
    case "public-key-encryption": return "pke";
    case "symmetric-encryption":
      if (id === "rc4") return "stream-cipher";
      if (id === "chacha20-poly1305") return "ae";
      return "block-cipher";
    case "hash": return "hash";
    case "mac": return "mac";
    case "kdf": return "kdf";
    case "random": return "drbg";
    default: return "other";
  }
}

const NIST_PQ_LEVEL: Record<string, number> = {
  "ml-kem-512": 1, "ml-kem-768": 3, "ml-kem-1024": 5, "ml-dsa-44": 2, "ml-dsa-65": 3, "ml-dsa-87": 5,
  "slh-dsa": 1, "fn-dsa": 1, x25519mlkem768: 3, xwing: 3, sntrup761x25519: 2,
  "aes-128": 1, "aes-192": 3, "aes-256": 5, "chacha20-poly1305": 5, "sha-256": 2, "sha-384": 4, "sha-512": 4, sha3: 2,
  "hmac-sha256": 2, "hmac-sha512": 4, "jwt-hs256": 2,
};

function classicalBits(id: string, bits?: number): number | undefined {
  if (id === "rsa" || id === "rsa-1024" || id === "x509-rsa-cert" || id === "ssh-rsa" || id === "pgp-rsa" || id === "jwt-rs256") {
    const b = bits ?? 2048;
    return b < 2048 ? 80 : b < 3072 ? 112 : b < 7680 ? 128 : 192;
  }
  const table: Record<string, number> = {
    ecdsa: 128, ecdh: 128, ed25519: 128, x25519: 128, ed448: 224, x448: 224, "jwt-es256": 128, "x509-ec-cert": 128, "ssh-ecdsa": 128, "ssh-ed25519": 128,
    "aes-128": 128, "aes-192": 192, "aes-256": 256, "chacha20-poly1305": 256, "3des": 112, des: 56, "sha-256": 128, "sha-384": 192, "sha-512": 256,
    "ml-kem-512": 128, "ml-kem-768": 192, "ml-kem-1024": 256, "ml-dsa-44": 128, "ml-dsa-65": 192, "ml-dsa-87": 256,
  };
  return table[id];
}

function cryptoFunctions(fs: Finding[], p: Primitive): string[] {
  const set = new Set<string>();
  for (const f of fs) {
    const t = f.title.toLowerCase();
    if (/key generation|keygen/.test(t)) set.add("keygen");
    if (/encryption|wrapping|cipher/.test(t)) { set.add("encrypt"); set.add("decrypt"); }
    if (/signature|signing/.test(t)) { set.add("sign"); set.add("verify"); }
    if (/key agreement|key exchange/.test(t)) set.add("keyderive");
    if (/encapsulation/.test(t)) { set.add("encapsulate"); set.add("decapsulate"); }
    if (/key derivation|password hashing/.test(t)) set.add("keyderive");
  }
  if (set.size === 0) {
    if (p === "hash") set.add("digest");
    else if (p === "mac") set.add("tag");
    else set.add("unknown");
  }
  return [...set].sort();
}

function bomRef(prefix: string, key: string): string {
  return `${prefix}:${key}`;
}

function uuidFrom(s: string): string {
  const h = createHash("sha256").update(s).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${((parseInt(h[16]!, 16) & 0x3) | 0x8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/**
 * CycloneDX 1.6 CBOM (cryptographic bill of materials) as a plain JSON object.
 * Inventories ALL crypto, including findings accepted with pqe-ignore or a baseline:
 * suppression is risk acceptance, not removal, so the bill of materials stays complete.
 */
export function toCBOM(r: ScanResult): Record<string, unknown> {
  const groups = new Map<string, Finding[]>();
  const libs = new Map<string, Finding[]>();
  for (const f of allFindings(r)) {
    if (f.algorithmId === "crypto-library" || f.algorithmId === "pq-library") {
      const name = f.message.match(/\bdependency \(([^):;]+)/)?.[1]?.trim() ?? f.snippet;
      const k = `${f.algorithmId}|${name}`;
      libs.set(k, [...(libs.get(k) ?? []), f]);
      continue;
    }
    let kind = "algorithm";
    if (f.primitive === "certificate" && f.ruleId.startsWith("key.")) kind = "certificate";
    else if (f.primitive === "key-material") kind = f.ruleId === "key.pem.private" || f.ruleId === "key.pem.openssh" || /private key/.test(f.title) ? "private-key" : "public-key";
    else if (f.primitive === "protocol") kind = "protocol";
    const bits = keyBits(f);
    const k = `${kind}|${f.algorithmId}|${bits ?? ""}`;
    groups.set(k, [...(groups.get(k) ?? []), f]);
  }

  const components: Record<string, unknown>[] = [];
  for (const [k, fs] of [...groups.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const [kind, id, bitsStr] = k.split("|") as [string, string, string];
    const bits = bitsStr ? Number(bitsStr) : undefined;
    const a = ALGOS[id];
    const first = fs[0]!;
    const name = bits && /rsa/.test(id) ? `RSA-${bits}` : algoName(id);
    const occurrences = fs.map((f) => ({ location: f.file, line: f.line, offset: f.column, additionalContext: f.snippet }));
    const properties = [
      { name: "pqe:algorithmId", value: id },
      { name: "pqe:quantumRisk", value: first.quantumRisk },
      { name: "pqe:maxSeverity", value: maxSeverity(fs) },
      { name: "pqe:occurrences", value: String(fs.length) },
      ...(fs.some((f) => f.suppression) ? [{ name: "pqe:suppressedOccurrences", value: String(fs.filter((f) => f.suppression).length) }] : []),
      ...(a?.replaceWith.length ? [{ name: "pqe:replaceWith", value: a.replaceWith.join(",") }] : []),
    ];
    let cryptoProperties: Record<string, unknown>;
    const ref = bomRef(`crypto/${kind}`, `${id}${bits ? `@${bits}` : ""}`);
    if (kind === "certificate") {
      cryptoProperties = {
        assetType: "certificate",
        certificateProperties: {
          certificateFormat: "X.509",
          subjectPublicKeyRef: bomRef("crypto/algorithm", id),
        },
      };
    } else if (kind === "private-key" || kind === "public-key") {
      cryptoProperties = {
        assetType: "related-crypto-material",
        relatedCryptoMaterialProperties: {
          type: kind,
          ...(bits ? { size: bits } : {}),
          algorithmRef: bomRef("crypto/algorithm", id),
        },
      };
    } else if (kind === "protocol") {
      cryptoProperties = {
        assetType: "protocol",
        protocolProperties: { type: id === "tls-legacy" ? "tls" : "other", ...(id === "tls-legacy" ? { version: "1.1" } : {}) },
      };
    } else {
      const algorithmProperties: Record<string, unknown> = {
        primitive: cdxPrimitive(id, first.primitive),
        executionEnvironment: "software-plain-ram",
        implementationPlatform: "unknown",
        cryptoFunctions: cryptoFunctions(fs, first.primitive),
        nistQuantumSecurityLevel: first.quantumRisk === "broken" || first.quantumRisk === "classically-broken" ? 0 : NIST_PQ_LEVEL[id] ?? 0,
      };
      const cb = classicalBits(id, bits);
      if (cb !== undefined) algorithmProperties.classicalSecurityLevel = cb;
      if (bits) algorithmProperties.parameterSetIdentifier = String(bits);
      const ps = id.match(/^ml-(?:kem|dsa)-(\d+)$/)?.[1];
      if (ps) algorithmProperties.parameterSetIdentifier = ps;
      if (id === "aes-ecb") algorithmProperties.mode = "ecb";
      cryptoProperties = { assetType: "algorithm", algorithmProperties };
    }
    components.push({
      type: "cryptographic-asset",
      "bom-ref": ref,
      name,
      description: a ? a.fix : undefined,
      cryptoProperties,
      evidence: { occurrences },
      properties,
    });
  }

  for (const [k, fs] of [...libs.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const [id, name] = k.split("|") as [string, string];
    components.push({
      type: "library",
      "bom-ref": bomRef("library", name),
      name,
      evidence: { occurrences: fs.map((f) => ({ location: f.file, line: f.line, additionalContext: f.snippet })) },
      properties: [{ name: "pqe:category", value: id === "pq-library" ? "post-quantum" : "cryptography" }],
    });
  }

  return {
    bomFormat: "CycloneDX",
    specVersion: "1.6",
    serialNumber: `urn:uuid:${uuidFrom(`${r.root}|${r.startedAt}|${allFindings(r).length}`)}`,
    version: 1,
    metadata: {
      timestamp: r.startedAt,
      tools: { components: [{ type: "application", name: "pqe", version: r.tool.version }] },
      component: { type: "application", "bom-ref": "scan-root", name: r.root === "(memory)" ? "(memory)" : r.root.split(/[\\/]/).filter(Boolean).pop() ?? r.root },
      properties: [
        { name: "pqe:score", value: String(r.summary.score) },
        { name: "pqe:grade", value: r.summary.grade },
        { name: "pqe:headline", value: r.summary.headline },
      ],
    },
    components: JSON.parse(JSON.stringify(components)) as unknown[],
  };
}

// ---------------------------------------------------------------------------
// SARIF 2.1.0
// ---------------------------------------------------------------------------

const SARIF_LEVEL: Record<Severity, "error" | "warning" | "note"> = { critical: "error", high: "error", medium: "warning", low: "note", info: "note" };
const SECURITY_SEVERITY: Record<Severity, string | undefined> = { critical: "9.5", high: "7.5", medium: "5.0", low: "2.5", info: undefined };

function riskLabel(r: QuantumRisk, algorithmId?: string): string {
  if (algorithmId && isInventoryOnly(algorithmId)) return "inventory only (not a quantum-safety rating)";
  return { broken: "broken by quantum computers", weakened: "weakened by quantum computers", "classically-broken": "insecure today", safe: "quantum-safe", "pq-safe": "post-quantum" }[r];
}

/**
 * SARIF 2.1.0 for GitHub code scanning. Accepted findings are always included, with SARIF's native
 * `suppressions` (kind "inSource" for pqe-ignore comments, "external" for a baseline file), so code-scanning
 * tools show them as dismissed instead of open, and the audit trail is kept.
 */
export function toSARIF(r: ScanResult): Record<string, unknown> {
  const every = allFindings(r);
  const byAlg = new Map<string, Finding[]>();
  for (const f of every) byAlg.set(f.algorithmId, [...(byAlg.get(f.algorithmId) ?? []), f]);
  const ids = [...byAlg.keys()].sort();
  const index = new Map(ids.map((id, i) => [id, i]));
  const rules = ids.map((id) => {
    const fs = byAlg.get(id)!;
    const a = ALGOS[id];
    const sev = maxSeverity(fs);
    const name = algoName(id);
    const risk = fs[0]!.quantumRisk;
    const help = `${name} is ${riskLabel(risk, id)}. ${a?.fix ?? ""}${a?.replaceWith.length ? ` Replace with: ${a.replaceWith.join(", ")}.` : ""}`;
    const props: Record<string, unknown> = {
      tags: ["security", "cryptography", "post-quantum", isInventoryOnly(id) ? "inventory" : risk],
      precision: fs.some((f) => f.confidence === "high") ? "high" : fs.some((f) => f.confidence === "medium") ? "medium" : "low",
    };
    const ss = SECURITY_SEVERITY[sev];
    if (ss) props["security-severity"] = ss;
    return {
      id: `pqe/${id}`,
      name: name.replace(/[^A-Za-z0-9]+/g, ""),
      shortDescription: { text: `${name} (${riskLabel(risk, id)})` },
      fullDescription: { text: help },
      help: { text: help, markdown: `**${name}** is ${riskLabel(risk, id)}.\n\n${a?.fix ?? ""}` },
      defaultConfiguration: { level: SARIF_LEVEL[sev] },
      properties: props,
    };
  });
  const results = every.map((f) => ({
    ruleId: `pqe/${f.algorithmId}`,
    ruleIndex: index.get(f.algorithmId)!,
    level: SARIF_LEVEL[f.severity],
    message: { text: f.message },
    locations: [
      {
        physicalLocation: {
          artifactLocation: { uri: encodeURI(f.file), uriBaseId: "%SRCROOT%" },
          region: { startLine: f.line, startColumn: f.column, snippet: { text: f.snippet } },
        },
      },
    ],
    partialFingerprints: { "pqeFindingId/v1": f.id, ...(f.fingerprint ? { "pqeFingerprint/v1": f.fingerprint } : {}) },
    ...(f.suppression
      ? {
          suppressions: [
            {
              kind: f.suppression.kind === "inline" ? "inSource" : "external",
              status: "accepted",
              ...(f.suppression.reason ? { justification: f.suppression.reason } : {}),
            },
          ],
        }
      : {}),
    properties: {
      severity: f.severity,
      quantumRisk: f.quantumRisk,
      ...(isInventoryOnly(f.algorithmId) ? { inventoryOnly: true } : {}),
      primitive: f.primitive,
      confidence: f.confidence,
      detector: f.ruleId,
      inTestOrVendor: f.inTestOrVendor,
      replaceWith: f.remediation.replaceWith,
    },
  }));
  const run: Record<string, unknown> = {
    tool: { driver: { name: "pqe", version: r.tool.version, semanticVersion: r.tool.version, rules } },
    results,
    invocations: [{ executionSuccessful: true, ...(r.warnings.length ? { toolExecutionNotifications: r.warnings.slice(0, 100).map((w) => ({ level: "warning", message: { text: w } })) } : {}) }],
    properties: {
      score: r.summary.score,
      grade: r.summary.grade,
      headline: r.summary.headline,
      ...(r.suppressed ? { suppressed: { inline: r.suppressed.inline, baseline: r.suppressed.baseline } } : {}),
    },
  };
  if (r.root !== "(memory)") {
    const uri = `file://${r.root.replace(/\\/g, "/").replace(/^([A-Za-z]):/, "/$1:")}${r.root.endsWith("/") ? "" : "/"}`;
    run.originalUriBaseIds = { "%SRCROOT%": { uri: encodeURI(uri) } };
  }
  return { $schema: "https://json.schemastore.org/sarif-2.1.0.json", version: "2.1.0", runs: [run] };
}

// ---------------------------------------------------------------------------
// Markdown
// ---------------------------------------------------------------------------

const cell = (s: string) => stripControl(s).replace(/\|/g, "\\|").replace(/\n/g, " ");

/** Inline code that cannot be broken out of: the fence is one backtick longer than the longest run inside. */
export function inlineCode(s: string): string {
  const t = stripControl(s).replace(/[\r\n]+/g, " ");
  const longest = Math.max(0, ...(t.match(/`+/g) ?? []).map((r) => r.length));
  const fence = "`".repeat(longest + 1);
  const pad = t.startsWith("`") || t.endsWith("`") || longest > 0 ? " " : "";
  return `${fence}${pad}${t}${pad}${fence}`;
}

/** Plain Markdown text from scanned content: no control characters, no HTML, no line breaks. */
const mdText = (s: string) => stripControl(s).replace(/[\r\n]+/g, " ").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const SEV_LABEL: Record<Severity, string> = { critical: "Critical", high: "High", medium: "Medium", low: "Low", info: "Info" };

/** Human-readable Markdown report. */
export function toMarkdown(r: ScanResult): string {
  const s = r.summary;
  const out: string[] = [];
  out.push("# Post-quantum readiness report");
  out.push("");
  out.push(`**Grade ${s.grade}** (score ${s.score}/100). ${s.headline}`);
  out.push("");
  out.push(`Scanned ${s.filesScanned} files${s.filesSkipped ? ` (${s.filesSkipped} skipped)` : ""} in ${inlineCode(r.root)} with pqe ${r.tool.version} in ${r.durationMs} ms.`);
  out.push("");
  const sup = suppressedLine(r);
  if (sup) {
    out.push(`${sup[0]!.toUpperCase()}${sup.slice(1)}: accepted with \`pqe-ignore\` comments or a baseline file, and not counted in the grade.`);
    out.push("");
  }
  out.push("| Severity | Findings |");
  out.push("|---|---|");
  for (const sev of [...SEVERITY_ORDER].reverse()) out.push(`| ${SEV_LABEL[sev]} | ${s.bySeverity[sev]} |`);
  out.push("");

  if (r.inventory.length) {
    out.push("## Cryptography inventory");
    out.push("");
    out.push("| Algorithm | Quantum risk | Uses | Files |");
    out.push("|---|---|---|---|");
    for (const i of r.inventory) {
      const risk = ALGOS[i.algorithmId]?.risk;
      out.push(`| ${cell(algoName(i.algorithmId))} | ${risk ? riskLabel(risk, i.algorithmId) : ""} | ${i.count} | ${i.files} |`);
    }
    out.push("");
  }

  const actionable = r.findings.filter((f) => f.severity !== "info" && !f.suppression);
  if (actionable.length) {
    out.push("## Findings to fix");
    out.push("");
    for (const sev of ["critical", "high", "medium", "low"] as Severity[]) {
      const fs = actionable.filter((f) => f.severity === sev);
      if (!fs.length) continue;
      out.push(`### ${SEV_LABEL[sev]} (${fs.length})`);
      out.push("");
      for (const f of fs) {
        out.push(`- **${mdText(f.title).replace(/\*/g, "\\*")}** in ${inlineCode(`${f.file}:${f.line}`)}${f.inTestOrVendor ? " (test/vendored)" : ""}`);
        out.push(`  - ${mdText(f.message)}`);
        out.push(`  - Fix: ${mdText(f.remediation.summary)}`);
        if (f.snippet) out.push(`  - ${inlineCode(f.snippet)}`);
      }
      out.push("");
    }
  }

  const pq = r.findings.filter((f) => f.quantumRisk === "pq-safe" && !f.suppression);
  if (pq.length) {
    out.push("## Already post-quantum");
    out.push("");
    for (const f of pq) out.push(`- ${mdText(f.title)} in ${inlineCode(`${f.file}:${f.line}`)}`);
    out.push("");
  }

  // With --show-suppressed the accepted findings are in r.findings: list them separately, with their reasons.
  const accepted = r.findings.filter((f) => f.suppression);
  if (accepted.length) {
    out.push(`## Suppressed (${accepted.length})`);
    out.push("");
    for (const f of accepted) {
      const why = f.suppression!.reason ? `: ${mdText(f.suppression!.reason)}` : "";
      out.push(`- ${SEV_LABEL[f.severity]}: **${mdText(f.title).replace(/\*/g, "\\*")}** in ${inlineCode(`${f.file}:${f.line}`)} (${f.suppression!.kind}${why})`);
    }
    out.push("");
  }

  const info = r.findings.filter((f) => f.severity === "info" && f.quantumRisk !== "pq-safe" && !f.suppression).length;
  if (info) {
    out.push(`${info} more informational ${info === 1 ? "finding" : "findings"} (quantum-safe algorithms, plus crypto libraries recorded for inventory only) are listed in the JSON, SARIF and CBOM outputs.`);
    out.push("");
  }
  if (r.warnings.length) {
    out.push("<details><summary>Warnings</summary>");
    out.push("");
    for (const w of r.warnings.slice(0, 50)) out.push(`- ${cell(w)}`);
    out.push("");
    out.push("</details>");
    out.push("");
  }
  return out.join("\n");
}
