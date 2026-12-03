/**
 * Scanner-local view of the algorithms it can report. The full, prose-rich
 * knowledge base lives in src/knowledge (ALGORITHMS); this table only holds
 * what the scanner needs to label a finding, so the scanner works on its own
 * and the ids line up with the knowledge base.
 */
import type { Primitive, QuantumRisk } from "../types";

export interface AlgoInfo {
  id: string;
  /** Display name, e.g. "RSA", "AES-128". */
  name: string;
  primitive: Primitive;
  risk: QuantumRisk;
  /** Algorithm ids to move to, best first. */
  replaceWith: string[];
  /** One-sentence remediation. */
  fix: string;
  /** Groups related ids for de-duplication (an `rsa` import is covered by an `rsa-1024` call). */
  family: string;
  /** How to say "this ... key" in messages when "<name> key" would read badly (e.g. "certificate's RSA key"). */
  keyNoun?: string;
}

const PQ_KEX_FIX = "Move key exchange to hybrid X25519MLKEM768 (TLS) or ML-KEM-768 (FIPS 203).";
const PQ_SIG_FIX = "Plan a move to ML-DSA-65 (FIPS 204) or SLH-DSA (FIPS 205) signatures; keep crypto-agility so keys can be swapped.";
const PQ_PKE_FIX = "Replace RSA/EC encryption with ML-KEM-768 (FIPS 203), ideally as a hybrid with X25519, to wrap symmetric keys.";
const SYM_FIX = "Use AES-256-GCM or ChaCha20-Poly1305.";
const HASH_FIX = "Use SHA-256 or stronger (SHA-384, SHA-512, SHA-3).";
const NOOP = "No change needed.";

const list: AlgoInfo[] = [
  // Public key: broken by Shor
  { id: "rsa", name: "RSA", primitive: "public-key-encryption", risk: "broken", replaceWith: ["ml-kem-768", "ml-dsa-65"], fix: "Replace RSA with ML-KEM-768 for encryption/key transport and ML-DSA-65 for signatures.", family: "rsa" },
  { id: "rsa-1024", name: "RSA (< 2048-bit)", primitive: "public-key-encryption", risk: "classically-broken", replaceWith: ["ml-kem-768", "ml-dsa-65"], fix: "RSA keys under 2048 bits are breakable today: replace now (ML-KEM-768 / ML-DSA-65, or at minimum RSA-3072 as a stopgap).", family: "rsa" },
  { id: "ecdsa", name: "ECDSA", primitive: "signature", risk: "broken", replaceWith: ["ml-dsa-65", "slh-dsa"], fix: PQ_SIG_FIX, family: "ec" },
  { id: "ecdh", name: "ECDH", primitive: "key-exchange", risk: "broken", replaceWith: ["x25519mlkem768", "ml-kem-768"], fix: PQ_KEX_FIX, family: "ec" },
  { id: "ed25519", name: "Ed25519", primitive: "signature", risk: "broken", replaceWith: ["ml-dsa-65", "slh-dsa"], fix: PQ_SIG_FIX, family: "25519" },
  { id: "ed448", name: "Ed448", primitive: "signature", risk: "broken", replaceWith: ["ml-dsa-87", "slh-dsa"], fix: PQ_SIG_FIX, family: "448" },
  { id: "x25519", name: "X25519", primitive: "key-exchange", risk: "broken", replaceWith: ["x25519mlkem768", "ml-kem-768"], fix: PQ_KEX_FIX, family: "25519" },
  { id: "x448", name: "X448", primitive: "key-exchange", risk: "broken", replaceWith: ["x25519mlkem768", "ml-kem-1024"], fix: PQ_KEX_FIX, family: "448" },
  { id: "dh", name: "Diffie-Hellman", primitive: "key-exchange", risk: "broken", replaceWith: ["x25519mlkem768", "ml-kem-768"], fix: PQ_KEX_FIX, family: "dh" },
  { id: "dsa", name: "DSA", primitive: "signature", risk: "broken", replaceWith: ["ml-dsa-65"], fix: "DSA is deprecated (FIPS 186-5) and quantum-vulnerable: move to ML-DSA-65.", family: "dsa" },
  { id: "elgamal", name: "ElGamal", primitive: "public-key-encryption", risk: "broken", replaceWith: ["ml-kem-768"], fix: PQ_PKE_FIX, family: "elgamal" },
  { id: "ecies", name: "ECIES", primitive: "public-key-encryption", risk: "broken", replaceWith: ["ml-kem-768"], fix: PQ_PKE_FIX, family: "ec" },
  // Symmetric
  { id: "aes-128", name: "AES-128", primitive: "symmetric-encryption", risk: "weakened", replaceWith: ["aes-256"], fix: "Use 256-bit AES keys (AES-256-GCM) for data that must stay secret for decades.", family: "aes" },
  { id: "aes-192", name: "AES-192", primitive: "symmetric-encryption", risk: "safe", replaceWith: [], fix: "AES-192 is fine; AES-256 is the usual long-term choice.", family: "aes" },
  { id: "aes-256", name: "AES-256", primitive: "symmetric-encryption", risk: "safe", replaceWith: [], fix: NOOP, family: "aes" },
  { id: "aes-ecb", name: "AES in ECB mode", primitive: "symmetric-encryption", risk: "classically-broken", replaceWith: ["aes-256"], fix: "ECB leaks patterns in the plaintext: use an authenticated mode such as AES-256-GCM.", family: "aes" },
  { id: "des", name: "DES", primitive: "symmetric-encryption", risk: "classically-broken", replaceWith: ["aes-256"], fix: SYM_FIX, family: "des" },
  { id: "3des", name: "Triple DES", primitive: "symmetric-encryption", risk: "classically-broken", replaceWith: ["aes-256"], fix: SYM_FIX, family: "des" },
  { id: "rc4", name: "RC4", primitive: "symmetric-encryption", risk: "classically-broken", replaceWith: ["aes-256", "chacha20-poly1305"], fix: SYM_FIX, family: "rc4" },
  { id: "blowfish", name: "Blowfish", primitive: "symmetric-encryption", risk: "classically-broken", replaceWith: ["aes-256"], fix: SYM_FIX, family: "blowfish" },
  { id: "chacha20-poly1305", name: "ChaCha20-Poly1305", primitive: "symmetric-encryption", risk: "safe", replaceWith: [], fix: NOOP, family: "chacha" },
  // Hashes / MACs / KDFs
  { id: "md5", name: "MD5", primitive: "hash", risk: "classically-broken", replaceWith: ["sha-256"], fix: HASH_FIX, family: "md5" },
  { id: "sha1", name: "SHA-1", primitive: "hash", risk: "classically-broken", replaceWith: ["sha-256"], fix: HASH_FIX, family: "sha1" },
  { id: "sha-224", name: "SHA-224", primitive: "hash", risk: "weakened", replaceWith: ["sha-256", "sha-384"], fix: "Prefer SHA-256 or SHA-384 for long-term use.", family: "sha2" },
  { id: "sha-256", name: "SHA-256", primitive: "hash", risk: "safe", replaceWith: [], fix: NOOP, family: "sha2" },
  { id: "sha-384", name: "SHA-384", primitive: "hash", risk: "safe", replaceWith: [], fix: NOOP, family: "sha2" },
  { id: "sha-512", name: "SHA-512", primitive: "hash", risk: "safe", replaceWith: [], fix: NOOP, family: "sha2" },
  { id: "sha3", name: "SHA-3", primitive: "hash", risk: "safe", replaceWith: [], fix: NOOP, family: "sha3" },
  { id: "hmac-sha256", name: "HMAC-SHA-256", primitive: "mac", risk: "safe", replaceWith: [], fix: NOOP, family: "hmac" },
  { id: "hmac-sha512", name: "HMAC-SHA-512", primitive: "mac", risk: "safe", replaceWith: [], fix: NOOP, family: "hmac" },
  { id: "hmac-sha1", name: "HMAC-SHA-1", primitive: "mac", risk: "weakened", replaceWith: ["hmac-sha256"], fix: "HMAC-SHA-1 is not broken, but move to HMAC-SHA-256 when you next touch this code.", family: "hmac" },
  { id: "hmac-md5", name: "HMAC-MD5", primitive: "mac", risk: "weakened", replaceWith: ["hmac-sha256"], fix: "Move to HMAC-SHA-256.", family: "hmac" },
  { id: "pbkdf2", name: "PBKDF2", primitive: "kdf", risk: "safe", replaceWith: [], fix: "Fine with a strong hash and a high iteration count; Argon2id is preferred for passwords.", family: "kdf" },
  { id: "bcrypt", name: "bcrypt", primitive: "kdf", risk: "safe", replaceWith: [], fix: NOOP, family: "kdf" },
  { id: "scrypt", name: "scrypt", primitive: "kdf", risk: "safe", replaceWith: [], fix: NOOP, family: "kdf" },
  { id: "argon2", name: "Argon2", primitive: "kdf", risk: "safe", replaceWith: [], fix: NOOP, family: "kdf" },
  { id: "hkdf", name: "HKDF", primitive: "kdf", risk: "safe", replaceWith: [], fix: NOOP, family: "kdf" },
  { id: "insecure-random", name: "Non-cryptographic random", primitive: "random", risk: "classically-broken", replaceWith: [], fix: "Use a CSPRNG: crypto.randomBytes / crypto.getRandomValues (JS), secrets (Python), crypto/rand (Go), SecureRandom (Java).", family: "random" },
  // Post-quantum
  { id: "ml-kem-512", name: "ML-KEM-512", primitive: "key-exchange", risk: "pq-safe", replaceWith: [], fix: NOOP, family: "pq" },
  { id: "ml-kem-768", name: "ML-KEM-768", primitive: "key-exchange", risk: "pq-safe", replaceWith: [], fix: NOOP, family: "pq" },
  { id: "ml-kem-1024", name: "ML-KEM-1024", primitive: "key-exchange", risk: "pq-safe", replaceWith: [], fix: NOOP, family: "pq" },
  { id: "ml-dsa-44", name: "ML-DSA-44", primitive: "signature", risk: "pq-safe", replaceWith: [], fix: NOOP, family: "pq" },
  { id: "ml-dsa-65", name: "ML-DSA-65", primitive: "signature", risk: "pq-safe", replaceWith: [], fix: NOOP, family: "pq" },
  { id: "ml-dsa-87", name: "ML-DSA-87", primitive: "signature", risk: "pq-safe", replaceWith: [], fix: NOOP, family: "pq" },
  { id: "slh-dsa", name: "SLH-DSA", primitive: "signature", risk: "pq-safe", replaceWith: [], fix: NOOP, family: "pq" },
  { id: "fn-dsa", name: "FN-DSA (Falcon)", primitive: "signature", risk: "pq-safe", replaceWith: [], fix: NOOP, family: "pq" },
  { id: "x25519mlkem768", name: "X25519MLKEM768", primitive: "key-exchange", risk: "pq-safe", replaceWith: [], fix: NOOP, family: "pq" },
  { id: "xwing", name: "X-Wing (X25519 + ML-KEM-768)", primitive: "key-exchange", risk: "pq-safe", replaceWith: [], fix: NOOP, family: "pq" },
  { id: "ssh-mlkem768x25519", name: "mlkem768x25519-sha256 (SSH key exchange)", primitive: "key-exchange", risk: "pq-safe", replaceWith: [], fix: NOOP, family: "pq" },
  { id: "sntrup761x25519", name: "sntrup761x25519 (OpenSSH hybrid)", primitive: "key-exchange", risk: "pq-safe", replaceWith: [], fix: NOOP, family: "pq" },
  { id: "pq-library", name: "Post-quantum crypto library", primitive: "key-exchange", risk: "pq-safe", replaceWith: [], fix: NOOP, family: "pq" },
  // Protocols, tokens, certificates, keys
  { id: "tls-legacy", name: "Legacy TLS/SSL (< TLS 1.2)", primitive: "protocol", risk: "classically-broken", replaceWith: ["x25519mlkem768"], fix: "Require TLS 1.2 at minimum (TLS 1.3 preferred) and enable X25519MLKEM768.", family: "tls" },
  { id: "jwt-rs256", name: "JWT RSA signature (RS*/PS*)", primitive: "signature", risk: "broken", replaceWith: ["ml-dsa-65"], fix: "Keep JWT signing behind a key-rotation boundary and plan for ML-DSA JWS (draft) once your JWT library supports it; HS256 with a strong secret is quantum-safe for first-party tokens.", family: "rsa", keyNoun: "RSA signing key" },
  { id: "jwt-es256", name: "JWT ECDSA signature (ES*)", primitive: "signature", risk: "broken", replaceWith: ["ml-dsa-65"], fix: "Plan for ML-DSA JWS once supported; HS256 with a strong secret is quantum-safe for first-party tokens.", family: "ec", keyNoun: "ECDSA signing key" },
  { id: "jwt-hs256", name: "JWT HMAC (HS*)", primitive: "mac", risk: "safe", replaceWith: [], fix: "Quantum-safe with a 256-bit random secret.", family: "hmac" },
  { id: "x509-rsa-cert", name: "X.509 certificate (RSA key)", primitive: "certificate", risk: "broken", replaceWith: ["ml-dsa-65"], fix: "Track certificate renewal dates; move to ML-DSA or hybrid certificates as your CA supports them.", family: "rsa", keyNoun: "certificate's RSA key" },
  { id: "x509-ec-cert", name: "X.509 certificate (EC key)", primitive: "certificate", risk: "broken", replaceWith: ["ml-dsa-65"], fix: "Track certificate renewal dates; move to ML-DSA or hybrid certificates as your CA supports them.", family: "ec", keyNoun: "certificate's EC key" },
  { id: "x509-ed25519-cert", name: "X.509 certificate (Ed25519 key)", primitive: "certificate", risk: "broken", replaceWith: ["ml-dsa-65"], fix: "Track certificate renewal dates; move to ML-DSA certificates as your CA supports them.", family: "25519", keyNoun: "certificate's Ed25519 key" },
  { id: "x509-pq-cert", name: "X.509 certificate (post-quantum key)", primitive: "certificate", risk: "pq-safe", replaceWith: [], fix: NOOP, family: "pq" },
  { id: "ssh-rsa", name: "SSH RSA key", primitive: "signature", risk: "broken", replaceWith: ["ssh-ed25519"], fix: "Prefer Ed25519 host/user keys now (ssh-rsa with SHA-1 is deprecated) and track OpenSSH's PQ signature support; enable mlkem768x25519-sha256 key exchange.", family: "rsa", keyNoun: "SSH RSA key" },
  { id: "ssh-ecdsa", name: "SSH ECDSA key", primitive: "signature", risk: "broken", replaceWith: ["ssh-ed25519"], fix: "Enable mlkem768x25519-sha256 key exchange (protects session data now) and track OpenSSH's PQ signature support.", family: "ec", keyNoun: "SSH ECDSA key" },
  { id: "ssh-ed25519", name: "SSH Ed25519 key", primitive: "signature", risk: "broken", replaceWith: [], fix: "Ed25519 is the best classical SSH key today; enable mlkem768x25519-sha256 key exchange and track OpenSSH's PQ signature support.", family: "25519", keyNoun: "SSH Ed25519 key" },
  { id: "pgp-rsa", name: "OpenPGP key", primitive: "public-key-encryption", risk: "broken", replaceWith: ["ml-kem-768"], fix: "Track OpenPGP PQC (RFC 9580 + draft-ietf-openpgp-pqc) support in your tooling and plan key rotation.", family: "rsa", keyNoun: "OpenPGP key" },
  // Inventory
  { id: "crypto-library", name: "Cryptography library (inventory)", primitive: "protocol", risk: "safe", replaceWith: [], fix: "Inventory only: review the call sites this library is used from.", family: "lib" },
];

export const ALGOS: Record<string, AlgoInfo> = Object.fromEntries(list.map((a) => [a.id, a]));

export function algo(id: string): AlgoInfo {
  const a = ALGOS[id];
  if (!a) throw new Error(`pqe scanner: unknown algorithm id "${id}"`);
  return a;
}

/** Algorithm ids the scanner can emit that are not in the shared list given to the knowledge base. */
export const EXTRA_ALGORITHM_IDS = [
  "hmac-sha512",
  "hmac-md5",
  "fn-dsa",
  "xwing",
  "sntrup761x25519",
  "pq-library",
  "crypto-library",
  "x509-ed25519-cert",
  "x509-pq-cert",
];
