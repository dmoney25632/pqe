/** Multi-host helpers for `pqe check` and `pqe ssh`: hosts files, a small worker pool, progress. */
import { readFileSync, statSync } from "node:fs";
import { UsageError } from "./args";

export const MAX_HOSTS = 1000;
const MAX_FILE_BYTES = 1_000_000;

/**
 * One host or URL per line. `#` starts a comment (whole line, or after whitespace), blank lines
 * are skipped. A line with more than one word is an error, so a mangled file doesn't half-run.
 */
export function parseHostsText(text: string, source = "hosts file"): string[] {
  const out: string[] = [];
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  lines.forEach((raw, i) => {
    const line = raw.replace(/(^|\s)#.*$/, "").trim();
    if (!line) return;
    if (/\s/.test(line)) throw new UsageError(`${source} line ${i + 1}: expected one host per line, got "${line.slice(0, 80)}"`);
    out.push(line);
  });
  return out;
}

/** Read a hosts file ("-" for stdin). */
export function readHostsFile(path: string): string[] {
  let text: string;
  try {
    if (path === "-") text = readFileSync(0, "utf8");
    else {
      const st = statSync(path);
      if (!st.isFile()) throw new UsageError(`--file ${path} is not a file`);
      if (st.size > MAX_FILE_BYTES) throw new UsageError(`--file ${path} is larger than 1 MB`);
      text = readFileSync(path, "utf8");
    }
  } catch (e) {
    if (e instanceof UsageError) throw e;
    throw new UsageError(`can't read --file ${path}: ${(e as NodeJS.ErrnoException).code ?? (e as Error).message}`);
  }
  return parseHostsText(text, path === "-" ? "stdin" : path);
}

/** Positional hosts plus any from --file, de-duplicated in order. */
export function collectHosts(positionals: string[], file: string | undefined): string[] {
  const all = [...positionals, ...(file !== undefined ? readHostsFile(file) : [])];
  const seen = new Set<string>();
  const out = all.filter((h) => (seen.has(h.toLowerCase()) ? false : (seen.add(h.toLowerCase()), true)));
  if (out.length > MAX_HOSTS) throw new UsageError(`too many hosts (${out.length}); the limit is ${MAX_HOSTS}`);
  return out;
}

export function parseConcurrency(v: unknown): number {
  if (v === undefined) return 4;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 16) throw new UsageError("--concurrency must be 1-16");
  return n;
}

/** Map with at most `limit` tasks in flight; results keep input order. */
export async function mapPool<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>, onDone?: (done: number) => void): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]!, i);
      onDone?.(++done);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** "Checking 3/10 …" on stderr when it is a terminal (and we're not printing JSON). */
export function progress(enabled: boolean, total: number): { update: (done: number) => void; clear: () => void } {
  const on = enabled && Boolean(process.stderr.isTTY);
  return {
    update: (done) => {
      if (on) process.stderr.write(`\r\x1b[2KChecking ${done}/${total} …`);
    },
    clear: () => {
      if (on) process.stderr.write("\r\x1b[2K");
    },
  };
}
