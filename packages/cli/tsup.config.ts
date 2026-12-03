import { cp, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "tsup";

const here = dirname(fileURLToPath(import.meta.url));
const learnSrc = join(here, "..", "..", "content", "learn");
const learnDest = join(here, "dist", "learn");

// @pqe/core (and the small libraries it uses) are bundled in so the published `pqe` package is
// self-contained. The MCP SDK, zod and picocolors stay external: they are `pqe` dependencies.
export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  target: "node20",
  platform: "node",
  clean: true,
  banner: { js: "#!/usr/bin/env node" },
  noExternal: ["@pqe/core", "ignore", /^@noble\//],
  // Ship the Learn articles next to the bundle: the loader in @pqe/core/mcp looks in dist/learn.
  async onSuccess() {
    try {
      const files = (await readdir(learnSrc)).filter((f) => f.endsWith(".md"));
      if (!files.length) return;
      await cp(learnSrc, learnDest, { recursive: true, filter: (src) => !src.endsWith(".DS_Store") });
      console.log(`Copied ${files.length} Learn article(s) to dist/learn`);
    } catch {
      console.warn("content/learn not found; the CLI will link to the website for Learn articles");
    }
  },
});
