import { chmod, cp, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "tsup";

const here = dirname(fileURLToPath(import.meta.url));
const learnSrc = join(here, "..", "..", "content", "learn");
const learnDest = join(here, "dist", "learn");
const cliOut = join(here, "dist", "index.js");
const SHEBANG = "#!/usr/bin/env node\n";

// Two entries share one build so @pqe/core lands in a shared chunk instead of being bundled twice:
//   src/index.ts -> dist/index.js  the CLI (`bin`), gets the shebang below
//   src/lib.ts   -> dist/lib.js    the library (`import ... from "pqe-cli"`), with dist/lib.d.ts
// @pqe/core (and the small libraries it uses) are bundled in so the published `pqe-cli` package is
// self-contained. The MCP SDK, zod and picocolors stay external: they are `pqe` dependencies.
export default defineConfig({
  entry: { index: "src/index.ts", lib: "src/lib.ts" },
  format: ["esm"],
  target: "node20",
  platform: "node",
  clean: true,
  splitting: true,
  noExternal: ["@pqe/core", "ignore", /^@noble\//],
  // Types for the library only. @pqe/core is private, so its types are inlined (resolve) rather
  // than left as `import ... from "@pqe/core"`, which consumers could not resolve.
  dts: {
    entry: { lib: "src/lib.ts" },
    resolve: [/^@pqe\/core/],
    // Point @pqe/core at its sources (not the node_modules symlink) so the declaration bundler
    // treats them as part of this program and inlines them.
    compilerOptions: {
      baseUrl: ".",
      paths: { "@pqe/core": ["../core/src/index.ts"], "@pqe/core/*": ["../core/src/*/index.ts"] },
    },
  },
  async onSuccess() {
    // The shebang goes on the CLI only (a tsup `banner` would put it on every chunk).
    const cli = await readFile(cliOut, "utf8");
    if (!cli.startsWith("#!")) await writeFile(cliOut, SHEBANG + cli);
    await chmod(cliOut, 0o755);
    // Ship the Learn articles next to the bundle: the loader in @pqe/core/mcp looks in dist/learn.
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
