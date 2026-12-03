import { describe, expect, it } from "vitest";
import { getToolList, summarize } from "@/lib/mcp-tools";
import { resolveSiteUrl } from "@/lib/site-url";

describe("resolveSiteUrl", () => {
  it("prefers NEXT_PUBLIC_SITE_URL, then Vercel's production domain, then the deployment URL", () => {
    expect(resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: "https://example.org/", VERCEL_URL: "x.vercel.app" })).toBe("https://example.org");
    expect(resolveSiteUrl({ VERCEL_PROJECT_PRODUCTION_URL: "pqe.vercel.app", VERCEL_URL: "pqe-abc.vercel.app" })).toBe(
      "https://pqe.vercel.app",
    );
    expect(resolveSiteUrl({ VERCEL_URL: "pqe-abc.vercel.app" })).toBe("https://pqe-abc.vercel.app");
    expect(resolveSiteUrl({})).toBe("http://localhost:3000");
  });
});

describe("summarize", () => {
  it("does not stop at abbreviations", () => {
    expect(summarize("Explain an algorithm (e.g. RSA-2048, ML-KEM) and what replaces it. More text.")).toBe(
      "Explain an algorithm (e.g. RSA-2048, ML-KEM) and what replaces it.",
    );
    expect(summarize("Works with node.js, i.e. Node 20+. Second.")).toBe("Works with node.js, i.e. Node 20+.");
  });
  it("cuts long text at a word boundary with an ellipsis", () => {
    const out = summarize("word ".repeat(80));
    expect(out.length).toBeLessThanOrEqual(160);
    expect(out.endsWith("word…")).toBe(true);
  });
  it("every real tool summary is a complete sentence or ends with an ellipsis", async () => {
    const tools = await getToolList();
    expect(tools.length).toBeGreaterThan(3);
    for (const t of tools) {
      expect(t.description, t.name).toMatch(/[.!?…]$/);
      expect(t.description, t.name).not.toMatch(/\b(e\.g|i\.e)\.$/);
    }
  });
});
