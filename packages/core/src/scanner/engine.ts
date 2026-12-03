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
import { detectPem, detectSshPublicKeys, type KeyHit } from "./rules/keys";
import type { MatchCtx, Pick, Rule, RuleKind } from "./rules/types";
import { adjustSeverity, baseSeverity, severityRank } from "./severity";
import { assignFingerprints, markInlineSuppressions } from "./suppress";
import { lex, rangeAt, lineStarts, lineText, position, sanitizeSnippet, stripControl } from "./text";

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

/** Words near a hash call that say it is not protecting anything: cache keys, ETags, checksums, ids, version stamps. */
const NON_SECURITY_WORDS = /(e_?tag|entity_?tag|cache|checksum|check_sum|dedup|gravatar|fingerprint|content_?hash|file_?hash|lock_?hash|filename|file_name|bucket|shard|partition|usedforsecurity\s*=\s*False|non[- ]?security|not (?:used )?for security|websocket|\bversions?\b|\bstamp\b|object_?id|git_?(?:object|oid|sha))/i;
/** Identifiers like `componentKeyPath =`, `requestId =`, `asset_name =`: a hash used as an identifier. Case-sensitive on purpose. */
const NON_SECURITY_IDS = /(?:\w(?:Path|Id|Uuid|Guid|Name)|\w_(?:path|id|uuid|guid|name)|\b(?:id|uuid|guid|name|path))\s*[:=]/;
/** A digest cut down to a few characters is an identifier, not an integrity check: `.slice(0, 12)`, `[:16]`, `.AsSpan(0, 6)`. */
const TRUNCATED = /(?:\.(?:slice|substring|substr|Substring|AsSpan|subarray|Take)\s*\(\s*0\s*,\s*\d{1,2}\s*\)|(?:\)|\b(?:h|hex|hx|digest|hashed|hash|sum|d))\s*\[\s*0?\s*:\s*\d{1,2}\s*\])/;
const SECURITY = /(passw|secret|token|signature|\bsign(?:ed|ing)?\b|\bauth(?!or)|credential|hmac|private|\bsalt\b|session_?(?:id|key|token|secret)|\bkey\s*=|\biv\b|\bnonce\b|\bcipher|encrypt|decrypt|\bkdf\b|derive)/i;
/** Function names that say what the hash is for. */
const NON_SECURITY_FN = /(cache|e_?tag|entitytag|checksum|fingerprint|dedup|version|stamp|digest_?name|slug|shard|bucket|partition|lock_?hash|content_?hash|file_?hash|uuid|guid)/i;
/** `seedId`, `row_id`: case-sensitive so `legacyID`-style shouting is not over-matched. */
const NON_SECURITY_FN_ID = /(?:^|_)id$|[a-z]Id$/;
/** The nearest enclosing function/method definition name (looks back up to 25 lines). */
const FN_DEF = /(?:\b(?:def|function\*?|func|fn|sub)\s+(?:\([^)]*\)\s*)?([A-Za-z_$][\w$]*)|^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?:function\b|\([^)]*\)\s*(?::[^=]{1,60})?=>|[A-Za-z_$][\w$]*\s*=>)|\b(?:public|private|protected|internal|static)\b[^=;(\n]{0,120}?\b([A-Za-z_]\w*)\s*\()/;

function enclosingFunction(raw: string, starts: number[], line: number): string | undefined {
  for (let l = line; l >= Math.max(1, line - 25); l--) {
    const m = FN_DEF.exec(lineText(raw, starts, l));
    if (m) return m[1] ?? m[2] ?? m[3];
  }
  return undefined;
}

function linesText(raw: string, starts: number[], from: number, to: number): string {
  const out: string[] = [];
  for (let l = Math.max(1, from); l <= Math.min(starts.length, to); l++) out.push(lineText(raw, starts, l));
  return out.join("\n");
}

/**
 * True when an MD5/SHA-1 call looks like a non-security use (cache key, ETag, checksum, id, version stamp).
 * Security words on the call's own lines (password, token, signature, key =, iv...) always win.
 */
export function nonSecurityHashContext(raw: string, starts: number[], line: number, relPath: string): boolean {
  const near = linesText(raw, starts, line - 1, line + 1);
  const fn = enclosingFunction(raw, starts, line);
  if (SECURITY.test(near) || (fn && SECURITY.test(fn))) return false;
  if (/(etag|cache|checksum|fingerprint|websocket)/i.test(relPath)) return true;
  if (NON_SECURITY_WORDS.test(near) || NON_SECURITY_IDS.test(near)) return true;
  if (fn && (NON_SECURITY_FN.test(fn) || NON_SECURITY_FN_ID.test(fn))) return true;
  // The statement may continue over a few lines: `crypto\n .createHash('sha1')\n .digest('base64')\n .substring(0, 27)`.
  return TRUNCATED.test(linesText(raw, starts, line, line + 3));
}

/** Names of password-like values: pw, pwd, pass, password, passwd, passphrase, secret (any casing, inside identifiers too). */
const PASSWORD_NAME = /(?:passw(?:or)?d|passphrase|(?:\b|_)(?:pwd?|pass|secret)\b)/i;
const PASSWORD_CAMEL = /[a-z](?:Pwd?|Pass|Secret|Passphrase)\b/;

/** True when the hashed input (the rest of the call's line, or an `.update(...)` on the next line) is password-like. */
function passwordArgument(raw: string, starts: number[], line: number, at: number): boolean {
  const end = starts[line + 1] !== undefined ? starts[line + 1]! : raw.length;
  const rest = raw.slice(at, Math.min(end, at + 400));
  const next = lineText(raw, starts, line + 1);
  const scope = rest + (/^\s*\.(?:update|digest)\b|^\s*\w+\.update\s*\(/.test(next) ? "\n" + next.slice(0, 400) : "");
  const code = scope.replace(/["'`][^"'`\n]*["'`]/g, '""');
  return PASSWORD_NAME.test(code) || PASSWORD_CAMEL.test(code);
}

const BUNDLE_NAME = /(?:^|\/)[^/]*(?:cacert|ca[-_]?bundle|ca[-_]?certificates|ca[-_]?certs|trust|roots?|bundle)[^/]*$/i;

/**
 * A CA trust bundle (certifi's cacert.pem, an RDS/AWS CA bundle, ca-certificates.crt) is a list of other people's
 * root certificates: one low-confidence inventory finding per file, not one finding (and a SHA-1 alarm) per root.
 */
function collapseTrustBundle(keys: KeyHit[], relPath: string): KeyHit[] {
  const certs = keys.filter((k) => k.ruleId === "key.pem.certificate" && k.pick.primitive === "certificate");
  const others = keys.filter((k) => k.ruleId !== "key.pem.certificate");
  const isBundle = certs.length >= 5 || (certs.length >= 2 && BUNDLE_NAME.test(relPath));
  if (!isBundle || others.some((k) => k.ruleId === "key.pem.private" || k.ruleId === "key.pem.openssh")) return keys;
  const counts = new Map<string, number>();
  for (const c of certs) counts.set(c.pick.algorithmId, (counts.get(c.pick.algorithmId) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]![0];
  const label: Record<string, string> = { "x509-rsa-cert": "RSA", "x509-ec-cert": "EC", "x509-ed25519-cert": "Ed25519", "x509-pq-cert": "post-quantum", "rsa-1024": "RSA < 2048" };
  const mix = [...counts.entries()].map(([id, n]) => `${n} ${label[id] ?? id}`).join(", ");
  const first = certs[0]!;
  return [
    {
      ruleId: "key.pem.trust-bundle",
      index: first.index,
      snippet: first.snippet,
      pick: {
        algorithmId: top,
        primitive: "certificate",
        publicMaterial: true,
        confidence: "low",
        op: "CA trust bundle",
        detail: `${certs.length} CA certificates (${mix}); a third-party trust store, rotated by its vendor rather than by you`,
      },
    },
    ...others,
  ];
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
  if (!bits) return a.name;
  switch (a.id) {
    case "rsa":
    case "rsa-1024":
      return `RSA-${bits}`;
    case "x509-rsa-cert":
      return `X.509 certificate (RSA-${bits} key)`;
    case "ssh-rsa":
      return `SSH RSA-${bits} key`;
    case "pgp-rsa":
      return `OpenPGP RSA-${bits} key`;
    case "dh":
      return `${a.name} (${bits}-bit)`;
    default:
      return a.name;
  }
}

const SYNONYM: Record<string, string> = { signing: "signature", sign: "signature", signatures: "signature", keys: "key", certificates: "certificate" };
const titleWords = (s: string) => (s.toLowerCase().match(/[a-z0-9*][a-z0-9.*+\-/]*/g) ?? []).map((w) => SYNONYM[w] ?? w);

/**
 * "<algorithm> <operation>" without repeating words the algorithm name already says:
 * "SSH RSA key" + "SSH public key" -> "SSH RSA public key", "X.509 certificate (EC key)" + "certificate" -> the name alone,
 * "SSH RSA key" + "key generation" -> "SSH RSA key generation".
 */
export function composeTitle(name: string, op: string | undefined): string {
  const o = (op ?? "").trim();
  if (!o) return name;
  const nw = new Set(titleWords(name));
  const ow = titleWords(o);
  if (ow.every((w) => nw.has(w))) return name;
  if (/\bkey$/i.test(name) && /\bkey$/i.test(o)) {
    const quals = o.split(/\s+/).slice(0, -1).filter((w) => !nw.has(titleWords(w)[0] ?? w) && !/^(?:open)?(?:ssh|pgp)$/i.test(w));
    return quals.length ? `${name.replace(/\s*key$/i, "")} ${quals.join(" ")} key` : name;
  }
  let words = o.split(/\s+/);
  // Drop a leading operation word the name already ends with or contains ("SSH RSA key" + "key generation", "Legacy TLS" + "TLS policy").
  if (words.length > 1 && nw.has(titleWords(words[0]!)[0] ?? "")) words = words.slice(1);
  // Names that are already a noun ("X.509 certificate (RSA key)") keep only the new words of the operation.
  if (/\b(?:key|certificate)\b/i.test(name)) words = words.filter((w) => !nw.has(titleWords(w)[0] ?? w));
  return words.length ? `${name} ${words.join(" ")}` : name;
}

function riskSentence(a: AlgoInfo, primitive: Primitive, keygen: boolean, isPrivate: boolean): string {
  const noun = a.keyNoun ?? `${a.name} key`;
  switch (a.risk) {
    case "broken":
      if (primitive === "key-material") return `A large quantum computer could break this ${noun} (Shor's algorithm).${isPrivate ? " Private keys also should not live in source control." : ""}`;
      if ((primitive === "key-exchange" || primitive === "public-key-encryption") && !keygen)
        return `${a.name} can be broken by a large quantum computer, so data protected with it today can be recorded now and decrypted later ("harvest now, decrypt later").`;
      if (keygen) return `A large quantum computer could break this ${noun} (Shor's algorithm), whether it is used for encryption or signatures.`;
      return `A large quantum computer could forge signatures made with this ${noun} (Shor's algorithm); long-lived keys and certificates should move first.`;
    case "classically-broken":
      if (a.id === "tls-legacy") return "TLS 1.0/1.1 and SSL are deprecated and insecure today, quantum computer or not.";
      if (a.id === "insecure-random") return "Non-cryptographic random generators are predictable, so secrets made with them can be guessed.";
      if (a.id === "rsa-1024") return "RSA keys under 2048 bits can already be factored with enough classical computing, and a quantum computer breaks RSA at any size.";
      return `${a.name} is already insecure today, quantum computer or not.`;
    case "weakened":
      return `Grover's algorithm roughly halves ${a.name}'s security against a quantum attacker.`;
    case "safe":
      if (a.id === "crypto-library") return "Recorded for the crypto inventory only: this is not a quantum-safety rating, the algorithms used at its call sites decide the risk.";
      return `${a.name} stays secure against known quantum attacks.`;
    case "pq-safe":
      if (a.id === "pq-library") return "A post-quantum library is in use: nice work. Check it implements the final FIPS 203/204/205 algorithms.";
      return `${a.name} is post-quantum: nice work.`;
  }
}

/** A real file never has this many hits for one rule; past it the input is generated or hostile, so stop resolving. */
const MAX_HITS_PER_RULE = 400;

export function scanText(relPath: string, raw: string, type: FileType, warnings?: string[]): Finding[] {
  const { text, strings } = lex(raw, type.style);
  const starts = lineStarts(raw);
  const hits: Hit[] = [];
  const memo: Memo = { file: new Map(), ident: new Map() };

  // 1. Regex rules
  for (const r of rulesFor(type.language)) {
    if (r.hints && !r.hints.some((h) => raw.includes(h))) continue;
    if (r.fileRequires && !r.fileRequires.test(text)) continue;
    if (r.fileExcludes && r.fileExcludes.test(text)) continue;
    const src = r.raw ? raw : text;
    const re = r.pattern.global ? r.pattern : new RegExp(r.pattern.source, r.pattern.flags + "g");
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    let count = 0;
    while ((m = re.exec(src))) {
      if (m[0].length === 0) { re.lastIndex++; continue; }
      if (++count > MAX_HITS_PER_RULE) {
        warnings?.push(`${relPath}: rule ${r.id} matched more than ${MAX_HITS_PER_RULE} times; the rest were skipped`);
        break;
      }
      // A function definition named like a crypto API (`function createECDH(`) is not a use of it.
      if (type.kind === "code" && DEFINITION.test(text.slice(Math.max(0, m.index - 30), m.index))) continue;
      // A call written inside a string literal ("Use Math.random() ...", a code sample in a template) is text, not a call.
      // Rules allowed inside strings still skip long / multi-line strings (code samples in docs).
      if (type.kind === "code" && !r.raw) {
        const sr = rangeAt(strings, m.index);
        if (sr && (!r.inStrings || sr[1] - sr[0] > 120 || raw.slice(sr[0], sr[1]).includes("\n"))) continue;
      }
      const ctx = makeCtx(m, text, raw, relPath, type, memo);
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
    for (const k of collapseTrustBundle(detectPem(raw), relPath)) hits.push({ ruleId: k.ruleId, kind: "key-material", priority: 5, start: k.index, end: k.index + 1, pick: k.pick, snippet: k.snippet });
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
    // A plain hash (any strength) applied to a password is a password-storage bug: fast hashes are brute-forced offline.
    const passwordHash = !!h.rule?.hashContext && a.primitive === "hash" && h.kind !== "dependency" && passwordArgument(text, starts, line, h.start);
    if (passwordHash) nonSecurity = false;
    const isPrivate = h.kind === "key-material" && !h.pick.publicMaterial;
    const base = passwordHash ? "high" : baseSeverity({ risk: a.risk, primitive, keygen, publicMaterial: h.pick.publicMaterial, dependency: h.kind === "dependency" });
    const severity: Severity = adjustSeverity(base, {
      nonSecurityHash: nonSecurity,
      lowConfidence: confidence === "low" && h.kind !== "dependency" && !nonSecurity,
      inTestOrVendor,
    });
    if (nonSecurity) confidence = "low";

    const op = h.pick.op ?? h.rule?.op ?? DEFAULT_OP[primitive];
    const title = composeTitle(displayName(a, h.pick.keyBits), op);
    let message = `${title}${h.pick.detail ? ` (${h.pick.detail})` : ""}. ${riskSentence(a, primitive, keygen, isPrivate)}`;
    if (passwordHash) message += ` It hashes a password: a fast hash${a.risk === "safe" ? ", even a strong one," : ""} lets stolen hashes be brute-forced offline.`;
    if (nonSecurity) message += " This looks like a non-security use (cache key, ETag or checksum), so severity is lowered; prefer SHA-256 if it ever protects integrity.";
    if (h.kind === "import") message += " Only an import was found, no call site.";
    if (h.kind === "dependency") message += " Dependency inventory: usage is reported where it is called.";
    if (inTestOrVendor) message += " Found in test, example or vendored code, so severity is lowered.";

    const remediation: Finding["remediation"] = passwordHash
      ? { summary: "Hash passwords with Argon2id (or bcrypt / scrypt) and a per-user salt, not a plain hash such as MD5, SHA-1 or SHA-256.", replaceWith: ["argon2", "bcrypt", "scrypt"] }
      : { summary: a.fix, replaceWith: a.replaceWith };
    const guideId = guideLookup?.(a.id, type.language);
    if (guideId) remediation.guideId = guideId;

    built.push({
      id: findingId(h.ruleId, relPath, line, snippet),
      ruleId: h.ruleId,
      algorithmId: a.id,
      title: stripControl(title),
      severity,
      quantumRisk: a.risk,
      primitive,
      file: relPath,
      line,
      column,
      snippet,
      language: type.language,
      confidence,
      message: stripControl(message),
      ...(h.pick.keyBits ? { keyBits: h.pick.keyBits } : {}),
      remediation,
      inTestOrVendor,
      kind: h.kind,
    });
  }

  const findings: Finding[] = dedupe(built).map(({ kind: _k, ...f }) => f);
  assignFingerprints(findings);
  if (raw.includes("pqe-ignore")) markInlineSuppressions(findings, (n) => lineText(raw, starts, n));
  return findings;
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

interface Memo {
  file: Map<string, boolean>;
  ident: Map<string, string | undefined>;
}

function makeCtx(m: RegExpExecArray, text: string, raw: string, path: string, type: FileType, memo: Memo): MatchCtx {
  return {
    m,
    text,
    raw,
    path,
    language: type.language,
    fileHas(re: RegExp) {
      const k = `${re.source}/${re.flags}`;
      let v = memo.file.get(k);
      if (v === undefined) {
        re.lastIndex = 0;
        v = re.test(text);
        re.lastIndex = 0;
        memo.file.set(k, v);
      }
      return v;
    },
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
      if (memo.ident.has(ident)) return memo.ident.get(ident);
      const v = resolveIdent(text, ident);
      memo.ident.set(ident, v);
      return v;
    },
  };
}

function resolveIdent(text: string, ident: string): string | undefined {
  const id = ident.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(?:^|[^\\w.$])\\$?${id}\\s*(?::\\s*[\\w<>\\[\\]. ]{1,40})?(?:=|:=|=>)\\s*(?:['"\`]([^'"\`\\n]+)['"\`]|(\\d[\\d_]*)\\b)`, "m");
  const r = re.exec(text);
  if (r) return r[1] ?? r[2];
  // Java/C#/Go typed constants: `static final int KEY_SIZE = 1024;` / `const keySize = 1024`
  const re2 = new RegExp(`\\b${id}\\s*=\\s*(\\d[\\d_]*)\\b`);
  return re2.exec(text)?.[1];
}
