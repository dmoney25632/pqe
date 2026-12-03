import { ml_kem768 } from "@noble/post-quantum/ml-kem.js";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";

export function newRecipient() {
  return ml_kem768.keygen();
}

export function wrapKey(publicKey: Uint8Array) {
  return ml_kem768.encapsulate(publicKey);
}

export function signManifest(secretKey: Uint8Array, manifest: Uint8Array) {
  return ml_dsa65.sign(manifest, secretKey);
}
