/**
 * The `pqe` library: `import { scan, scanFiles, checkDomain } from "pqe-cli"`.
 *
 * This is the public, supported API of the npm package. It re-exports a deliberate subset of the
 * private @pqe/core workspace package (bundled into dist at build time). Importing it has no side
 * effects: it never runs the CLI, reads argv or writes to stdout.
 */

// Shared types: findings, scan options/results, TLS and SSH results, knowledge base.
export type {
  Severity,
  QuantumRisk,
  Primitive,
  Confidence,
  Language,
  Algorithm,
  MigrationGuide,
  Finding,
  Suppression,
  ScanOptions,
  ScanSummary,
  ScanResult,
  DomainCheckResult,
  DomainCheckOptions,
  SshWeakAlgorithm,
  SshCheckResult,
  SshCheckOptions,
  LearnArticle,
} from "@pqe/core";

// Scanning code: on disk (scan) or in memory (scanFiles).
export { scan, scanFiles } from "@pqe/core";

// Suppressions: .pqeignore and baseline files (.pqe-baseline.json).
export {
  BASELINE_FILE,
  IGNORE_FILE,
  BaselineError,
  createBaseline,
  parseBaseline,
  type Baseline,
  type BaselineEntry,
} from "@pqe/core";

// Reports: CycloneDX 1.6 CBOM, SARIF 2.1.0, Markdown.
export { toCBOM, toSARIF, toMarkdown, allFindings, suppressedLine } from "@pqe/core";

// Network checks: post-quantum TLS (public hosts only) and SSH key exchange.
export { checkDomain, HostInputError } from "@pqe/core/tls";
export { checkSsh, parseSshTarget, SSHD_KEX_LINE, RECOMMENDED_KEX } from "@pqe/core/ssh";

// Knowledge base: algorithms and migration guides.
export {
  ALGORITHMS,
  getAlgorithm,
  MIGRATION_GUIDES,
  getMigrationGuide,
  findMigrationGuides,
} from "@pqe/core";

// MCP: register pqe's tools, resources and prompt on your own McpServer.
export { registerPqeTools, type PqeToolOptions } from "@pqe/core/mcp";

export { VERSION } from "@pqe/core";
