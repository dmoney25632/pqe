// OWNER: scanner agent. Contract: see ../types.ts
import { promises as fs } from "node:fs";
import path from "node:path";
import ignoreFactory, { type Ignore } from "ignore";
import type { Finding, ScanOptions, ScanResult, Severity } from "../types";
import { VERSION } from "../version";
import { scanText } from "./engine";
import { detectFileType } from "./lang";
import { summarize, computeScore, headline } from "./score";
import { severityRank } from "./severity";
import { unscannableReason, walk } from "./walk";

export { scanText, setGuideLookup, findingId } from "./engine";
export { EXTRA_ALGORITHM_IDS } from "./algorithms";

const ignore = (ignoreFactory as unknown as { default?: () => Ignore }).default ?? (ignoreFactory as unknown as () => Ignore);
const DEFAULT_MAX_BYTES = 1_000_000;
const DEFAULT_MAX_FILES = 50_000;
const CONCURRENCY = 32;

function compareFindings(a: Finding, b: Finding): number {
  return a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line || a.column - b.column || (a.ruleId < b.ruleId ? -1 : a.ruleId > b.ruleId ? 1 : 0) || (a.algorithmId < b.algorithmId ? -1 : a.algorithmId > b.algorithmId ? 1 : 0);
}

function finish(
  all: Finding[],
  opts: Omit<ScanOptions, "root">,
  meta: { root: string; startedAt: Date; filesScanned: number; filesSkipped: number; warnings: string[] },
): ScanResult {
  const includeTests = opts.includeTests ?? true;
  const min: Severity = opts.minSeverity ?? "info";
  const kept = all.filter((f) => includeTests || !f.inTestOrVendor).sort(compareFindings);
  const findings = kept.filter((f) => severityRank(f.severity) >= severityRank(min));
  const summary = summarize(findings, meta.filesScanned, meta.filesSkipped);
  // Score, grade and headline describe the whole scan, not just what minSeverity displays.
  const { score, grade } = computeScore(kept);
  summary.score = score;
  summary.grade = grade;
  summary.headline = headline(kept, meta.filesScanned);

  const inv = new Map<string, { count: number; files: Set<string> }>();
  for (const f of findings) {
    const e = inv.get(f.algorithmId) ?? { count: 0, files: new Set<string>() };
    e.count++;
    e.files.add(f.file);
    inv.set(f.algorithmId, e);
  }
  const inventory = [...inv.entries()]
    .map(([algorithmId, e]) => ({ algorithmId, count: e.count, files: e.files.size }))
    .sort((a, b) => b.count - a.count || (a.algorithmId < b.algorithmId ? -1 : 1));

  return {
    tool: { name: "pqe", version: VERSION },
    root: meta.root,
    startedAt: meta.startedAt.toISOString(),
    durationMs: Date.now() - meta.startedAt.getTime(),
    summary,
    findings,
    inventory,
    warnings: meta.warnings,
  };
}

/** Scan a directory (or single file) on disk. */
export async function scan(opts: ScanOptions): Promise<ScanResult> {
  const startedAt = new Date();
  const root = path.resolve(opts.root);
  const maxFileBytes = opts.maxFileBytes ?? DEFAULT_MAX_BYTES;
  const { files, skipped, warnings } = await walk(root, { exclude: opts.exclude, maxFiles: opts.maxFiles ?? DEFAULT_MAX_FILES, maxFileBytes });
  let filesSkipped = skipped;
  let filesScanned = 0;
  const all: Finding[] = [];
  let next = 0;
  const worker = async () => {
    while (next < files.length) {
      const f = files[next++]!;
      let content: string;
      try {
        content = await fs.readFile(f.abs, "utf8");
      } catch (e) {
        filesSkipped++;
        warnings.push(`cannot read ${f.rel}: ${(e as Error).message}`);
        continue;
      }
      if (unscannableReason(content, f.type)) { filesSkipped++; continue; }
      filesScanned++;
      all.push(...scanText(f.rel, content, f.type, warnings));
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, files.length) }, worker));
  return finish(all, opts, { root, startedAt, filesScanned, filesSkipped, warnings });
}

/**
 * Scan in-memory files, no filesystem access. Used by the website's
 * "paste your code" box and the remote MCP server. Same rules as scan().
 * `root` in the result is "(memory)".
 */
export function scanFiles(
  files: { path: string; content: string }[],
  opts: Omit<ScanOptions, "root"> = {},
): ScanResult {
  const startedAt = new Date();
  const warnings: string[] = [];
  const maxFileBytes = opts.maxFileBytes ?? DEFAULT_MAX_BYTES;
  const maxFiles = opts.maxFiles ?? DEFAULT_MAX_FILES;
  const extra = opts.exclude?.length ? ignore().add(opts.exclude) : undefined;
  let filesScanned = 0;
  let filesSkipped = 0;
  const all: Finding[] = [];
  const seen = new Set<string>();
  for (const file of files) {
    if (filesScanned >= maxFiles) { warnings.push(`stopped after ${maxFiles} files (maxFiles)`); break; }
    const rel = file.path.replace(/\\/g, "/").replace(/^\.?\/+/, "").replace(/\/{2,}/g, "/") || "snippet";
    if (seen.has(rel)) { warnings.push(`duplicate path ${rel} ignored`); continue; }
    seen.add(rel);
    if (rel.split("/").some((p) => p === ".." )) { filesSkipped++; continue; }
    if (extra && extra.ignores(rel)) continue;
    const type = detectFileType(rel);
    if (!type) continue;
    if (Buffer.byteLength(file.content, "utf8") > maxFileBytes || unscannableReason(file.content, type)) { filesSkipped++; continue; }
    filesScanned++;
    all.push(...scanText(rel, file.content, type, warnings));
  }
  return finish(all, opts, { root: "(memory)", startedAt, filesScanned, filesSkipped, warnings });
}
