import { defineConfig } from "tsup";
// @pqe/core is bundled in so the published `pqe` package is self-contained.
export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  target: "node20",
  platform: "node",
  clean: true,
  banner: { js: "#!/usr/bin/env node" },
  noExternal: ["@pqe/core"],
});
