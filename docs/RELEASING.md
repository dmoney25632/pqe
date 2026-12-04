# Releasing

`pqe` ships as one npm package, `pqe-cli` (`packages/cli`): the `pqe` command, the local MCP server
(`pqe mcp`) and a library (`import { scanFiles } from "pqe-cli"`). The GitHub Action runs it from npm.
Publishing to npm is free for public packages; anyone with an npm account can do it.

## First release (once)

The first publish has to come from your own machine, because npm only lets you set up automated
publishing for a package that already exists.

1. Create an account at <https://www.npmjs.com/signup> and turn on two-factor auth.
2. From the repo root:

   ```bash
   npm login
   npm ci && npm test && npm run build
   npm pack -w pqe-cli --dry-run    # check: dist/, README.md, LICENSE, package.json
   npm publish -w pqe-cli --access public
   ```

3. Set up automated publishing so later releases need no token: on npmjs.com open
   **pqe-cli → Settings → Trusted publishing**, add **GitHub Actions** with repository
   `dmoney25632/pqe` and workflow `release.yml`. Then in GitHub, **Settings → Secrets and
   variables → Actions → Variables**, add `NPM_TRUSTED_PUBLISHING` = `true`.
   (Alternative: add an npm granular access token as the secret `NPM_TOKEN`.)

Within an hour of the first publish, the website's Install page switches its `npx` instructions on.

## Every release after that

1. Bump the version in `packages/cli/package.json` (and its entry in `package-lock.json`), the `version`
   default in `action.yml`, `VERSION` in `packages/core/src/version.ts`, and both versions in
   `server.json`. They must all match: `node scripts/check-package.mjs` (also run by CI and the release)
   fails if they don't.
2. Move the CHANGELOG's Unreleased entries under the new version.
3. If the website moved to a new domain, update `DEFAULT_SITE_URL` in
   `packages/core/src/mcp/site.ts` and `server.json`.
4. Commit, push, and wait for CI to pass.
5. Publish a GitHub release with tag `vX.Y.Z` (Releases → Draft a new release, or
   `gh release create vX.Y.Z --target <full commit SHA> --notes-file <notes>`).

The **Release** workflow then runs three jobs, each with only the permissions it needs:

- **verify** (read-only): installs, typechecks, tests and builds; checks the package contents with
  `scripts/check-package.mjs`; packs the tarball and smoke-tests it exactly as users install it
  (version, scan, `--fail-on`, SARIF, `explain`, MCP).
- **publish** (npm OIDC only): publishes that same tarball with provenance (the npm page shows it was
  built from this repo). It checks out no code and installs nothing except a pinned npm. Skipped with a
  notice if the version is already on npm or no npm auth is set up.
- **tag** (repository write only): moves the `v0` tag so `uses: dmoney25632/pqe@v0` picks up the new
  Action. Prereleases don't move it.

A version with a hyphen (`0.2.0-beta.1`) is published under the `next` dist-tag instead of `latest`.
To re-run for an existing tag: Actions → Release → Run workflow.

### Publishing by hand instead

If trusted publishing isn't set up, publish from your machine after CI passes, then create the GitHub
release (the workflow sees the version on npm, skips publishing and still moves `v0`):

```bash
git pull && npm ci && npm test && npm run build
cp LICENSE packages/cli/LICENSE && node scripts/check-package.mjs
npm publish -w pqe-cli --access public
```

## After publishing

Update the official MCP Registry listing: bump the versions in `server.json`, then
`mcp-publisher publish` (see docs/LAUNCH.md).
