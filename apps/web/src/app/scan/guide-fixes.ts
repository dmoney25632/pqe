import "server-only";
import { MIGRATION_GUIDES } from "@pqe/core/knowledge";
import type { GuideFix, GuidePart } from "@/components/scan/guide-match";

/** Pull the "Before" and "After" parts out of a guide's Markdown body. */
function parts(body: string): { before?: GuidePart; after: GuidePart[] } {
  const sections = body.split(/^## /m).slice(1);
  let before: GuidePart | undefined;
  const after: GuidePart[] = [];
  for (const section of sections) {
    const nl = section.indexOf("\n");
    const heading = (nl === -1 ? section : section.slice(0, nl)).trim();
    const content = nl === -1 ? "" : section.slice(nl + 1);
    const isBefore = /^before\b/i.test(heading);
    const isAfter = /^after\b/i.test(heading);
    if (!isBefore && !isAfter) continue;
    const m = content.match(/```([\w+-]*)\n([\s\S]*?)```/);
    const part: GuidePart = m
      ? { heading, lang: m[1] || undefined, code: m[2]!.replace(/\n$/, "") }
      : { heading, text: content.trim().split(/\n\s*\n/)[0]?.replace(/\s+/g, " ") };
    if (isBefore && !before) before = part;
    else if (isAfter && after.length < 2) after.push(part);
  }
  return { before, after };
}

/** Compact before/after data for every migration guide that has an "After" section. */
export function guideFixes(): GuideFix[] {
  return MIGRATION_GUIDES.flatMap((g) => {
    const { before, after } = parts(g.body);
    if (after.length === 0) return [];
    return [{ id: g.id, title: g.title, library: g.library, language: g.language, from: g.from, to: g.to, maturity: g.maturity, before, after }];
  });
}
