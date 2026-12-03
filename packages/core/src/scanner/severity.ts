/**
 * Severity policy. Every finding's severity is computed here and nowhere else.
 *
 * 1. Base severity from quantum risk and primitive:
 *
 *    | quantumRisk          | primitive                                         | severity |
 *    |----------------------|---------------------------------------------------|----------|
 *    | broken               | key-exchange, public-key-encryption               | critical |  harvest-now-decrypt-later: traffic/data recorded today is readable later
 *    | broken               | key generation whose use is unknown (`keygen`)    | high     |  could be encryption or signing; we do not over-claim
 *    | broken               | signature, certificate in code, key-material (private key) | high |  forgery needs a quantum computer at signing/verify time
 *    | broken               | certificate / public key files                    | medium   |  inventory of what to rotate; CA ecosystem dependent
 *    | classically-broken   | protocol (TLS < 1.2), RSA < 2048 used for encryption/exchange | critical | broken today
 *    | classically-broken   | everything else (MD5/SHA-1 for security, DES, 3DES, RC4, ECB, RSA < 2048, insecure random) | high |
 *    | weakened             | any (AES-128, HMAC-SHA-1, SHA-224)               | low      |  Grover halves the security level
 *    | safe / pq-safe       | any                                               | info     |  inventory, and credit for doing it right
 *
 * 2. Dependency manifests are inventory: capped at `low` (real usage is reported at the call site).
 * 3. Adjustments, each lowering one step (never below info):
 *    - Hash used in a clearly non-security context (etag, cache key, checksum, usedforsecurity=False):
 *      set to `low` and confidence `low`.
 *    - Import / reference without a call site (confidence `low`): one step lower.
 *    - File is test / fixture / example / vendored code: one step lower.
 */
import type { Primitive, QuantumRisk, Severity } from "../types";

export const SEVERITY_ORDER: Severity[] = ["info", "low", "medium", "high", "critical"];

export function severityRank(s: Severity): number {
  return SEVERITY_ORDER.indexOf(s);
}

export function lower(s: Severity, steps = 1): Severity {
  return SEVERITY_ORDER[Math.max(0, severityRank(s) - steps)]!;
}

export function atMost(s: Severity, cap: Severity): Severity {
  return severityRank(s) > severityRank(cap) ? cap : s;
}

export interface SeverityInput {
  risk: QuantumRisk;
  primitive: Primitive;
  /** Key generation where the key's purpose is not visible. */
  keygen?: boolean;
  /** The finding is a public certificate/public key file rather than code or a private key. */
  publicMaterial?: boolean;
  /** Found in a dependency manifest. */
  dependency?: boolean;
  /** RSA < 2048 used directly for encryption/key exchange. */
}

export function baseSeverity(i: SeverityInput): Severity {
  let s: Severity;
  switch (i.risk) {
    case "broken":
      if (i.publicMaterial) s = "medium";
      else if ((i.primitive === "key-exchange" || i.primitive === "public-key-encryption") && !i.keygen) s = "critical";
      else s = "high";
      break;
    case "classically-broken":
      s = i.primitive === "protocol" || ((i.primitive === "key-exchange" || i.primitive === "public-key-encryption") && !i.keygen)
        ? "critical"
        : "high";
      break;
    case "weakened":
      s = "low";
      break;
    default:
      s = "info";
  }
  if (i.dependency) s = atMost(s, "low");
  return s;
}

export interface AdjustInput {
  nonSecurityHash?: boolean;
  lowConfidence?: boolean;
  inTestOrVendor?: boolean;
}

export function adjustSeverity(base: Severity, a: AdjustInput): Severity {
  let s = base;
  if (a.nonSecurityHash) s = atMost(s, "low");
  if (a.lowConfidence) s = lower(s);
  if (a.inTestOrVendor) s = lower(s);
  return s;
}
