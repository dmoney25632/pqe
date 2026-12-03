import "server-only";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { LearnArticle } from "@pqe/core";
import GithubSlugger from "github-slugger";
import matter from "gray-matter";
import { cache } from "react";

function contentDir(): string | undefined {
  const candidates = [
    ...(process.env.PQE_LEARN_DIR ? [process.env.PQE_LEARN_DIR] : []),
    join(process.cwd(), "../../content/learn"),
    join(process.cwd(), "content/learn"),
    join(process.cwd(), "apps/web/../../content/learn"),
  ];
  return candidates.find((d) => existsSync(d));
}

const LEVELS = new Set(["beginner", "intermediate", "advanced"]);

export const getArticles = cache((): LearnArticle[] => {
  const dir = contentDir();
  if (!dir) return [];
  const out: LearnArticle[] = [];
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".md")) continue;
    try {
      const { data, content } = parseFrontMatter(readFileSync(join(dir, file), "utf8"));
      const slug = file.replace(/\.md$/, "");
      out.push({
        slug,
        title: String(data.title ?? slug),
        description: String(data.description ?? ""),
        order: Number(data.order ?? 999),
        level: LEVELS.has(String(data.level)) ? (data.level as LearnArticle["level"]) : "beginner",
        body: content.trim(),
      });
    } catch {
      // A broken file should never take the whole Learn section down.
    }
  }
  return out.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
});

/**
 * gray-matter, with a forgiving fallback: an unquoted colon in a description is invalid YAML,
 * but it's an easy mistake and shouldn't print raw front matter on the page.
 */
function parseFrontMatter(raw: string): { data: Record<string, unknown>; content: string } {
  try {
    const { data, content } = matter(raw);
    if (Object.keys(data).length || !raw.startsWith("---")) return { data, content };
  } catch {
    // fall through
  }
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(raw);
  if (!m) return { data: {}, content: raw };
  const data: Record<string, unknown> = {};
  for (const line of m[1]!.split(/\r?\n/)) {
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (kv) data[kv[1]!] = kv[2]!.trim().replace(/^(['"])(.*)\1$/, "$2");
  }
  return { data, content: raw.slice(m[0].length) };
}

export function getArticle(slug: string): LearnArticle | undefined {
  return getArticles().find((a) => a.slug === slug);
}

export type TocItem = { id: string; text: string; depth: 2 | 3 };

/** Heading ids match rehype-slug (both use github-slugger), so the TOC links line up. */
export function tableOfContents(body: string): TocItem[] {
  const slugger = new GithubSlugger();
  const items: TocItem[] = [];
  let inFence = false;
  for (const line of body.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    if (inFence) continue;
    const m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (!m) continue;
    const text = m[2]!.replace(/\*\*|__|`|\[([^\]]+)\]\([^)]*\)/g, (_s, link) => link ?? "").trim();
    const id = slugger.slug(text);
    const depth = m[1]!.length;
    if (depth === 2 || depth === 3) items.push({ id, text, depth });
  }
  return items;
}

/** Strips a leading "# Title" so the page header isn't duplicated. */
export function stripLeadingH1(body: string): string {
  return body.replace(/^\s*#\s+[^\n]+\n+/, "");
}
