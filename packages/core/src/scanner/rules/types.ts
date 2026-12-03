import type { Confidence, Language, Primitive } from "../../types";

/** What a rule decided a match means. */
export interface Pick {
  algorithmId: string;
  /** Key size in bits when visible (RSA modulus, AES key, DH group). */
  keyBits?: number;
  /** Override the algorithm's default primitive (e.g. RSA used for signing). */
  primitive?: Primitive;
  confidence?: Confidence;
  /** Short operation label used in the title, e.g. "key generation", "encryption". */
  op?: string;
  /** Extra detail for the message, e.g. "curve P-256". */
  detail?: string;
  /** Key generation whose purpose is not visible: capped at high (see severity.ts). */
  keygen?: boolean;
  /** Public certificate / public key file (see severity.ts). */
  publicMaterial?: boolean;
  /** Override the location (absolute offset into the file). */
  at?: number;
}

export interface MatchCtx {
  m: RegExpExecArray;
  /** File text with comments blanked out. */
  text: string;
  raw: string;
  path: string;
  language: Language;
  /** Balanced argument list of the first call that starts at/after the match (without the parens). */
  args(): string;
  /** Stripped text from the match start, `n` chars, cut before `stop` if it occurs again. */
  after(n?: number, stop?: RegExp): string;
  /** Stripped text before and after the match. */
  around(n?: number): string;
  /** Resolve an identifier to a string/number literal assigned somewhere in the file (memoized per file). */
  resolve(ident: string): string | undefined;
  /** `re.test(text)` on the whole comment-stripped file, memoized per file: use this instead of testing ctx.text per match. */
  fileHas(re: RegExp): boolean;
}

export type RuleKind = "call" | "import" | "config" | "dependency" | "key-material";

export interface Rule {
  /** e.g. "js.crypto.generateKeyPair". */
  id: string;
  languages: Language[];
  pattern: RegExp;
  /** At least one of these substrings must be in the file before the regex is tried (speed). */
  hints?: string[];
  /** The comment-stripped file must match this (e.g. an import of the library). */
  fileRequires?: RegExp;
  /** Skip if the stripped file matches this. */
  fileExcludes?: RegExp;
  /** Fixed algorithm, or compute it from the match. Return null to discard the match. */
  algorithm?: string;
  resolve?: (ctx: MatchCtx) => Pick | Pick[] | null | undefined;
  op?: string;
  primitive?: Primitive;
  confidence?: Confidence;
  keygen?: boolean;
  kind?: RuleKind;
  /** Apply the non-security hash heuristic (etag, cache key, checksum). */
  hashContext?: boolean;
  /** When two rules match overlapping text, the higher priority wins. Default 0; imports -10. */
  priority?: number;
  /** Match against the raw text instead of the comment-stripped text. */
  raw?: boolean;
  /** Allow matches that start inside a string literal (default: such matches are ignored in code). */
  inStrings?: boolean;
}

/** Build a rule with defaults. */
export function rule(r: Rule): Rule {
  return r;
}

// ---------------------------------------------------------------------------
// Shared parsers for algorithm names that appear in many languages
// ---------------------------------------------------------------------------

export function int(s: string | undefined): number | undefined {
  if (!s) return undefined;
  const t = s.replace(/_/g, "").trim();
  if (!/^\d+$/.test(t)) return undefined;
  return Number(t);
}

/** RSA pick from a key size: < 2048 bits is classically broken. */
export function rsaPick(bits: number | undefined, extra: Partial<Pick> = {}): Pick {
  if (bits !== undefined && bits < 2048) return { algorithmId: "rsa-1024", keyBits: bits, ...extra };
  return { algorithmId: "rsa", keyBits: bits, ...extra };
}

/** Find a number either literally or via a resolvable identifier. */
export function numberArg(ctx: MatchCtx, s: string | undefined): number | undefined {
  if (!s) return undefined;
  const direct = int(s);
  if (direct !== undefined) return direct;
  const id = s.trim();
  if (/^[A-Za-z_$][\w$.]*$/.test(id)) {
    const last = id.split(".").pop()!;
    return int(ctx.resolve(last));
  }
  return undefined;
}

/** Map an OpenSSL-style cipher name ("aes-128-gcm", "des-ede3-cbc", "AES-256-ECB", "rc4", "bf-cbc") to picks. */
export function cipherPick(name: string): Pick | null {
  const n = name.toLowerCase().replace(/_/g, "-");
  if (/^(aes|aes-?\d{3})(-|$)/.test(n) || /^id-aes/.test(n)) {
    const bits = int(n.match(/aes-?(128|192|256)/)?.[1]);
    if (/-ecb$/.test(n) || /^aes-?\d*-?ecb/.test(n)) return { algorithmId: "aes-ecb", keyBits: bits, detail: `cipher ${name}` };
    if (bits === 128) return { algorithmId: "aes-128", keyBits: 128, detail: `cipher ${name}` };
    if (bits === 192) return { algorithmId: "aes-192", keyBits: 192, detail: `cipher ${name}` };
    if (bits === 256) return { algorithmId: "aes-256", keyBits: 256, detail: `cipher ${name}` };
    return null;
  }
  if (/^(des-ede3|des3|3des|tripledes|des-ede)/.test(n)) return { algorithmId: "3des", detail: `cipher ${name}` };
  if (/^des(-|$|x)/.test(n)) return { algorithmId: "des", detail: `cipher ${name}` };
  if (/^(rc4|arcfour)/.test(n)) return { algorithmId: "rc4", detail: `cipher ${name}` };
  if (/^(bf|blowfish)(-|$)/.test(n)) return { algorithmId: "blowfish", detail: `cipher ${name}` };
  if (/^chacha20-poly1305$/.test(n)) return { algorithmId: "chacha20-poly1305" };
  return null;
}

/** Java JCA Cipher transformation, e.g. "AES/ECB/PKCS5Padding", "RSA/ECB/OAEPWithSHA-256AndMGF1Padding", "AES". */
export function javaCipherPick(t: string): Pick | null {
  const [alg = "", mode = ""] = t.split("/");
  const a = alg.toUpperCase();
  const md = mode.toUpperCase();
  if (a === "RSA") return { algorithmId: "rsa", primitive: "public-key-encryption", op: "encryption", detail: `transformation ${t}` };
  if (a === "ECIES") return { algorithmId: "ecies", op: "encryption" };
  if (a.startsWith("AES")) {
    const bits = int(a.match(/AES_?(128|192|256)/)?.[1]);
    // "AES" alone defaults to AES/ECB/PKCS5Padding in the JCA.
    if (md === "ECB" || mode === "") return { algorithmId: "aes-ecb", keyBits: bits, detail: mode === "" ? `"${t}" defaults to ECB mode` : `transformation ${t}` };
    if (bits === 128) return { algorithmId: "aes-128", keyBits: 128 };
    if (bits === 256) return { algorithmId: "aes-256", keyBits: 256 };
    return null;
  }
  if (a === "DESEDE" || a === "TRIPLEDES" || a === "3DES") return { algorithmId: "3des", detail: `transformation ${t}` };
  if (a === "DES") return { algorithmId: "des", detail: `transformation ${t}` };
  if (a === "RC4" || a === "ARCFOUR") return { algorithmId: "rc4" };
  if (a === "BLOWFISH") return { algorithmId: "blowfish" };
  if (a === "CHACHA20-POLY1305") return { algorithmId: "chacha20-poly1305" };
  return null;
}

/** Hash name to algorithm id (md5, sha1, sha256, SHA-256, sha3-256...). */
export function hashPick(name: string): Pick | null {
  const n = name.toLowerCase().replace(/[_\s]/g, "-");
  if (n === "md5" || n === "md-5") return { algorithmId: "md5" };
  if (n === "sha1" || n === "sha-1" || n === "sha") return { algorithmId: "sha1" };
  if (n === "sha224" || n === "sha-224") return { algorithmId: "sha-224" };
  if (n === "sha256" || n === "sha-256") return { algorithmId: "sha-256" };
  if (n === "sha384" || n === "sha-384") return { algorithmId: "sha-384" };
  if (n === "sha512" || n === "sha-512" || n === "sha512-256" || n === "sha-512-256") return { algorithmId: "sha-512" };
  if (/^sha3/.test(n) || /^shake/.test(n)) return { algorithmId: "sha3" };
  return null;
}

export function hmacPick(hash: string): Pick | null {
  const h = hashPick(hash);
  if (!h) return null;
  switch (h.algorithmId) {
    case "md5": return { algorithmId: "hmac-md5" };
    case "sha1": return { algorithmId: "hmac-sha1" };
    case "sha-512": case "sha-384": return { algorithmId: "hmac-sha512" };
    case "sha-256": return { algorithmId: "hmac-sha256" };
    default: return null;
  }
}

/** JOSE "alg" value to a pick. */
export function jwtPick(alg: string): Pick | null {
  const a = alg.trim().replace(/['"`\s]/g, "");
  if (/^(RS|PS)(256|384|512)$/.test(a)) return { algorithmId: "jwt-rs256", detail: `JWT alg ${a}`, op: "JWT signing" };
  if (/^ES(256|384|512|256K)$/.test(a)) return { algorithmId: "jwt-es256", detail: `JWT alg ${a}`, op: "JWT signing" };
  if (/^HS(256|384|512)$/.test(a)) return { algorithmId: "jwt-hs256", detail: `JWT alg ${a}`, op: "JWT signing" };
  if (a === "EdDSA" || a === "Ed25519") return { algorithmId: "ed25519", primitive: "signature", detail: `JWT alg ${a}`, op: "JWT signing" };
  if (/^ML-DSA-(44|65|87)$/.test(a)) return { algorithmId: `ml-dsa-${a.slice(7)}`, op: "JWT signing" };
  if (/^RSA-OAEP/.test(a) || a === "RSA1_5") return { algorithmId: "rsa", primitive: "public-key-encryption", op: "JWE key wrapping", detail: `JWE alg ${a}` };
  if (/^ECDH-ES/.test(a)) return { algorithmId: "ecdh", op: "JWE key agreement", detail: `JWE alg ${a}` };
  return null;
}

const PQ_GROUP = /mlkem|ml-kem|kyber|sntrup|frodo|hqc|bike/i;

/**
 * A TLS/SSH key-exchange group list ("X25519MLKEM768:X25519:prime256v1").
 * Any post-quantum group present => one pq-safe pick (the hybrid is negotiated first by modern peers).
 * Otherwise one finding for the classical groups configured.
 */
export function groupListPicks(list: string, at?: number): Pick[] {
  const groups = list.split(/[\s:,;]+/).map((g) => g.replace(/['"`{}\[\]()]/g, "").replace(/^tls\.|^\w+::/, "").trim()).filter(Boolean);
  if (groups.length === 0) return [];
  if (groups.every((g) => /^(auto|automatic|default)$/i.test(g))) return [];
  const pq = groups.find((g) => PQ_GROUP.test(g));
  if (pq) {
    let id = "x25519mlkem768";
    if (/sntrup/i.test(pq)) id = "sntrup761x25519";
    else if (/^mlkem1024$|ml-kem-1024|mlkem1024$/i.test(pq) && !/x25519|p256|p384|secp/i.test(pq)) id = "ml-kem-1024";
    return [{ algorithmId: id, detail: `post-quantum group ${pq} enabled`, op: "key exchange", at }];
  }
  const has25519 = groups.some((g) => /x25519|curve25519/i.test(g));
  const hasDh = groups.some((g) => /^(ffdhe|diffie-hellman|dh)/i.test(g));
  const id = has25519 ? "x25519" : hasDh ? "dh" : "ecdh";
  return [{ algorithmId: id, detail: `classical-only groups ${groups.join(", ")}`, op: "key exchange configuration", at }];
}
