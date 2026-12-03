/**
 * Runs the rules over one file and turns matches into de-duplicated findings.
 */
import { createHash } from "node:crypto";
import type { Confidence, Finding, Primitive, Severity } from "../types";
import { ALGOS, type AlgoInfo } from "./algorithms";
import type { FileType } from "./lang";
import { isTestOrVendor } from "./paths";
import { rulesFor } from "./rules";
import { detectDependencies } from "./rules/deps";
import { detectPem, detectSshPublicKeys } from "./rules/keys";
import type { MatchCtx, Pick, Rule, RuleKind } from "./rules/types";
import { adjustSeverity, baseSeverity, severityRank } from "./severity";
import { lex, rangeAt, lineStarts, lineText, position, sanitizeSnippet } from "./text";

interface Hit {
  ruleId: string;
  kind: RuleKind;
  priority: number;
  start: number;
  end: number;
  pick: Pick;
  rule?: Rule;
  snippet?: string;
}

interface Internal extends Finding {
  kind: RuleKind;
}

let guideLookup: ((algorithmId: string, language: Finding["language"]) => string | undefined) | undefined;

/** Optional: lets the knowledge base supply migration guide ids without a hard dependency. */
export function setGuideLookup(fn: typeof guideLookup): void {
  guideLookup = fn;
}

export function findingId(ruleId: string, file: string, line: number, snippet: string): string {
  return createHash("sha256").update(`${ruleId}|${file}|${line}|${snippet}`).digest("hex").slice(0, 16);
}

const NON_SECURITY_WORDS = /(e_?tag|cache|checksum|check_sum|dedup|gravatar|fingerprint|content_?hash|file_?hash|filename|file_name|bucket|shard|partition|usedforsecurity\s*=\s*False|non[- ]?security|not (?:used )?for security|websocket)/i;
/** Identifiers like `componentKeyPath =`, `requestId =`, `asset_name =`: a hash used as an identifier. Case-sensitive on purpose. */
const NON_SECURITY_IDS = /(?:\w(?:Path|Id|Uuid|Guid|Name)|\w_(?:path|id|uuid|guid|name)|\b(?:id|uuid|guid|name|path))\s*[:=]/;
const NON_SECURITY = { test: (s: string) => NON_SECURITY_WORDS.test(s) || NON_SECURITY_IDS.test(s) };
const SECURITY = /(passw|secret|token|signature|\bsign\b|\bauth(?!or)|credential|hmac|private|\bsalt\b|session|\bkey\b\s*=)/i;

function nonSecurityHashContext(raw: string, starts: number[], line: number, relPath: string): boolean {
  if (/(etag|cache|checksum|fingerprint|websocket)/i.test(relPath) && !SECURITY.test(lineText(raw, starts, line))) return true;
  const window = [line - 1, line, line + 1].filter((l) => l >= 1 && l <= starts.length).map((l) => lineText(raw, starts, l)).join("\n");
  return NON_SECURITY.test(window) && !SECURITY.test(window);
}

const DEFINITION = /(?:\bfunction\*?|\bdef|\bfunc(?:\s*\([^)]*\))?|\bfn|\bsub)\s+$/;

const DEFAULT_OP: Record<Primitive, string> = {
  "key-exchange": "key exchange",
  signature: "signature",
  "public-key-encryption": "encryption",
  "symmetric-encryption": "encryption",
  hash: "hash",
  mac: "MAC",
  kdf: "key derivation",
  random: "randomness",
  protocol: "configuration",
  certificate: "certificate",
  "key-material": "key",
};

function displayName(a: AlgoInfo, bits?: number): string {
  if ((a.id === "rsa" || a.id === "rsa-1024") && bits) return `RSA-${bits}`;
  if (bits && /^(dh|ssh-rsa|pgp-rsa|x509-rsa-cert)$/.test(a.id)) return `${a.name} (${bits}-bit)`;
  return a.name;
}

function riskSentence(a: AlgoInfo, primitive: Primitive, keygen: boolean, isPrivate: boolean): string {
  switch (a.risk) {
    case "broken":
      if (primitive === "key-material") return `A large quantum computer could break this ${a.name} key (Shor's algorithm).${isPrivate ? " Private keys also should not live in source control." : ""}`;
      if ((primitive === "key-exchange" || primitive === "public-key-encryption") && !keygen)
        return `${a.name} can be broken by a large quantum computer, so data protected with it today can be recorded now and decrypted later ("harvest now, decrypt later").`;
      if (keygen) return `${a.name} keys can be broken by a large quantum computer (Shor's algorithm), whether they are used for encryption or signatures.`;
      return `A large quantum computer could forge ${a.name} signatures (Shor's algorithm); long-lived keys and certificates should move first.`;
    case "classically-broken":
      if (a.id === "tls-legacy") return "TLS 1.0/1.1 and SSL are deprecated and insecure today, quantum computer or not.";
      if (a.id === "insecure-random") return "Non-cryptographic random generators are predictable, so secrets made with them can be guessed.";
      if (a.id === "rsa-1024") return "RSA keys under 2048 bits can already be factored with enough classical computing, and a quantum computer breaks RSA at any size.";
      return `${a.name} is already insecure today, quantum computer or not.`;
    case "weakened":
      return `Grover's algorithm roughly halves ${a.name}'s security against a quantum attacker.`;
    case "safe":
      if (a.id === "crypto-library") return "Inventory only.";
      return `${a.name} stays secure against known quantum attacks.`;
    case "pq-safe":
      return `${a.name} is post-quantum: nice work.`;
  }
}

export function scanText(relPath: string, raw: string, type: FileType, warnings?: string[]): Finding[] {
  const { text, strings } = lex(raw, type.style);
  const starts = lineStarts(raw);
  const hits: Hit[] = [];

  // 1. Regex rules
  for (const r of rulesFor(type.language)) {
    if (r.hints && !r.hints.some((h) => raw.includes(h))) continue;
    if (r.fileRequires && !r.fileRequires.test(text)) continue;
    if (r.fileExcludes && r.fileExcludes.test(text)) continue;
    const src = r.raw ? raw : text;
    const re = r.pattern.global ? r.pattern : new RegExp(r.pattern.source, r.pattern.flags + "g");
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) {
      if (m[0].length === 0) { re.lastIndex++; continue; }
      // A function definition named like a crypto API (`function createECDH(`) is not a use of it.
      if (type.kind === "code" && DEFINITION.test(text.slice(Math.max(0, m.index - 30), m.index))) continue;
      // A call written inside a string literal ("Use Math.random() ...", a code sample in a template) is text, not a call.
      // Rules allowed inside strings still skip long / multi-line strings (code samples in docs).
      if (type.kind === "code" && !r.raw) {
        const sr = rangeAt(strings, m.index);
        if (sr && (!r.inStrings || sr[1] - sr[0] > 120 || raw.slice(sr[0], sr[1]).includes("\n"))) continue;
      }
      const ctx = makeCtx(m, text, raw, relPath, type);
      let picks: Pick[] = [];
      try {
        if (r.resolve) {
          const p = r.resolve(ctx);
          picks = p ? (Array.isArray(p) ? p : [p]) : [];
        } else if (r.algorithm) {
          picks = [{ algorithmId: r.algorithm }];
        }
      } catch (e) {
        warnings?.push(`${relPath}: rule ${r.id} failed: ${(e as Error).message}`);
      }
      for (const p of picks) {
        hits.push({
          ruleId: r.id,
          kind: r.kind ?? (type.kind === "config" ? "config" : "call"),
          priority: r.priority ?? (r.kind === "import" ? -10 : 0),
          start: p.at ?? m.index,
          end: m.index + m[0].length,
          pick: p,
          rule: r,
        });
      }
    }
  }

  // 2. Dependency manifests
  if (type.kind === "dependency" && type.flavor) {
    for (const d of detectDependencies(text, type.flavor)) {
      hits.push({ ruleId: d.ruleId, kind: "dependency", priority: 0, start: d.index, end: d.index + 1, pick: d.pick });
    }
  }

  // 3. Key material (any non-manifest file)
  if (type.kind !== "dependency" && raw.includes("-----BEGIN ")) {
    for (const k of detectPem(raw)) hits.push({ ruleId: k.ruleId, kind: "key-material", priority: 5, start: k.index, end: k.index + 1, pick: k.pick, snippet: k.snippet });
  }
  if (type.kind === "pem") {
    for (const k of detectSshPublicKeys(raw)) hits.push({ ruleId: k.ruleId, kind: "key-material", priority: 5, start: k.index, end: k.index + 1, pick: k.pick, snippet: k.snippet });
  }

  // 4. Overlap suppression: when different rules match the same text, the higher priority wins.
  hits.sort((a, b) => b.priority - a.priority || a.start - b.start);
  const accepted: Hit[] = [];
  for (const h of hits) {
    const clash = accepted.some((o) => o.ruleId !== h.ruleId && o.priority > h.priority && h.start < o.end && o.start < h.end);
    if (!clash) accepted.push(h);
  }

  // 5. Build findings
  const inTestOrVendor = isTestOrVendor(relPath);
  const built: Internal[] = [];
  for (const h of accepted) {
    const a = ALGOS[h.pick.algorithmId];
    if (!a) {
      warnings?.push(`${relPath}: unknown algorithm id ${h.pick.algorithmId} from ${h.ruleId}`);
      continue;
    }
    const primitive: Primitive = h.pick.primitive ?? h.rule?.primitive ?? a.primitive;
    // An import says nothing about how the key is used, so it is treated like key generation.
    const keygen = h.pick.keygen ?? h.rule?.keygen ?? h.kind === "import";
    let confidence: Confidence = h.pick.confidence ?? h.rule?.confidence ?? (h.kind === "import" || h.kind === "dependency" ? "low" : "high");
    const { line, column } = position(starts, h.start);
    const snippet = h.snippet ?? sanitizeSnippet(lineText(raw, starts, line));
    let nonSecurity = false;
    if (h.rule?.hashContext && (a.id === "md5" || a.id === "sha1")) {
      nonSecurity = /usedforsecurity=False/.test(h.pick.detail ?? "") || nonSecurityHashContext(raw, starts, line, relPath);
    }
    const isPrivate = h.kind === "key-material" && !h.pick.publicMaterial;
    const base = baseSeverity({ risk: a.risk, primitive, keygen, publicMaterial: h.pick.publicMaterial, dependency: h.kind === "dependency" });
    const severity: Severity = adjustSeverity(base, {
      nonSecurityHash: nonSecurity,
      lowConfidence: confidence === "low" && h.kind !== "dependency" && !nonSecurity,
      inTestOrVendor,
    });
    if (nonSecurity) confidence = "low";

    const op = h.pick.op ?? h.rule?.op ?? DEFAULT_OP[primitive];
    const title = `${displayName(a, h.pick.keyBits)} ${op}`.trim();
    let message = `${title}${h.pick.detail ? ` (${h.pick.detail})` : ""}. ${riskSentence(a, primitive, keygen, isPrivate)}`;
    if (nonSecurity) message += " This looks like a non-security use (cache key, ETag or checksum), so severity is lowered; prefer SHA-256 if it ever protects integrity.";
    if (h.kind === "import") message += " Only an import was found, no call site.";
    if (h.kind === "dependency") message += " Dependency inventory: usage is reported where it is called.";
    if (inTestOrVendor) message += " Found in test, example or vendored code, so severity is lowered.";

    const remediation: Finding["remediation"] = { summary: a.fix, replaceWith: a.replaceWith };
    const guideId = guideLookup?.(a.id, type.language);
    if (guideId) remediation.guideId = guideId;

    built.push({
      id: findingId(h.ruleId, relPath, line, snippet),
      ruleId: h.ruleId,
      algorithmId: a.id,
      title,
      severity,
      quantumRisk: a.risk,
      primitive,
      file: relPath,
      line,
      column,
      snippet,
      language: type.language,
      confidence,
      message,
      remediation,
      inTestOrVendor,
      kind: h.kind,
    });
  }

  return dedupe(built).map(({ kind: _k, ...f }) => f);
}

const CONF_RANK: Record<Confidence, number> = { low: 0, medium: 1, high: 2 };

function dedupe(list: Internal[]): Internal[] {
  // Same line + same algorithm: keep the most severe / most confident.
  const byKey = new Map<string, Internal>();
  for (const f of list) {
    const k = `${f.line}|${f.algorithmId}`;
    const prev = byKey.get(k);
    if (!prev || severityRank(f.severity) > severityRank(prev.severity) || (f.severity === prev.severity && CONF_RANK[f.confidence] > CONF_RANK[prev.confidence])) {
      byKey.set(k, f);
    }
  }
  let out = [...byKey.values()];
  // Imports are dropped when a real call site of the same family exists in the file; otherwise one per algorithm.
  const families = new Set(out.filter((f) => f.kind !== "import").map((f) => ALGOS[f.algorithmId]!.family));
  const seenImport = new Set<string>();
  out = out
    .sort((a, b) => a.line - b.line || a.column - b.column)
    .filter((f) => {
      if (f.kind !== "import") return true;
      if (families.has(ALGOS[f.algorithmId]!.family)) return false;
      if (seenImport.has(f.algorithmId)) return false;
      seenImport.add(f.algorithmId);
      return true;
    });
  return out;
}

function makeCtx(m: RegExpExecArray, text: string, raw: string, path: string, type: FileType): MatchCtx {
  return {
    m,
    text,
    raw,
    path,
    language: type.language,
    args() {
      const open = text.indexOf("(", m.index);
      if (open < 0 || open > m.index + m[0].length + 2) return "";
      let depth = 0;
      const limit = Math.min(text.length, open + 4000);
      let q = "";
      for (let i = open; i < limit; i++) {
        const c = text[i]!;
        if (q) {
          if (c === "\\") { i++; continue; }
          if (c === q) q = "";
          continue;
        }
        if (c === "'" || c === '"' || c === "`") { q = c; continue; }
        if (c === "(") depth++;
        else if (c === ")") {
          depth--;
          if (depth === 0) return text.slice(open + 1, i);
        }
      }
      return text.slice(open + 1, limit);
    },
    after(n = 400, stop?: RegExp) {
      const from = m.index;
      let s = text.slice(from, from + n);
      if (stop) {
        const re = new RegExp(stop.source, stop.flags.replace("g", "") + "g");
        re.lastIndex = m[0].length;
        const next = re.exec(s);
        if (next && next.index >= m[0].length) s = s.slice(0, next.index);
      }
      return s;
    },
    around(n = 300) {
      return text.slice(Math.max(0, m.index - n), m.index + m[0].length + n);
    },
    resolve(ident: string) {
      const id = ident.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(?:^|[^\\w.$])\\$?${id}\\s*(?::\\s*[\\w<>\\[\\]. ]{1,40})?(?:=|:=|=>)\\s*(?:['"\`]([^'"\`\\n]+)['"\`]|(\\d[\\d_]*)\\b)`, "m");
      const r = re.exec(text);
      if (r) return r[1] ?? r[2];
      // Java/C#/Go typed constants: `static final int KEY_SIZE = 1024;` / `const keySize = 1024`
      const re2 = new RegExp(`\\b${id}\\s*=\\s*(\\d[\\d_]*)\\b`);
      return re2.exec(text)?.[1];
    },
  };
}
