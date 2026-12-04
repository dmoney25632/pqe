#!/usr/bin/env node
/**
 * Checks exactly what `npm publish` would ship for pqe-cli, before it ships. Run after building:
 *   npm run build -w @pqe/core && npm run build -w pqe-cli && node scripts/check-package.mjs
 *
 * Fails if the package contains anything other than the built CLI, its type definitions, the Learn
 * articles, README, LICENSE and package.json; if it is unexpectedly large; if any file contains a
 * local path, a credential-looking string or a source map; or if the versions that must match don't.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const cliDir = join(root, "packages/cli");
const problems = [];

const pack = JSON.parse(
  execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { cwd: cliDir, encoding: "utf8" }),
)[0];

const ALLOWED = [/^package\.json$/, /^README\.md$/, /^LICENSE$/, /^dist\/[\w-]+\.js$/, /^dist\/[\w-]+\.d\.ts$/, /^dist\/learn\/[\w-]+\.md$/];
const REQUIRED = ["package.json", "README.md", "LICENSE", "dist/index.js", "dist/lib.js", "dist/lib.d.ts"];
const SECRETS = [
  [/\/Users\/(?!me\/)[a-z]|\/home\/runner\b|[A-Z]:\\Users\\/, "a local file path"],
  [/postgres(?:ql)?:\/\/[^\s"'`@/]+:[^\s"'`@/]+@/, "a database URL with a password"],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{40,}/, "a GitHub token"],
  [/\bnpm_[A-Za-z0-9]{36}\b/, "an npm token"],
  [/\bsk-(?:ant-)?[A-Za-z0-9_-]{32,}/, "an API key"],
  [/\bAKIA[0-9A-Z]{16}\b/, "an AWS access key"],
  [/sourceMappingURL=/, "a source map reference"],
];

const paths = pack.files.map((f) => f.path);
for (const p of paths) if (!ALLOWED.some((re) => re.test(p))) problems.push(`unexpected file in package: ${p}`);
for (const p of REQUIRED) if (!paths.includes(p)) problems.push(`missing from package: ${p}`);
if (pack.unpackedSize > 3_000_000) problems.push(`package is ${pack.unpackedSize} bytes unpacked (limit 3 MB)`);

for (const p of paths) {
  const text = readFileSync(join(cliDir, p), "utf8");
  for (const [re, what] of SECRETS) {
    const m = re.exec(text);
    if (m) problems.push(`${p} contains ${what}: "${m[0].slice(0, 24)}…"`);
  }
}

const pkg = JSON.parse(readFileSync(join(cliDir, "package.json"), "utf8"));
const actionDefault = /^  version:\n(?:    .*\n)*?    default: "([^"]+)"/m.exec(readFileSync(join(root, "action.yml"), "utf8"))?.[1];
const coreVersion = /VERSION\s*=\s*"([^"]+)"/.exec(readFileSync(join(root, "packages/core/src/version.ts"), "utf8"))?.[1];
const server = JSON.parse(readFileSync(join(root, "server.json"), "utf8"));
const versions = {
  "packages/cli/package.json": pkg.version,
  "action.yml version default": actionDefault,
  "packages/core/src/version.ts": coreVersion,
  "server.json version": server.version,
  "server.json package version": server.packages?.find((x) => x.identifier === pkg.name)?.version,
};
for (const [where, v] of Object.entries(versions)) if (v !== pkg.version) problems.push(`${where} is ${v}, expected ${pkg.version}`);
if (pkg.name !== "pqe-cli") problems.push(`package name is ${pkg.name}`);
if (Object.keys(pkg.dependencies ?? {}).some((d) => d.startsWith("@pqe/"))) problems.push("a workspace package is a runtime dependency");

if (problems.length) {
  console.error(`pqe-cli@${pkg.version}: package check failed`);
  for (const p of problems) console.error(`  ✗ ${p}`);
  process.exit(1);
}
console.log(`pqe-cli@${pkg.version}: ${paths.length} files, ${(pack.size / 1024).toFixed(0)} KB packed, versions match, no secrets or local paths`);
