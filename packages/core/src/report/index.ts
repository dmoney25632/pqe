// OWNER: scanner agent.
import type { ScanResult } from "../types";
/** CycloneDX 1.6 CBOM (cryptographic bill of materials) as a plain JSON object. */
export function toCBOM(_r: ScanResult): Record<string, unknown> { throw new Error("not implemented"); }
/** SARIF 2.1.0 for GitHub code scanning. */
export function toSARIF(_r: ScanResult): Record<string, unknown> { throw new Error("not implemented"); }
/** Human-readable Markdown report. */
export function toMarkdown(_r: ScanResult): string { throw new Error("not implemented"); }
