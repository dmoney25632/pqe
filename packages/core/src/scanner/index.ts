// OWNER: scanner agent. Contract: see ../types.ts
import type { ScanOptions, ScanResult } from "../types";

/** Scan a directory (or single file) on disk. */
export async function scan(_opts: ScanOptions): Promise<ScanResult> {
  throw new Error("not implemented");
}

/**
 * Scan in-memory files, no filesystem access. Used by the website's
 * "paste your code" box and the remote MCP server. Same rules as scan().
 * `root` in the result is "(memory)".
 */
export function scanFiles(
  _files: { path: string; content: string }[],
  _opts?: Omit<ScanOptions, "root">,
): ScanResult {
  throw new Error("not implemented");
}
