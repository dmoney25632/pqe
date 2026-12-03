// OWNER: tls agent. Contract: see ../types.ts
import type { DomainCheckOptions, DomainCheckResult } from "../types";
export async function checkDomain(_host: string, _opts?: DomainCheckOptions): Promise<DomainCheckResult> {
  throw new Error("not implemented");
}
