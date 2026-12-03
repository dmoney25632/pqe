// OWNER: scanner agent. Contract: see ../types.ts
import type { ScanOptions, ScanResult } from "../types";
export async function scan(_opts: ScanOptions): Promise<ScanResult> {
  throw new Error("not implemented");
}
