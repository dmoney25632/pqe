# Releasing the CLI to npm

```bash
npm run build -w pqe && npm publish -w pqe --access public
```

Before publishing:

1. Bump `version` in `packages/cli/package.json` (and `VERSION` in `packages/core` if it is reported by the CLI/MCP server).
2. If the website has moved to a new domain, update `DEFAULT_SITE_URL` in `packages/core/src/mcp/site.ts`: the CLI
   prints links to it (users can override with `PQE_SITE_URL`).
3. `npm test && npm run build`.
4. `npm pack -w pqe --dry-run` and check that only `dist/` (including `dist/learn/*.md`), `README.md` and
   `package.json` ship.
5. Test the tarball: `npm pack -w pqe` then, in an empty folder,
   `npx -y /path/to/pqe-<version>.tgz scan .` and `npx -y /path/to/pqe-<version>.tgz mcp` (Ctrl-C to exit).

6. Tag the release (`git tag v<version> && git push --tags`) and move the CHANGELOG entry from Unreleased.

Once `pqe` is on npm, the website's Install page switches its local (`npx`) instructions on by itself within an
hour, and the GitHub Action can run it.
