/** What we know about SSH algorithm names: which are post-quantum, which are weak. */
import type { SshWeakAlgorithm } from "../types";

export const MLKEM768X25519 = "mlkem768x25519-sha256";
export const SNTRUP761X25519 = ["sntrup761x25519-sha512", "sntrup761x25519-sha512@openssh.com"];

/** The KexAlgorithms line we recommend for OpenSSH 9.9+. */
export const RECOMMENDED_KEX = "mlkem768x25519-sha256,sntrup761x25519-sha512,sntrup761x25519-sha512@openssh.com,curve25519-sha256,curve25519-sha256@libssh.org";

/**
 * Names in the kex list that aren't key exchange methods but protocol signals: ext-info (RFC 8308)
 * and OpenSSH's strict-KEX marker (the Terrapin fix).
 */
export function isKexMarker(name: string): boolean {
  return /^ext-info-[cs]$/.test(name) || /^kex-strict-[cs]-v\d+@openssh\.com$/.test(name);
}

export function isStrictKexMarker(name: string): boolean {
  return /^kex-strict-s-v\d+@openssh\.com$/.test(name);
}

/** Any post-quantum or hybrid key exchange name (ML-KEM, NTRU Prime, Kyber drafts, FrodoKEM, ...). */
export function isPqKex(name: string): boolean {
  return /mlkem|ml-kem|kyber|sntrup|ntru|frodo|mceliece|bike|hqc/i.test(name);
}

export function classifyKex(names: string[]): { mlkem768x25519: boolean; sntrup761x25519: boolean; otherPqKex: string[] } {
  const mlkem768x25519 = names.includes(MLKEM768X25519);
  const sntrup761x25519 = names.some((n) => SNTRUP761X25519.includes(n));
  const otherPqKex = names.filter((n) => isPqKex(n) && n !== MLKEM768X25519 && !SNTRUP761X25519.includes(n));
  return { mlkem768x25519, sntrup761x25519, otherPqKex };
}

/** Post-quantum signature host key types (none are in mainstream SSH servers yet). */
export function isPqHostKey(name: string): boolean {
  return /mldsa|ml-dsa|dilithium|falcon|sphincs|slh-?dsa/i.test(name);
}

type Rule = [RegExp, SshWeakAlgorithm["severity"], string];

const KEX_RULES: Rule[] = [
  [/^diffie-hellman-group1-sha1$/, "high", "1024-bit Diffie-Hellman with SHA-1: within reach of well-funded attackers today (Logjam)."],
  [/^diffie-hellman-group-exchange-sha1$/, "medium", "Diffie-Hellman group exchange with SHA-1 hashing. Deprecated by RFC 9142."],
  [/^diffie-hellman-group14-sha1$/, "medium", "2048-bit Diffie-Hellman with SHA-1 hashing. Deprecated by RFC 9142; use the -sha256 variant or curve25519."],
  [/^(gss-.*-sha1-|rsa1024-sha1$)/, "medium", "Key exchange built on SHA-1 or 1024-bit RSA."],
];
const HOSTKEY_RULES: Rule[] = [
  [/^ssh-dss(-cert-v01@openssh\.com)?$/, "high", "DSA host keys are 1024-bit with SHA-1 and were removed from OpenSSH 10.0."],
  [/^ssh-rsa(-cert-v01@openssh\.com)?$/, "medium", "RSA signatures with SHA-1 (\"ssh-rsa\"). OpenSSH disabled it by default in 8.8; rsa-sha2-256/512 use the same key safely."],
];
const CIPHER_RULES: Rule[] = [
  [/^none$/, "high", "No encryption at all."],
  [/^arcfour/, "high", "RC4 is broken."],
  [/^(3des|des|blowfish|cast128|idea)-/, "high", "64-bit block cipher (Sweet32) or broken cipher."],
  [/-cbc(@.*)?$/, "medium", "CBC mode ciphers in SSH have known plaintext-recovery attacks; use AES-GCM, ChaCha20-Poly1305 or AES-CTR."],
];
const MAC_RULES: Rule[] = [
  [/^none$/, "high", "No integrity protection at all."],
  [/^hmac-md5/, "high", "HMAC-MD5."],
  [/-96(-etm)?(@.*)?$/, "medium", "Truncated 96-bit MAC."],
  [/^(hmac-ripemd160|umac-64)/, "low", "Legacy MAC with a short tag or little analysis; use hmac-sha2-*-etm or umac-128-etm."],
  [/^hmac-sha1/, "low", "HMAC-SHA1 is not broken as a MAC, but it is legacy; prefer hmac-sha2-256/512-etm."],
];

function match(name: string, kind: SshWeakAlgorithm["kind"], rules: Rule[]): SshWeakAlgorithm | undefined {
  for (const [re, severity, reason] of rules) if (re.test(name)) return { algorithm: name, kind, severity, reason };
  return undefined;
}

export function findWeak(lists: { kex: string[]; hostKey: string[]; ciphers: string[]; macs: string[] }): SshWeakAlgorithm[] {
  const out: SshWeakAlgorithm[] = [];
  const add = (names: string[], kind: SshWeakAlgorithm["kind"], rules: Rule[]) => {
    for (const n of names) {
      const w = match(n, kind, rules);
      if (w) out.push(w);
    }
  };
  add(lists.kex, "kex", KEX_RULES);
  add(lists.hostKey, "hostkey", HOSTKEY_RULES);
  add(lists.ciphers, "cipher", CIPHER_RULES);
  add(lists.macs, "mac", MAC_RULES);
  return out;
}

/**
 * Terrapin (CVE-2023-48795) needs ChaCha20-Poly1305, or a CBC cipher with an encrypt-then-MAC MAC,
 * and is fixed when both sides support strict KEX.
 */
export function terrapinExposed(ciphers: string[], macs: string[], strictKex: boolean): boolean {
  if (strictKex) return false;
  const chacha = ciphers.some((c) => /^chacha20-poly1305/.test(c));
  const cbcEtm = ciphers.some((c) => /-cbc(@.*)?$/.test(c)) && macs.some((m) => /-etm@openssh\.com$/.test(m));
  return chacha || cbcEtm;
}

/** OpenSSH major.minor from a banner's software string, e.g. "OpenSSH_9.6p1 Ubuntu" -> [9, 6]. */
export function openSshVersion(software: string | undefined): [number, number] | undefined {
  const m = /^OpenSSH_(\d{1,3})\.(\d{1,3})/.exec(software ?? "");
  return m ? [Number(m[1]), Number(m[2])] : undefined;
}
