import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  BASELINE_FILE,
  BaselineError,
  createBaseline,
  parseBaseline,
  scan,
  toCBOM,
  toMarkdown,
  toSARIF,
  VERSION,
  type Baseline,
  type ScanResult,
  type Severity,
} from "@pqe/core";
import { atLeast, SEVERITIES } from "@pqe/core/mcp";
import { parseArgs, UsageError } from "../args";
import { renderScan } from "../render";
import { renderScanSummary } from "../summary";
import { colorEnabled, colors, safe, safeMultiline } from "../ui";

export const SCAN_HELP = `Usage: pqe scan [path] [options]

Scan a directory or file for quantum-vulnerable and weak cryptography.

Output (default: a short report: grade, what was found, top issues)
  -d, --details          Every finding, with file, line, why and how to fix
  --json                 ScanResult JSON
  --sarif                SARIF 2.1.0 (GitHub code scanning)
  --cbom                 CycloneDX 1.6 CBOM (crypto bill of materials)
  --md                   Markdown report
  -o, --output <file>    Write the report to a file (format from the flag, or the
                         extension: .sarif, .cdx.json/.cbom.json, .md, .json)
  --all                  Like --details, without the 15-per-severity limit

Filters
  --min-severity <sev>   Drop findings below critical|high|medium|low|info
  --no-tests             Skip tests, fixtures, examples and vendored code
  --exclude <glob>       Extra gitignore-style pattern to skip (repeatable, comma-separated)

CI
  --fail-on <sev>        Exit 1 if any finding is at least this severity (critical|high|medium|low|info).
                         Suppressed findings (pqe-ignore comments, baseline) never fail the build.
  --write-baseline[=file]
                         Accept every current finding: write their fingerprints to a baseline file
                         (default: .pqe-baseline.json in the scanned directory). Exits 0.
  --baseline[=file]      Hide findings listed in a baseline file. .pqe-baseline.json in the scanned
                         directory is used automatically when it exists.
  --no-baseline          Don't use any baseline file
  --show-suppressed      List suppressed findings too, marked as suppressed (still not counted)

Suppressing a finding in code
  Add a comment containing pqe-ignore on the line, or on its own line directly above:
    rsa.generate(2048) // pqe-ignore: legacy partner API, tracked in JIRA-12
    # pqe-ignore[rsa] only accepts RSA findings on the next line
  Skip whole paths with a .pqeignore file (gitignore syntax) in the scanned directory.

Examples
  pqe scan
  pqe scan --details
  pqe scan src --min-severity high
  pqe scan --sarif -o pqe.sarif --fail-on high
  pqe scan --write-baseline            # once; commit .pqe-baseline.json
  pqe scan --fail-on high              # then CI fails only on new findings
  pqe scan --cbom -o cbom.json --no-tests`;

const SPEC = {
  json: { type: "boolean" },
  sarif: { type: "boolean" },
  cbom: { type: "boolean" },
  md: { type: "boolean" },
  output: { type: "string", short: "o" },
  all: { type: "boolean" },
  details: { type: "boolean", short: "d" },
  "min-severity": { type: "string" },
  tests: { type: "boolean" },
  exclude: { type: "list" },
  "fail-on": { type: "string" },
  baseline: { type: "optional" },
  "write-baseline": { type: "optional" },
  "show-suppressed": { type: "boolean" },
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

/** Count findings that should fail CI. Suppressed (accepted) findings never do. */
export function failingCount(r: ScanResult, failOn: Severity | undefined): number {
  if (!failOn) return 0;
  return r.findings.filter((f) => !f.suppression && atLeast(f.severity, failOn)).length;
}

function readBaseline(file: string): Baseline {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (e) {
    throw new UsageError(`Cannot read baseline ${safe(file)}: ${(e as NodeJS.ErrnoException).code === "ENOENT" ? "no such file" : (e as Error).message}`);
  }
  try {
    return parseBaseline(text);
  } catch (e) {
    if (e instanceof BaselineError) throw new UsageError(`Invalid baseline ${safe(file)}: ${e.message}`);
    throw e;
  }
}

/** The directory a default .pqe-baseline.json lives in: the scan root, or a scanned file's directory. */
function baselineDir(root: string): string {
  try {
    return statSync(root).isDirectory() ? root : dirname(root);
  } catch {
    return root;
  }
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

  // Baselines: an explicit --baseline <file> must exist; the default file is used only when present.
  const defaultBaseline = join(baselineDir(root), BASELINE_FILE);
  const baselineFlag = flags.baseline as string | boolean | undefined;
  const writeFlag = flags["write-baseline"] as string | boolean | undefined;
  if (writeFlag === false) throw new UsageError("--no-write-baseline is not an option; just leave out --write-baseline.");
  const writeTo = writeFlag === undefined ? undefined : typeof writeFlag === "string" ? resolve(writeFlag) : defaultBaseline;
  let baselinePath: string | undefined;
  if (typeof baselineFlag === "string") baselinePath = resolve(baselineFlag);
  else if (baselineFlag === true) baselinePath = defaultBaseline;
  // When rewriting, the default file is the one being replaced: don't fail on it if it is broken.
  else if (baselineFlag === undefined && !writeTo && existsSync(defaultBaseline)) baselinePath = defaultBaseline;
  const baseline = baselinePath ? readBaseline(baselinePath) : undefined;

  const stderrTTY = Boolean(process.stderr.isTTY) && !flags.quiet;
  if (stderrTTY) process.stderr.write(`Scanning ${safe(root)} …`);
  let result: ScanResult;
  try {
    result = await scan({
      root,
      exclude: flags.exclude as string[] | undefined,
      minSeverity,
      includeTests: flags.tests === false ? false : undefined,
      // When writing a baseline, every current finding is reported (and recorded), old baseline or not.
      baseline: writeTo ? undefined : baseline,
      showSuppressed: Boolean(flags["show-suppressed"]),
    });
  } finally {
    if (stderrTTY) process.stderr.write("\r\x1b[2K");
  }

  const c = colors(colorEnabled(process.stdout));
  if (format === "pretty") {
    if (out) throw new UsageError("Pretty output can't be written to a file; add --json, --sarif, --cbom or --md.");
    if (!flags.quiet) {
      const detailed = flags.details || flags.all || flags["show-suppressed"];
      process.stdout.write((detailed ? renderScan(result, c, { all: Boolean(flags.all), version: VERSION }) : renderScanSummary(result, c, { version: VERSION })) + "\n");
    }
  } else if (out) {
    const target = resolve(out);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, serialize(result, format));
    if (!flags.quiet) {
      // Show the human report too (useful in CI logs), then where the file went.
      process.stdout.write(renderScanSummary(result, c, { version: VERSION }) + "\n");
      process.stderr.write(`Wrote ${format.toUpperCase()} report to ${safe(out)}\n`);
    }
  } else {
    // JSON escapes control characters; Markdown quotes file names and snippets verbatim, so strip
    // terminal escape sequences when a person is looking at it.
    const body = serialize(result, format);
    process.stdout.write(format === "md" && process.stdout.isTTY ? safeMultiline(body) : body);
  }

  if (writeTo) {
    // Keep reasons people wrote into the previous baseline (the one being replaced, or the one in use).
    const previous = existsSync(writeTo) ? (() => { try { return parseBaseline(readFileSync(writeTo, "utf8")); } catch { return undefined; } })() : baseline;
    const b = createBaseline(result, previous ?? baseline);
    mkdirSync(dirname(writeTo), { recursive: true });
    writeFileSync(writeTo, JSON.stringify(b, null, 2) + "\n");
    if (!flags.quiet) {
      process.stderr.write(
        `Wrote baseline with ${b.fingerprints.length} finding${b.fingerprints.length === 1 ? "" : "s"} to ${safe(writeTo)}.\n` +
          `Commit it: later scans hide these findings and --fail-on only fails on new ones.\n`,
      );
    }
    return 0;
  }

  const failing = failingCount(result, failOn);
  if (failing > 0) {
    process.stderr.write(`pqe: ${failing} finding${failing === 1 ? "" : "s"} at or above "${failOn}" (--fail-on ${failOn}).\n`);
    return 1;
  }
  return 0;
}
