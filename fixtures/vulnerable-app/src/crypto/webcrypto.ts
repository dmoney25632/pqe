// Browser-side key handling for end-to-end encrypted notes.
const subtle = globalThis.crypto.subtle;

export async function createNoteKeyPair(): Promise<CryptoKeyPair> {
  return subtle.generateKey(
    {
      name: "RSA-OAEP", // pqe-expect: rsa@critical
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["encrypt", "decrypt"],
  );
}

export async function createDeviceKeys(): Promise<CryptoKeyPair> {
  return subtle.generateKey({ name: "ECDH", namedCurve: "P-384" }, false, ["deriveKey"]); // pqe-expect: ecdh@critical
}

export async function createSigningKey(): Promise<CryptoKeyPair> {
  return subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]); // pqe-expect: ecdsa@high
}

export async function createContentKey(): Promise<CryptoKey> {
  return subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]); // pqe-expect: aes-256@info
}
