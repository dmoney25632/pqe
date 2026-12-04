/**
 * Loads the Learn articles (content/learn/*.md) at runtime.
 *
 * The Markdown lives in the repo at content/learn. It reaches users in three ways, and the
 * loader looks in each place:
 *  - running from source (tests, tsx, the website): <repo>/content/learn
 *  - the bundled CLI (`npx pqe-cli`): tsup copies content/learn to dist/learn, next to dist/index.js
 *  - anything else: set PQE_LEARN_DIR, or pass `learnDir` to registerPqeTools / loadLearnArticles.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { LearnArticle } from "../types";

const LEVELS = new Set(["beginner", "intermediate", "advanced"]);

function moduleDir(): string | undefined {
  try {
    return dirname(fileURLToPath(import.meta.url));
  } catch {
    return undefined;
  }
}

/** Every directory the Learn articles might be in, most specific first. */
export function learnDirCandidates(explicit?: string): string[] {
  const out: string[] = [];
  if (explicit) out.push(resolve(explicit));
  if (process.env.PQE_LEARN_DIR) out.push(resolve(process.env.PQE_LEARN_DIR));
  const here = moduleDir();
  if (here) {
    out.push(join(here, "learn")); // bundled: dist/index.js -> dist/learn
    out.push(join(here, "..", "learn")); // bundled into a subfolder
    out.push(join(here, "..", "..", "..", "..", "content", "learn")); // source: packages/core/src/mcp
  }
  const cwd = process.cwd();
  out.push(join(cwd, "content", "learn")); // repo root
  out.push(join(cwd, "..", "..", "content", "learn")); // apps/web or packages/*
  return [...new Set(out)];
}

/**
 * The first candidate directory that exists and holds at least one .md file.
 * (turbopackIgnore: the website ships content/learn explicitly via next.config.ts, so these
 * runtime paths must not make Turbopack trace the whole repository into the function.)
 */
export function findLearnDir(explicit?: string): string | undefined {
  for (const dir of learnDirCandidates(explicit)) {
    try {
      if (statSync(/*turbopackIgnore: true*/ dir).isDirectory() && readdirSync(/*turbopackIgnore: true*/ dir).some((f) => f.endsWith(".md"))) return dir;
    } catch {
      /* not there */
    }
  }
  return undefined;
}

/** Minimal front matter parser: `key: value` lines between --- fences. Enough for our own files. */
export function parseFrontMatter(src: string): { data: Record<string, string>; body: string } {
  const text = src.replace(/^﻿/, "");
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) return { data: {}, body: text };
  const data: Record<string, string> = {};
  for (const line of m[1]!.split(/\r?\n/)) {
    const kv = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line);
    if (!kv) continue;
    let v = kv[2]!.trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    data[kv[1]!] = v;
  }
  return { data, body: text.slice(m[0].length) };
}

const cache = new Map<string, LearnArticle[]>();

/** All Learn articles, sorted by reading order. Empty array if none can be found. */
export function loadLearnArticles(explicitDir?: string): LearnArticle[] {
  const dir = findLearnDir(explicitDir);
  if (!dir) return [];
  const cached = cache.get(dir);
  if (cached) return cached;
  const articles: LearnArticle[] = [];
  for (const file of readdirSync(/*turbopackIgnore: true*/ dir)) {
    if (!file.endsWith(".md")) continue;
    let raw: string;
    try {
      raw = readFileSync(join(/*turbopackIgnore: true*/ dir, file), "utf8");
    } catch {
      continue;
    }
    const { data, body } = parseFrontMatter(raw);
    const slug = (data.slug || file.replace(/\.md$/, "")).trim();
    const level = LEVELS.has(data.level ?? "") ? (data.level as LearnArticle["level"]) : "beginner";
    const order = Number.parseFloat(data.order ?? "");
    articles.push({
      slug,
      title: data.title || slug,
      description: data.description || "",
      order: Number.isFinite(order) ? order : 999,
      level,
      body: body.trim(),
    });
  }
  articles.sort((a, b) => a.order - b.order || a.slug.localeCompare(b.slug));
  cache.set(dir, articles);
  return articles;
}

export function getLearnArticle(slug: string, explicitDir?: string): LearnArticle | undefined {
  const s = slug.trim().toLowerCase().replace(/\.md$/, "");
  return loadLearnArticles(explicitDir).find((a) => a.slug.toLowerCase() === s);
}

/** For tests. */
export function clearLearnCache(): void {
  cache.clear();
}

