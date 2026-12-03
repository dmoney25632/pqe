/**
 * TLS named groups (key exchange algorithms) we know about, and how to build a
 * well-formed client key share for each.
 *
 * Code points are from the IANA "TLS Supported Groups" registry.
 * Hybrid share layouts follow draft-ietf-tls-ecdhe-mlkem:
 *   - X25519MLKEM768   (0x11EC): ML-KEM-768 encapsulation key (1184) || X25519 public key (32)  = 1216 bytes
 *   - SecP256r1MLKEM768 (0x11EB): P-256 uncompressed point (65) || ML-KEM-768 encapsulation key (1184) = 1249 bytes
 *   - SecP384r1MLKEM1024 (0x11ED): P-384 uncompressed point (97) || ML-KEM-1024 encapsulation key (1568) = 1665 bytes
 * and the obsolete draft-tls-westerbaan-xyber768d00:
 *   - X25519Kyber768Draft00 (0x6399): X25519 public key (32) || Kyber768 public key (1184) = 1216 bytes
 */
import { createECDH, generateKeyPairSync } from "node:crypto";
import { ml_kem1024, ml_kem768 } from "@noble/post-quantum/ml-kem.js";

export const GROUP = {
  secp256r1: 0x0017,
  secp384r1: 0x0018,
  secp521r1: 0x0019,
  x25519: 0x001d,
  x448: 0x001e,
  ffdhe2048: 0x0100,
  ffdhe3072: 0x0101,
  SecP256r1MLKEM768: 0x11eb,
  X25519MLKEM768: 0x11ec,
  SecP384r1MLKEM1024: 0x11ed,
  X25519Kyber768Draft00: 0x6399,
} as const;

const NAMES: Record<number, string> = {
  0x0017: "secp256r1",
  0x0018: "secp384r1",
  0x0019: "secp521r1",
  0x001d: "X25519",
  0x001e: "X448",
  0x0100: "ffdhe2048",
  0x0101: "ffdhe3072",
  0x0102: "ffdhe4096",
  0x0200: "MLKEM512",
  0x0201: "MLKEM768",
  0x0202: "MLKEM1024",
  0x11eb: "SecP256r1MLKEM768",
  0x11ec: "X25519MLKEM768",
  0x11ed: "SecP384r1MLKEM1024",
  0x6399: "X25519Kyber768Draft00",
  0x639a: "SecP256r1Kyber768Draft00",
};

/** Groups that give post-quantum protection (pure ML-KEM or a hybrid). */
const PQ_GROUPS = new Set([0x0200, 0x0201, 0x0202, 0x11eb, 0x11ec, 0x11ed, 0x6399, 0x639a]);

export function groupName(id: number): string {
  return NAMES[id] ?? `unknown(0x${id.toString(16).padStart(4, "0")})`;
}

export function isPqGroup(id: number): boolean {
  return PQ_GROUPS.has(id);
}

/** Expected length of the *server's* key_share for a group, when we know it. Used as a sanity check. */
export function expectedServerShareLength(id: number): number | undefined {
  switch (id) {
    case 0x001d:
      return 32;
    case 0x0017:
      return 65;
    case 0x0018:
      return 97;
    case 0x11ec:
      return 1088 + 32; // ML-KEM-768 ciphertext || X25519
    case 0x11eb:
      return 65 + 1088;
    case 0x11ed:
      return 97 + 1568;
    case 0x6399:
      return 32 + 1088;
    default:
      return undefined;
  }
}

function x25519Public(): Uint8Array {
  // pqe-ignore: throwaway key share so the TLS probe can ask which classical groups a server accepts; never used to protect data
  const { publicKey } = generateKeyPairSync("x25519");
  const jwk = publicKey.export({ format: "jwk" });
  if (!jwk.x) throw new Error("x25519 export failed");
  return new Uint8Array(Buffer.from(jwk.x, "base64url"));
}

function ecPublic(curve: "prime256v1" | "secp384r1"): Uint8Array {
  // pqe-ignore: throwaway key share so the TLS probe can ask which classical groups a server accepts; never used to protect data
  const ecdh = createECDH(curve);
  return new Uint8Array(ecdh.generateKeys()); // uncompressed point 0x04 || X || Y
}

function concat(...parts: Uint8Array[]): Uint8Array {
  return new Uint8Array(Buffer.concat(parts));
}

/**
 * A fresh, valid client key share for `group`. We never finish the handshake, so the
 * private halves are discarded; but the public values are real so a strict server
 * that validates the share (e.g. the ML-KEM modulus check) will accept it.
 */
export function makeKeyShare(group: number): Uint8Array {
  switch (group) {
    case 0x001d:
      return x25519Public();
    case 0x0017:
      return ecPublic("prime256v1");
    case 0x0018:
      return ecPublic("secp384r1");
    case 0x11ec:
      return concat(ml_kem768.keygen().publicKey, x25519Public());
    case 0x11eb:
      return concat(ecPublic("prime256v1"), ml_kem768.keygen().publicKey);
    case 0x11ed:
      return concat(ecPublic("secp384r1"), ml_kem1024.keygen().publicKey);
    case 0x6399:
      // Kyber768 round-3 public keys have the same encoding as ML-KEM-768 encapsulation keys.
      return concat(x25519Public(), ml_kem768.keygen().publicKey);
    default:
      throw new Error(`no key share generator for group ${groupName(group)}`);
  }
}
