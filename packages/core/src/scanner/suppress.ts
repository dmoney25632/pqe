/**
 * Accepting known findings so CI can gate on new ones only:
 *
 * - Inline: a comment containing `pqe-ignore` on the finding's line, or on a comment-only line directly
 *   above it. Optional filter and reason: `pqe-ignore`, `pqe-ignore: legacy partner API (JIRA-12)`,
 *   `pqe-ignore[rsa]`, `pqe-ignore[js.crypto.generateKeyPair.rsa,ecdsa] reason`.
 * - Baseline: a JSON file of finding fingerprints (see Baseline). Fingerprints ignore line numbers,
 *   so a baseline survives code moving around in the file.
 *
 * Everything here is plain string scanning (indexOf / slice), no backtracking regexes: inputs are hostile.
 */
import { createHash } from "node:crypto";
import type { Finding, ScanResult } from "../types";
import { ALGOS } from "./algorithms";
import { stripControl } from "./text";

export const IGNORE_TOKEN = "pqe-ignore";
export const BASELINE_FILE = ".pqe-baseline.json";
export const IGNORE_FILE = ".pqeignore";

export interface IgnoreDirective {
  /** Lower-cased rule ids, rule-id prefixes, algorithm ids or algorithm families. Empty = everything on the line. */
  filters: string[];
  reason?: string;
}

const MAX_REASON = 200;
const MAX_FILTER = 400;

function isWordChar(c: string | undefined): boolean {
  if (!c) return false;
  const k = c.charCodeAt(0);
  return (k >= 48 && k <= 57) || (k >= 65 && k <= 90) || (k >= 97 && k <= 122) || c === "_" || c === "-";
}

/** Trailing comment closers and whitespace a reason should not keep: `*\/`, `-->`, `%>`, `#}`. */
function trimReason(s: string): string {
  let t = s.trim();
  for (let changed = true; changed; ) {
    changed = false;
    for (const close of ["*/", "-->", "%>", "#}", "?>"]) {
      if (t.endsWith(close)) {
        t = t.slice(0, -close.length).trimEnd();
        changed = true;
      }
    }
  }
  t = stripControl(t).trim();
  return t.length > MAX_REASON ? t.slice(0, MAX_REASON - 3) + "..." : t;
}

/** Find a `pqe-ignore` directive in one line of text. Returns its start offset and parsed parts. */
export function parseIgnoreDirective(line: string): (IgnoreDirective & { at: number }) | undefined {
  let from = 0;
  while (from <= line.length) {
    const at = line.indexOf(IGNORE_TOKEN, from);
    if (at < 0) return undefined;
    const end = at + IGNORE_TOKEN.length;
    from = end;
    // Whole token only: not `my-pqe-ignored`, not `pqe-ignore_x`.
    if (isWordChar(line[at - 1]) || isWordChar(line[end])) continue;
    let rest = line.slice(end);
    const filters: string[] = [];
    if (rest.startsWith("[")) {
      const close = rest.indexOf("]");
      if (close > 0 && close <= MAX_FILTER) {
        for (const part of rest.slice(1, close).split(",")) {
          const f = part.trim().toLowerCase();
          if (f) filters.push(f);
        }
        rest = rest.slice(close + 1);
      }
    }
    rest = rest.trimStart();
    if (rest.startsWith(":")) rest = rest.slice(1);
    const reason = trimReason(rest);
    return { at, filters, ...(reason ? { reason } : {}) };
  }
  return undefined;
}

/** Comment openers allowed before a directive on its own line (so the directive applies to the next line). */
const COMMENT_PREFIXES = new Set(["", "//", "///", "//!", "#", "##", "/*", "/**", "*", "--", ";", ";;", "<!--", "%", "'", "rem", "{{/*", "{#", "<%#", "(*"]);

/** True when the text before the directive is only a comment opener, i.e. the line is a standalone comment. */
function commentOnly(line: string, at: number): boolean {
  return COMMENT_PREFIXES.has(line.slice(0, at).trim().toLowerCase());
}

/** Does this directive's filter list cover the finding? */
export function directiveMatches(d: IgnoreDirective, f: Pick<Finding, "ruleId" | "algorithmId">): boolean {
  if (d.filters.length === 0) return true;
  const rule = f.ruleId.toLowerCase();
  const alg = f.algorithmId.toLowerCase();
  const family = ALGOS[f.algorithmId]?.family?.toLowerCase();
  return d.filters.some((x) => x === rule || x === alg || x === family || x === "*" || rule.startsWith(x + "."));
}

/**
 * Mark findings in one file that an inline `pqe-ignore` covers (sets `suppression`).
 * `lineOf(n)` returns the text of 1-based line n.
 */
export function markInlineSuppressions(findings: Finding[], lineOf: (n: number) => string): void {
  const cache = new Map<number, (IgnoreDirective & { at: number }) | null>();
  const directive = (n: number) => {
    if (n < 1) return undefined;
    let d = cache.get(n);
    if (d === undefined) {
      d = parseIgnoreDirective(lineOf(n)) ?? null;
      cache.set(n, d);
    }
    return d ?? undefined;
  };
  for (const f of findings) {
    const same = directive(f.line);
    let d = same && directiveMatches(same, f) ? same : undefined;
    if (!d) {
      const above = directive(f.line - 1);
      if (above && commentOnly(lineOf(f.line - 1), above.at) && directiveMatches(above, f)) d = above;
    }
    if (d) f.suppression = { kind: "inline", ...(d.reason ? { reason: d.reason } : {}) };
  }
}

/** Whitespace-collapsed snippet, so re-indenting a line keeps its fingerprint. */
function normalizeSnippet(s: string): string {
  return s.split(/\s+/).filter(Boolean).join(" ");
}

/**
 * Set `fingerprint` on every finding of ONE file: hash of ruleId + file + normalized snippet + the occurrence
 * index among findings with the same triple (in line order). No line numbers, so inserting code above keeps it.
 */
export function assignFingerprints(findings: Finding[]): void {
  const seen = new Map<string, number>();
  const ordered = [...findings].sort((a, b) => a.line - b.line || a.column - b.column);
  for (const f of ordered) {
    const key = `${f.ruleId}|${f.file}|${normalizeSnippet(f.snippet)}`;
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    f.fingerprint = createHash("sha256").update(`v1|${key}|${n}`).digest("hex").slice(0, 32);
  }
}

// ---------------------------------------------------------------------------
// Baseline
// ---------------------------------------------------------------------------

export interface BaselineEntry {
  fingerprint: string;
  ruleId: string;
  file: string;
  /** Why the finding was accepted. Optional; edit the file to add one. */
  reason?: string;
}

export interface Baseline {
  version: 1;
  tool: "pqe";
  createdAt: string;
  fingerprints: BaselineEntry[];
}

export class BaselineError extends Error {}

const MAX_BASELINE_ENTRIES = 1_000_000;

/** Parse and validate a baseline file's contents. Throws BaselineError on anything unexpected. */
export function parseBaseline(json: string): Baseline {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch (e) {
    throw new BaselineError(`not valid JSON (${(e as Error).message})`);
  }
  const o = data as Partial<Baseline> | null;
  if (!o || typeof o !== "object" || Array.isArray(o)) throw new BaselineError("expected a JSON object");
  if (o.tool !== "pqe") throw new BaselineError(`not a pqe baseline (tool is ${JSON.stringify(o.tool)})`);
  if (o.version !== 1) throw new BaselineError(`unsupported baseline version ${JSON.stringify(o.version)} (this pqe reads version 1)`);
  if (!Array.isArray(o.fingerprints)) throw new BaselineError("missing \"fingerprints\" array");
  if (o.fingerprints.length > MAX_BASELINE_ENTRIES) throw new BaselineError("too many entries");
  const fingerprints: BaselineEntry[] = [];
  for (const e of o.fingerprints as unknown[]) {
    const x = e as Partial<BaselineEntry> | null;
    if (!x || typeof x !== "object" || typeof x.fingerprint !== "string" || !x.fingerprint) throw new BaselineError("every entry needs a \"fingerprint\" string");
    fingerprints.push({
      fingerprint: x.fingerprint,
      ruleId: typeof x.ruleId === "string" ? x.ruleId : "",
      file: typeof x.file === "string" ? x.file : "",
      ...(typeof x.reason === "string" && x.reason ? { reason: x.reason } : {}),
    });
  }
  return { version: 1, tool: "pqe", createdAt: typeof o.createdAt === "string" ? o.createdAt : "", fingerprints };
}

/**
 * Build a baseline that accepts every finding in the result (active and baseline-suppressed;
 * inline-suppressed findings are already accepted in the code and are left out).
 * Reasons from `previous` are kept for fingerprints that still exist.
 */
export function createBaseline(r: ScanResult, previous?: Baseline, now = new Date()): Baseline {
  const reasons = new Map((previous?.fingerprints ?? []).filter((e) => e.reason).map((e) => [e.fingerprint, e.reason!]));
  const all = [...r.findings, ...(r.suppressed?.findings ?? [])].filter((f) => f.suppression?.kind !== "inline" && f.fingerprint);
  const seen = new Set<string>();
  const fingerprints: BaselineEntry[] = [];
  for (const f of all) {
    if (seen.has(f.fingerprint!)) continue;
    seen.add(f.fingerprint!);
    const reason = reasons.get(f.fingerprint!);
    fingerprints.push({ fingerprint: f.fingerprint!, ruleId: f.ruleId, file: f.file, ...(reason ? { reason } : {}) });
  }
  fingerprints.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.ruleId < b.ruleId ? -1 : a.ruleId > b.ruleId ? 1 : a.fingerprint < b.fingerprint ? -1 : 1));
  return { version: 1, tool: "pqe", createdAt: now.toISOString(), fingerprints };
}

/** Mark findings whose fingerprint is in the baseline (unless an inline ignore already covers them). */
export function markBaselineSuppressions(findings: Finding[], baseline: Pick<Baseline, "fingerprints"> | { fingerprints: { fingerprint: string; reason?: string }[] } | undefined): void {
  if (!baseline?.fingerprints.length) return;
  const byFp = new Map(baseline.fingerprints.map((e) => [e.fingerprint, e]));
  for (const f of findings) {
    if (f.suppression || !f.fingerprint) continue;
    const e = byFp.get(f.fingerprint);
    if (e) f.suppression = { kind: "baseline", ...(e.reason ? { reason: e.reason } : {}) };
  }
}
