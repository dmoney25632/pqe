import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ALGORITHMS,
  LEARN_SLUGS,
  MIGRATION_GUIDES,
  findMigrationGuides,
  getAlgorithm,
  getMigrationGuide,
} from "../../src/knowledge";
import { ALGOS } from "../../src/scanner/algorithms";

const LEARN_DIR = path.resolve(__dirname, "../../../../content/learn");

const QUANTUM_RISKS = ["broken", "weakened", "classically-broken", "safe", "pq-safe"];
const PRIMITIVES = [
  "key-exchange", "signature", "public-key-encryption", "symmetric-encryption", "hash",
  "mac", "kdf", "random", "protocol", "certificate", "key-material",
];
const LANGUAGES = [
  "javascript", "typescript", "python", "go", "java", "kotlin", "csharp", "rust", "c", "cpp",
  "php", "ruby", "swift", "config", "dependency", "pem", "other",
];
const MATURITIES = ["ready", "available-experimental", "not-yet"];
const LEVELS = ["beginner", "intermediate", "advanced"];

/** Minimal front-matter parser matching src/mcp/learn.ts: single-line `key: value` pairs. */
function parseFrontMatter(src: string): { data: Record<string, string>; body: string } | null {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(src);
  if (!m || m[1] === undefined || m[2] === undefined) return null;
  const data: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    if (!line.trim()) continue;
    const i = line.indexOf(":");
    if (i <= 0) return null;
    let v = line.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    data[line.slice(0, i).trim()] = v;
  }
  return { data, body: m[2] };
}

const learnFiles = existsSync(LEARN_DIR) ? readdirSync(LEARN_DIR).filter((f) => f.endsWith(".md")) : [];
const learnSlugs = new Set(learnFiles.map((f) => f.replace(/\.md$/, "")));
const algorithmIds = new Set(ALGORITHMS.map((a) => a.id));

describe("algorithms", () => {
  it("has unique, kebab-case ids", () => {
    expect(algorithmIds.size).toBe(ALGORITHMS.length);
    for (const a of ALGORITHMS) expect(a.id, a.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it.each(ALGORITHMS.map((a) => [a.id, a] as const))("%s has the required fields", (_id, a) => {
    expect(a.name.trim()).not.toBe("");
    expect(a.family.trim()).not.toBe("");
    expect(PRIMITIVES).toContain(a.primitive);
    expect(QUANTUM_RISKS).toContain(a.quantumRisk);
    expect(Array.isArray(a.standards)).toBe(true);
    expect(a.summary.trim().length).toBeGreaterThan(20);
    expect(a.whyAtRisk.trim().length).toBeGreaterThan(40);
    expect(Array.isArray(a.replacements)).toBe(true);
    if (a.classicalBits !== undefined) expect(a.classicalBits).toBeGreaterThanOrEqual(0);
    if (a.quantumBits !== undefined) expect(a.quantumBits).toBeGreaterThanOrEqual(0);
  });

  it("replacements refer to existing algorithms and never to themselves", () => {
    for (const a of ALGORITHMS) {
      for (const r of a.replacements) {
        expect(algorithmIds.has(r), `${a.id} -> ${r}`).toBe(true);
        expect(r, a.id).not.toBe(a.id);
      }
    }
  });

  it("at-risk algorithms have at least one replacement", () => {
    for (const a of ALGORITHMS) {
      if (a.quantumRisk === "broken" && a.primitive !== "random") {
        expect(a.replacements.length, a.id).toBeGreaterThan(0);
      }
    }
  });

  it("broken algorithms are given zero quantum security", () => {
    for (const a of ALGORITHMS) if (a.quantumRisk === "broken" && a.quantumBits !== undefined) expect(a.quantumBits, a.id).toBe(0);
  });

  it("learnSlug points at an existing Learn article", () => {
    for (const a of ALGORITHMS) {
      if (a.learnSlug) expect(learnSlugs.has(a.learnSlug), `${a.id} -> ${a.learnSlug}`).toBe(true);
    }
  });

  it("covers every algorithm id the scanner can emit", () => {
    const missing = Object.keys(ALGOS).filter((id) => !algorithmIds.has(id));
    expect(missing).toEqual([]);
  });

  it("getAlgorithm finds by id", () => {
    expect(getAlgorithm("ml-kem-768")?.quantumRisk).toBe("pq-safe");
    expect(getAlgorithm("rsa")?.quantumRisk).toBe("broken");
    expect(getAlgorithm("no-such-algorithm")).toBeUndefined();
  });
});

describe("migration guides", () => {
  it("has unique ids", () => {
    const ids = MIGRATION_GUIDES.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(MIGRATION_GUIDES.map((g) => [g.id, g] as const))("%s is well formed", (_id, g) => {
    expect(g.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(g.from.length).toBeGreaterThan(0);
    for (const id of [...g.from, ...g.to]) expect(algorithmIds.has(id), `${g.id}: ${id}`).toBe(true);
    expect(LANGUAGES).toContain(g.language);
    expect(MATURITIES).toContain(g.maturity);
    expect(g.library.trim()).not.toBe("");
    expect(g.title.trim()).not.toBe("");
    expect(g.body.trim().length).toBeGreaterThan(200);
    // Code fences must be balanced so the Markdown renders.
    expect((g.body.match(/^\s*```/gm) ?? []).length % 2, g.id).toBe(0);
  });

  it("lookup helpers work", () => {
    const g = MIGRATION_GUIDES[0]!;
    expect(getMigrationGuide(g.id)).toBe(g);
    expect(getMigrationGuide("no-such-guide")).toBeUndefined();
    const rsaPython = findMigrationGuides({ algorithmId: "rsa", language: "python" });
    for (const r of rsaPython) {
      expect(r.from).toContain("rsa");
      expect(r.language).toBe("python");
    }
  });
});

describe("learn articles", () => {
  it("exist for every slug in LEARN_SLUGS", () => {
    for (const slug of LEARN_SLUGS) expect(learnSlugs.has(slug), slug).toBe(true);
  });

  const parsed = learnFiles.map((f) => {
    const src = readFileSync(path.join(LEARN_DIR, f), "utf8");
    return { file: f, fm: parseFrontMatter(src) };
  });

  it.each(parsed.map((p) => [p.file, p] as const))("%s has valid front matter", (_f, p) => {
    expect(p.fm, "front matter block").not.toBeNull();
    const { data, body } = p.fm!;
    expect(data.title?.length ?? 0).toBeGreaterThan(3);
    expect(data.description?.length ?? 0).toBeGreaterThan(20);
    expect(LEVELS).toContain(data.level);
    expect(Number.isFinite(Number(data.order))).toBe(true);
    expect(body).toContain("**Key takeaways**");
    expect((body.match(/^```/gm) ?? []).length % 2).toBe(0);
  });

  it("have unique orders", () => {
    const orders = parsed.map((p) => Number(p.fm?.data.order));
    expect(new Set(orders).size).toBe(orders.length);
  });

  it("only link to Learn articles that exist", () => {
    for (const p of parsed) {
      for (const m of p.fm!.body.matchAll(/\]\(([a-z0-9-]+)\)/g)) {
        expect(learnSlugs.has(m[1] ?? ""), `${p.file} -> ${m[1]}`).toBe(true);
      }
    }
  });
});
