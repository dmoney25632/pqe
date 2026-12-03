import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.join(__dirname, "src"),
      // `server-only` throws outside a React Server Components bundle; it's a no-op for tests.
      "server-only": path.join(__dirname, "test/server-only-stub.ts"),
    },
  },
  test: { include: ["test/**/*.test.ts"] },
});
