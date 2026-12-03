/**
 * Fuzzy lookup from whatever a person (or agent) types — "RSA-2048", "Kyber", "ECDSA P-256",
 * "sha1", "X25519Kyber768" — to knowledge-base algorithms.
 */
import { ALGORITHMS } from "../knowledge";
import type { Algorithm, Language } from "../types";

/** Lowercase, keep only letters and digits. "ECDSA P-256" -> "ecdsap256". */
export function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Common names that don't look like our ids. Values are candidate ids, best first;
 * the first one that exists in the knowledge base wins.
 */
const ALIASES: Record<string, string[]> = {
  kyber: ["ml-kem-768", "ml-kem"],
  kyber512: ["ml-kem-512", "ml-kem"],
  kyber768: ["ml-kem-768", "ml-kem"],
  kyber1024: ["ml-kem-1024", "ml-kem"],
  crystalskyber: ["ml-kem-768", "ml-kem"],
  mlkem: ["ml-kem-768", "ml-kem"],
  dilithium: ["ml-dsa-65", "ml-dsa"],
  dilithium2: ["ml-dsa-44", "ml-dsa"],
  dilithium3: ["ml-dsa-65", "ml-dsa"],
  dilithium5: ["ml-dsa-87", "ml-dsa"],
  crystalsdilithium: ["ml-dsa-65", "ml-dsa"],
  mldsa: ["ml-dsa-65", "ml-dsa"],
  sphincs: ["slh-dsa", "slh-dsa-sha2-128s"],
  sphincsplus: ["slh-dsa", "slh-dsa-sha2-128s"],
  slhdsa: ["slh-dsa", "slh-dsa-sha2-128s"],
  falcon: ["fn-dsa", "falcon"],
  fndsa: ["fn-dsa", "falcon"],
  x25519kyber768: ["x25519kyber768", "x25519mlkem768"],
  x25519kyber768draft00: ["x25519kyber768", "x25519mlkem768"],
  x25519mlkem768: ["x25519mlkem768", "x25519-ml-kem-768"],
  hybrid: ["x25519mlkem768"],
  ecc: ["ecdsa", "ecdh"],
  ec: ["ecdsa", "ecdh"],
  ellipticcurve: ["ecdsa", "ecdh"],
  p256: ["ecdsa-p256", "ecdsa"],
  p384: ["ecdsa-p384", "ecdsa"],
  p521: ["ecdsa-p521", "ecdsa"],
  secp256r1: ["ecdsa-p256", "ecdsa"],
  prime256v1: ["ecdsa-p256", "ecdsa"],
  secp384r1: ["ecdsa-p384", "ecdsa"],
  secp256k1: ["ecdsa-secp256k1", "ecdsa"],
  ecdhe: ["ecdh"],
  dhe: ["dh", "diffie-hellman"],
  diffiehellman: ["dh", "diffie-hellman"],
  ffdh: ["dh", "diffie-hellman"],
  curve25519: ["x25519"],
  ed448: ["ed448", "eddsa"],
  ed25519: ["ed25519", "eddsa"],
  eddsa: ["ed25519", "eddsa"],
  rsa: ["rsa"],
  rsaoaep: ["rsa-oaep", "rsa"],
  rsapss: ["rsa-pss", "rsa"],
  pkcs1: ["rsa-pkcs1v15", "rsa"],
  sha1: ["sha-1", "sha1"],
  sha: ["sha-1", "sha1"],
  sha2: ["sha-256"],
  sha256: ["sha-256"],
  sha384: ["sha-384"],
  sha512: ["sha-512"],
  sha3: ["sha3", "sha3-256", "sha-3"],
  md5: ["md5"],
  des: ["des"],
  "3des": ["3des", "tdes", "triple-des"],
  tripledes: ["3des", "tdes", "triple-des"],
  desede: ["3des", "tdes", "triple-des"],
  rc4: ["rc4"],
  arcfour: ["rc4"],
  aes: ["aes-128", "aes-128-gcm", "aes-256"],
  aes128: ["aes-128", "aes-128-gcm", "aes-128-cbc"],
  aes256: ["aes-256", "aes-256-gcm", "aes-256-cbc"],
  chacha: ["chacha20-poly1305", "chacha20"],
  chacha20: ["chacha20-poly1305", "chacha20"],
  hmac: ["hmac-sha256", "hmac"],
  dsa: ["dsa"],
};

export interface AlgorithmMatch {
  algorithm?: Algorithm;
  /** How sure we are: exact id/name, alias, or a best guess. */
  how: "id" | "name" | "alias" | "fuzzy" | "none";
  /** Other plausible matches, best first (excludes `algorithm`). */
  alternatives: Algorithm[];
}

function scoreAlgorithm(a: Algorithm, q: string): number {
  const id = norm(a.id);
  const name = norm(a.name);
  if (id === q || name === q) return 100;
  let s = 0;
  if (id.startsWith(q) || name.startsWith(q)) s = Math.max(s, 70 - Math.min(20, Math.abs(id.length - q.length)));
  if (q.startsWith(id) && id.length >= 2) s = Math.max(s, 60 + Math.min(20, id.length));
  if (q.startsWith(name) && name.length >= 2) s = Math.max(s, 55 + Math.min(20, name.length));
  if (id.includes(q) || name.includes(q)) s = Math.max(s, 45);
  if (q.length >= 3 && (q.includes(id) || q.includes(name))) s = Math.max(s, 40 + Math.min(15, id.length));
  if (norm(a.family).includes(q) && q.length >= 3) s = Math.max(s, 25);
  return s;
}

/**
 * Resolve free text to an algorithm. Order: exact id -> exact name -> alias (with key size
 * e.g. "RSA-2048" -> "rsa-2048" then "rsa") -> fuzzy substring scoring.
 */
export function resolveAlgorithm(query: string, algorithms: Algorithm[] = ALGORITHMS): AlgorithmMatch {
  const raw = query.trim();
  if (!raw || algorithms.length === 0) return { how: "none", alternatives: [] };
  const byId = new Map(algorithms.map((a) => [a.id.toLowerCase(), a]));
  const byNormId = new Map(algorithms.map((a) => [norm(a.id), a]));
  const byNormName = new Map(algorithms.map((a) => [norm(a.name), a]));
  const q = norm(raw);

  const ranked = () =>
    algorithms
      .map((a) => ({ a, s: scoreAlgorithm(a, q) }))
      .filter((x) => x.s > 0)
      .sort((x, y) => y.s - x.s || x.a.id.length - y.a.id.length);
  const alts = (exclude?: Algorithm) =>
    ranked()
      .map((x) => x.a)
      .filter((a) => a !== exclude)
      .slice(0, 5);

  const exact = byId.get(raw.toLowerCase()) ?? byNormId.get(q);
  if (exact) return { algorithm: exact, how: "id", alternatives: alts(exact) };
  const named = byNormName.get(q);
  if (named) return { algorithm: named, how: "name", alternatives: alts(named) };

  // Aliases, trying the whole string and then progressively shorter word prefixes.
  // "ECDSA P-256" -> tries "ecdsap256", then words "p256", "ecdsa".
  const words = raw.toLowerCase().split(/[\s,/()]+/).map(norm).filter(Boolean);
  const keys = [q, ...words.slice().reverse(), ...words];
  for (const key of keys) {
    for (const cand of ALIASES[key] ?? []) {
      const hit = byId.get(cand) ?? byNormId.get(norm(cand));
      if (hit) return { algorithm: hit, how: "alias", alternatives: alts(hit) };
    }
  }
  // Strip a trailing key size: "rsa2048" -> "rsa", "aes128gcm" stays for fuzzy.
  const base = q.replace(/\d{3,5}$/, "");
  if (base && base !== q) {
    const hit = byNormId.get(base) ?? byNormName.get(base);
    if (hit) return { algorithm: hit, how: "alias", alternatives: alts(hit) };
    for (const cand of ALIASES[base] ?? []) {
      const h = byId.get(cand) ?? byNormId.get(norm(cand));
      if (h) return { algorithm: h, how: "alias", alternatives: alts(h) };
    }
  }

  const r = ranked();
  if (r.length && r[0]!.s >= 40) return { algorithm: r[0]!.a, how: "fuzzy", alternatives: r.slice(1, 6).map((x) => x.a) };
  return { how: "none", alternatives: r.slice(0, 5).map((x) => x.a) };
}

const LANGUAGE_ALIASES: Record<string, Language> = {
  js: "javascript",
  javascript: "javascript",
  node: "javascript",
  nodejs: "javascript",
  ts: "typescript",
  typescript: "typescript",
  py: "python",
  python: "python",
  go: "go",
  golang: "go",
  java: "java",
  kotlin: "kotlin",
  kt: "kotlin",
  csharp: "csharp",
  "c#": "csharp",
  cs: "csharp",
  dotnet: "csharp",
  ".net": "csharp",
  rust: "rust",
  rs: "rust",
  c: "c",
  cpp: "cpp",
  "c++": "cpp",
  php: "php",
  ruby: "ruby",
  rb: "ruby",
  swift: "swift",
  config: "config",
  nginx: "config",
  openssl: "config",
};

export function resolveLanguage(input: string | undefined): Language | undefined {
  if (!input) return undefined;
  const k = input.trim().toLowerCase();
  return LANGUAGE_ALIASES[k] ?? LANGUAGE_ALIASES[norm(k)];
}
