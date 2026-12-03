/**
 * File discovery: honours .gitignore files (root and nested), always skips heavy
 * build / dependency directories, and never follows a directory twice (symlink-loop safe).
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import ignoreFactory, { type Ignore } from "ignore";
import { detectFileType, type FileType } from "./lang";
import { IGNORE_FILE } from "./suppress";

export const SKIP_DIRS = new Set([
  "node_modules", ".git", ".hg", ".svn", "dist", "build", ".next", ".nuxt", ".svelte-kit", ".output", "out",
  "vendor", "bower_components", "jspm_packages", "coverage", ".nyc_output", "__pycache__", ".venv", "venv",
  ".tox", ".mypy_cache", ".pytest_cache", ".ruff_cache", "target", ".gradle", ".idea", ".vscode", ".terraform",
  ".cache", ".turbo", ".parcel-cache", ".vercel", ".serverless", "Pods", "DerivedData", ".dart_tool", ".pnpm-store",
  ".yarn", "site-packages",
]);

export interface WalkedFile {
  abs: string;
  rel: string;
  type: FileType;
  size: number;
}

interface IgnoreLayer {
  base: string; // relative dir of the .gitignore, "" for root
  ig: Ignore;
}

const ignore = (ignoreFactory as unknown as { default?: () => Ignore }).default ?? (ignoreFactory as unknown as () => Ignore);

export interface WalkResult {
  files: WalkedFile[];
  skipped: number;
  warnings: string[];
}

export async function walk(root: string, opts: { exclude?: string[]; maxFiles: number; maxFileBytes: number }): Promise<WalkResult> {
  const files: WalkedFile[] = [];
  const warnings: string[] = [];
  let skipped = 0;
  // `.pqeignore` at the scan root: gitignore syntax, merged with --exclude. Paths pqe should never scan.
  let patterns = [...(opts.exclude ?? [])];
  try {
    const p = path.join(root, IGNORE_FILE);
    const st = await fs.lstat(p);
    if (st.isFile() && st.size <= 1_000_000) patterns = patterns.concat((await fs.readFile(p, "utf8")).split(/\r?\n/));
  } catch { /* none (or root is a file) */ }
  const extra = patterns.length ? ignore().add(patterns) : undefined;
  const visited = new Set<string>();
  let rootReal = root;
  try { rootReal = await fs.realpath(root); } catch { /* stat below reports it */ }
  /** Symlinks may only point inside the scan root: a hostile repo must not pull ~/.ssh or /etc into a report. */
  const insideRoot = (real: string) => real === rootReal || real.startsWith(rootReal.endsWith(path.sep) ? rootReal : rootReal + path.sep);

  const isIgnored = (rel: string, isDir: boolean, layers: IgnoreLayer[]) => {
    const p = isDir ? `${rel}/` : rel;
    if (extra && extra.ignores(p)) return true;
    for (const l of layers) {
      const sub = l.base ? (p.startsWith(l.base + "/") ? p.slice(l.base.length + 1) : undefined) : p;
      if (sub && l.ig.ignores(sub)) return true;
    }
    return false;
  };

  const visit = async (absDir: string, relDir: string, layers: IgnoreLayer[]): Promise<void> => {
    if (files.length >= opts.maxFiles) return;
    let real: string;
    try { real = await fs.realpath(absDir); } catch { return; }
    if (!insideRoot(real)) { skipped++; warnings.push(`skipped ${relDir || "."}: symlink points outside the scan root`); return; }
    if (visited.has(real)) return;
    visited.add(real);

    let entries: import("node:fs").Dirent[];
    try {
      entries = await fs.readdir(absDir, { withFileTypes: true });
    } catch (e) {
      warnings.push(`cannot read directory ${relDir || "."}: ${(e as Error).message}`);
      return;
    }
    // A nested git worktree (`.git` is a file: "gitdir: .../worktrees/<name>") is a second checkout of the same repo.
    if (relDir && entries.some((e) => e.name === ".git" && e.isFile())) {
      try {
        const g = await fs.readFile(path.join(absDir, ".git"), "utf8");
        if (/^gitdir:.*[\\/]worktrees[\\/]/m.test(g)) { warnings.push(`skipped ${relDir}: nested git worktree (a second checkout of the same repository)`); return; }
      } catch { /* unreadable: scan it */ }
    }
    let myLayers = layers;
    if (entries.some((e) => e.name === ".gitignore" && e.isFile())) {
      try {
        const content = await fs.readFile(path.join(absDir, ".gitignore"), "utf8");
        myLayers = [...layers, { base: relDir, ig: ignore().add(content) }];
      } catch { /* unreadable .gitignore: ignore it */ }
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    const subdirs: [string, string][] = [];
    for (const e of entries) {
      if (files.length >= opts.maxFiles) break;
      const rel = relDir ? `${relDir}/${e.name}` : e.name;
      const abs = path.join(absDir, e.name);
      let isDir = e.isDirectory();
      let isFile = e.isFile();
      if (e.isSymbolicLink()) {
        try {
          const target = await fs.realpath(abs);
          if (!insideRoot(target)) { skipped++; warnings.push(`skipped ${rel}: symlink points outside the scan root`); continue; }
          const st = await fs.stat(abs);
          isDir = st.isDirectory();
          isFile = st.isFile();
        } catch { continue; }
      }
      if (isDir) {
        if (SKIP_DIRS.has(e.name)) continue;
        if (isIgnored(rel, true, myLayers)) continue;
        subdirs.push([abs, rel]);
        continue;
      }
      if (!isFile) continue;
      const type = detectFileType(rel);
      if (!type) continue;
      if (isIgnored(rel, false, myLayers)) continue;
      let size = 0;
      try { size = (await fs.stat(abs)).size; } catch { skipped++; continue; }
      if (size > opts.maxFileBytes) { skipped++; continue; }
      files.push({ abs, rel, type, size });
    }
    for (const [abs, rel] of subdirs) await visit(abs, rel, myLayers);
  };

  const st = await fs.stat(root);
  if (st.isFile()) {
    const rel = path.basename(root);
    const type = detectFileType(rel);
    if (type && st.size <= opts.maxFileBytes) files.push({ abs: root, rel, type, size: st.size });
    else skipped++;
    return { files, skipped, warnings };
  }
  await visit(root, "", []);
  if (files.length >= opts.maxFiles) warnings.push(`stopped after ${opts.maxFiles} files (maxFiles)`);
  return { files, skipped, warnings };
}

/** Binary or minified content that should not be scanned. */
export function unscannableReason(content: string, type: FileType): string | undefined {
  const head = content.slice(0, 8000);
  if (head.includes("\u0000")) return "binary";
  if (type.kind === "code" || type.kind === "config") {
    let lineStart = 0;
    for (let i = 0; i <= content.length; i++) {
      if (i === content.length || content.charCodeAt(i) === 10) {
        if (i - lineStart > 2000) return "minified";
        lineStart = i + 1;
      }
    }
  }
  return undefined;
}
