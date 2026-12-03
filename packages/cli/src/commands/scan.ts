import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { scan, toCBOM, toMarkdown, toSARIF, VERSION, type ScanResult, type Severity } from "@pqe/core";
import { atLeast, SEVERITIES } from "@pqe/core/mcp";
import { parseArgs, UsageError } from "../args";
import { renderScan } from "../render";
import { colorEnabled, colors, safe, safeMultiline } from "../ui";

export const SCAN_HELP = `Usage: pqe scan [path] [options]

Scan a directory or file for quantum-vulnerable and weak cryptography.

Output (default: a readable report in the terminal)
  --json                 ScanResult JSON
  --sarif                SARIF 2.1.0 (GitHub code scanning)
  --cbom                 CycloneDX 1.6 CBOM (crypto bill of materials)
  --md                   Markdown report
  -o, --output <file>    Write the report to a file (format from the flag, or the
                         extension: .sarif, .cdx.json/.cbom.json, .md, .json)
  --all                  Show every finding in the terminal report

Filters
  --min-severity <sev>   Drop findings below critical|high|medium|low|info
  --no-tests             Skip tests, fixtures, examples and vendored code
  --exclude <glob>       Extra gitignore-style pattern to skip (repeatable, comma-separated)

CI
  --fail-on <sev>        Exit 1 if any finding is at least this severity (critical|high|medium|low|info)

Examples
  pqe scan
  pqe scan src --min-severity high
  pqe scan --sarif -o pqe.sarif --fail-on high
  pqe scan --cbom -o cbom.json --no-tests`;

const SPEC = {
  json: { type: "boolean" },
  sarif: { type: "boolean" },
  cbom: { type: "boolean" },
  md: { type: "boolean" },
  output: { type: "string", short: "o" },
  all: { type: "boolean" },
  "min-severity": { type: "string" },
  tests: { type: "boolean" },
  exclude: { type: "list" },
  "fail-on": { type: "string" },
  color: { type: "boolean" },
  quiet: { type: "boolean", short: "q" },
  help: { type: "boolean", short: "h" },
} as const;

export type ScanFormat = "pretty" | "json" | "sarif" | "cbom" | "md";

export function formatFromPath(p: string): ScanFormat | undefined {
  const f = p.toLowerCase();
  if (f.endsWith(".sarif") || f.endsWith(".sarif.json")) return "sarif";
  if (f.endsWith(".cdx.json") || f.endsWith(".cbom.json") || /(^|[\\/])cbom[^\\/]*\.json$/.test(f) || f.endsWith(".cdx")) return "cbom";
  if (f.endsWith(".md") || f.endsWith(".markdown")) return "md";
  if (f.endsWith(".json")) return "json";
  return undefined;
}

function parseSeverity(v: unknown, flag: string): Severity | undefined {
  if (v === undefined) return undefined;
  const s = String(v).toLowerCase();
  if (s === "none" && flag === "--fail-on") return undefined;
  if (!(SEVERITIES as string[]).includes(s)) throw new UsageError(`${flag} must be one of ${SEVERITIES.join(", ")}`);
  return s as Severity;
}

export function serialize(r: ScanResult, format: Exclude<ScanFormat, "pretty">): string {
  switch (format) {
    case "json":
      return JSON.stringify(r, null, 2) + "\n";
    case "sarif":
      return JSON.stringify(toSARIF(r), null, 2) + "\n";
    case "cbom":
      return JSON.stringify(toCBOM(r), null, 2) + "\n";
    case "md":
      return toMarkdown(r);
  }
}

/** Count findings that should fail CI. */
export function failingCount(r: ScanResult, failOn: Severity | undefined): number {
  if (!failOn) return 0;
  return r.findings.filter((f) => atLeast(f.severity, failOn)).length;
}

export async function runScan(argv: string[]): Promise<number> {
  const { flags, positionals } = parseArgs(argv, SPEC as never);
  if (flags.help) {
    console.log(SCAN_HELP);
    return 0;
  }
  if (positionals.length > 1) throw new UsageError("pqe scan takes one path. Use --exclude to skip parts of it.");
  const root = resolve(positionals[0] ?? ".");
  try {
    statSync(root);
  } catch {
    throw new UsageError(`No such file or directory: ${root}`);
  }
  const chosen = (["json", "sarif", "cbom", "md"] as const).filter((f) => flags[f]);
  if (chosen.length > 1) throw new UsageError(`Pick one output format (got ${chosen.map((f) => "--" + f).join(", ")}).`);
  const out = flags.output as string | undefined;
  const format: ScanFormat = chosen[0] ?? (out ? (formatFromPath(out) ?? "json") : "pretty");
  const minSeverity = parseSeverity(flags["min-severity"], "--min-severity");
  const failOn = parseSeverity(flags["fail-on"], "--fail-on");

  const stderrTTY = Boolean(process.stderr.isTTY) && !flags.quiet;
  if (stderrTTY) process.stderr.write(`Scanning ${safe(root)} …`);
  let result: ScanResult;
  try {
    result = await scan({
      root,
      exclude: flags.exclude as string[] | undefined,
      minSeverity,
      includeTests: flags.tests === false ? false : undefined,
    });
  } finally {
    if (stderrTTY) process.stderr.write("\r\x1b[2K");
  }

  const c = colors(colorEnabled(process.stdout));
  if (format === "pretty") {
    if (out) throw new UsageError("Pretty output can't be written to a file; add --json, --sarif, --cbom or --md.");
    if (!flags.quiet) process.stdout.write(renderScan(result, c, { all: Boolean(flags.all), version: VERSION }) + "\n");
  } else if (out) {
    const target = resolve(out);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, serialize(result, format));
    if (!flags.quiet) {
      // Show the human report too (useful in CI logs), then where the file went.
      process.stdout.write(renderScan(result, c, { all: false, version: VERSION, perGroup: 5 }) + "\n");
      process.stderr.write(`Wrote ${format.toUpperCase()} report to ${safe(out)}\n`);
    }
  } else {
    // JSON escapes control characters; Markdown quotes file names and snippets verbatim, so strip
    // terminal escape sequences when a person is looking at it.
    const body = serialize(result, format);
    process.stdout.write(format === "md" && process.stdout.isTTY ? safeMultiline(body) : body);
  }

  const failing = failingCount(result, failOn);
  if (failing > 0) {
    process.stderr.write(`pqe: ${failing} finding${failing === 1 ? "" : "s"} at or above "${failOn}" (--fail-on ${failOn}).\n`);
    return 1;
  }
  return 0;
}
