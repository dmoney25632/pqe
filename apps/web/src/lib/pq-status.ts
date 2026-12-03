import type { DomainCheckResult } from "@pqe/core";

export type PqStatus = "yes" | "partial" | "no";

/** "yes" when the server actually picks a hybrid PQ group for a browser-like offer. */
export function pqStatus(r: DomainCheckResult): PqStatus {
  const negotiated = r.pq.negotiatedGroup ?? "";
  if (/mlkem|kyber|ml-kem/i.test(negotiated)) return "yes";
  if (r.pq.x25519mlkem768 || r.pq.otherGroups.length > 0) return "partial";
  return "no";
}
