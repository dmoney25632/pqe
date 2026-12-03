# Contributing to pqe

Thanks for helping. pqe is a security tool, so the bar is simple: **every result it gives must be correct and
reproducible.** Small, well-tested changes are the easiest to review and the most welcome.

Good first contributions:

- A **false positive or a missed finding**, reported with a minimal snippet (or fixed with a fixture, see below).
- A **new scanner rule** for a library or API pqe doesn't recognise yet.
- A **migration guide** for a language, library or server that isn't covered.
- Corrections to the **Learn** articles, with a source.

If you're planning something bigger (a new language, a new output format, a new MCP tool), please open an issue
first so we can agree on the approach before you write the code.

## Development setup

You need **Node.js 20 or later** (CI uses Node 22) and npm. This is an npm-workspaces monorepo.

```bash
git clone https://github.com/dmoney25632/pqe && cd pqe
npm install

npm test                    # core, CLI and website tests (vitest)
npm run typecheck           # tsc in every workspace
npm run build               # core typecheck, CLI bundle (tsup), website build (next build)

npm run scan -- ./fixtures/vulnerable-app   # run the CLI from source, no build needed
npm run dev -w @pqe/web                     # website at http://localhost:3000
```

Useful variations:

```bash
npm test -w @pqe/core                                   # one workspace
npx vitest run test/scanner/corpus.test.ts              # one file (run from packages/core)
PQE_LIVE=1 npx vitest run test/tls/live.test.ts         # live TLS checks against real sites (packages/core)
```

The live TLS tests are skipped unless `PQE_LIVE=1` is set, so `npm test` never touches the network. The MCP
end-to-end test in `packages/cli/test/mcp-e2e.test.ts` drives the **built** CLI and is skipped until
`npm run build -w pqe-cli` has produced `packages/cli/dist/index.js`. The website's zip test shells out to `unzip`.

## Repository layout

```
packages/core            Scanner engine, TLS and SSH checkers, knowledge base, shared MCP tools
  src/scanner/           Engine, comment stripping, severity, suppressions
  src/scanner/rules/     Detection rules, one file per language family
  src/scanner/algorithms.ts  Algorithm ids the scanner can emit
  src/knowledge/         Algorithm explanations (algorithms.ts) and migration guides (guides/)
  src/tls, src/ssh       Website (TLS ClientHello) and SSH KEXINIT checkers
  src/mcp/               MCP tools shared by the local and hosted servers
  src/report/            JSON, SARIF, CycloneDX CBOM and Markdown output
packages/cli             the `pqe-cli` npm package: CLI and local MCP server (stdio)
apps/web                 Next.js website: checker, paste-code scanner, Install, Learn, hosted MCP (/api/mcp)
skills/                  Agent Skill (post-quantum-readiness)
content/learn            Learn articles (Markdown), shared by the website, CLI and MCP servers
fixtures/                Labelled vulnerable and clean sample projects for scanner accuracy tests
action.yml               Composite GitHub Action
```

`@pqe/core` is consumed from source (its `exports` point at `src/*.ts`), so there is nothing to build before
running tests.

## Adding or changing a scanner rule

Rules live in `packages/core/src/scanner/rules/`, one file per language family (`javascript.ts`, `python.ts`,
`go.ts`, `jvm.ts`, `dotnet.ts`, `rust.ts`, `native.ts`, `scripting.ts`, plus `config.ts`, `deps.ts`, `keys.ts`
and `crosslang.ts`). Each rule is built with `rule({...})`; the fields are documented in `rules/types.ts`. A typical
rule has:

- an `id` such as `go.rsa.GenerateKey`,
- the `languages` it applies to,
- a global regex `pattern`, with `hints` (cheap substrings that must appear in the file first) and usually a
  `fileRequires` regex (for example, the import of the library) to avoid matching look-alikes,
- either a fixed `algorithm` id or a `resolve(ctx)` function that inspects the match (arguments, key sizes,
  constants resolved elsewhere in the file) and returns one or more picks, or `null` to discard the match.

Rules run on comment-stripped text, and matches inside string literals are ignored unless the rule sets
`inStrings`. If you need a new algorithm id, add it to `src/scanner/algorithms.ts` **and** give it an entry in
`src/knowledge/algorithms.ts`; a knowledge test fails if the scanner can emit an id the knowledge base doesn't
explain.

### Every rule needs a labelled positive fixture

Scanner accuracy is enforced by `packages/core/test/scanner/corpus.test.ts` against two sample projects:

**`fixtures/vulnerable-app/`** contains code that must be reported. Mark each expected finding in the fixture file
itself, on the line where it should be reported:

```go
return rsa.GenerateKey(rand.Reader, rsaBits) // pqe-expect: rsa@high
```

or on the line above it, for files where a trailing comment doesn't fit:

```
# pqe-expect-next-line: tls-legacy@critical
```

The format is `algorithmId@minSeverity`; several tokens can be separated by spaces. Then add the same entry
(`file`, 1-based `line`, `algorithmId`, `minSeverity`) to `fixtures/vulnerable-app/EXPECTED.json`. There is no
generator script in the repo, so edit `EXPECTED.json` by hand. Findings in files that can't carry a comment
(manifests, key and certificate files) are listed in `EXPECTED.json` only. The test checks that:

- **Recall is 100%:** every entry in `EXPECTED.json` is reported at that file, line and algorithm, with at least
  the minimum severity.
- **No unlabelled findings:** every non-`info` finding in `vulnerable-app` is listed in `EXPECTED.json`. If your rule
  also fires on existing fixture lines, that is either a real finding (label it) or a false positive (fix the rule).
- **Markers and manifest agree:** every `pqe-expect` marker has a matching `EXPECTED.json` entry.
- Paths in `mustNotReport` (`.gitignore`d files, `node_modules/`) stay unreported.

**`fixtures/clean-app/`** is a post-quantum-ready project, including Markdown and text that *talk about* RSA. It must
produce **zero actionable (non-`info`) findings** and grade A with a score of 100. If your rule targets something
that has a safe look-alike (a post-quantum API, a hybrid group name, a doc comment), add that safe variant to
`clean-app` too.

Other tests that apply to every rule:

- `test/scanner/precision.test.ts`: crypto mentioned only in comments, docs or look-alike identifiers is not a
  finding. Add a case here for any false positive you fix.
- `test/scanner/redos.test.ts`: every rule in `ALL_RULES` is timed on adversarial input built from its trigger
  words. Avoid nested quantifiers and unbounded backtracking in patterns.
- `test/scanner/review.test.ts`, `keysize.test.ts`, `suppress.test.ts`: severity, key-size handling and
  `pqe-ignore` suppressions. Use `scanFiles([{ path, content }])` for focused unit tests.

A good rule PR contains: the rule, a positive fixture line with its marker and `EXPECTED.json` entry, a clean
look-alike if there is one, and a short note on which real-world API or library it covers (with a link to its docs).

## Adding a migration guide

Guides live in `packages/core/src/knowledge/guides/`, grouped by platform (`node.ts`, `python.ts`, `go.ts`,
`java.ts`, `dotnet.ts`, `rust.ts`, `c.ts`, `jwt.ts`, `servers.ts`, `ssh.ts`, `patterns.ts`). Each is a
`MigrationGuide` (see `src/types.ts`):

```ts
{
  id: "go-tls-hybrid-kex",          // kebab-case, unique
  from: ["ecdh", "x25519"],         // algorithm ids it moves away from
  to: ["x25519mlkem768"],           // algorithm ids it moves to
  language: "go",
  library: "Go crypto/tls",
  title: "Go: ...",
  maturity: "ready",                // "ready" | "available-experimental" | "not-yet"
  body: `## Why ... ## Steps ... ## Before ... ## After ...`,
}
```

The body is Markdown inside a template literal, so escape backticks as `` \` ``. Follow the existing structure
(why, steps, before/after code, caveats), state minimum versions explicitly ("since Go 1.24", "OpenSSL 3.5+"), and
be honest about `maturity`. A new file must be added to `ALL_GUIDES` in `guides/index.ts`.
`test/knowledge/knowledge.test.ts` checks that ids are unique and kebab-case, that `from`/`to` reference real
algorithm ids, that the body is substantial and that code fences are balanced. The MCP tools pick a guide for a
finding automatically (`src/mcp/triage.ts`), so check that yours is chosen for the findings you expect.

## Adding or editing a Learn article

Learn articles are Markdown files in `content/learn/`. The file name is the slug (`/learn/<slug>` on the website,
`pqe://learn/<slug>` over MCP, `pqe learn <slug>` in the CLI). Each starts with simple front matter, single-line
`key: value` pairs only:

```markdown
---
title: "Hybrid cryptography: belt and braces"
description: "One or two sentences for the article list, search results and link previews."
order: 6
level: intermediate
---
```

`level` is `beginner`, `intermediate` or `advanced`, and `order` must be unique. The knowledge test also requires
a `> **Key takeaways**` block in the body, balanced code fences, and that relative links such as
`[Hybrid cryptography](hybrid-cryptography)` point at articles that exist. If algorithm entries should link to
the new article, add its slug to `LEARN_SLUGS` in `packages/core/src/knowledge/index.ts`.

Write for a smart reader who is new to cryptography: plain English first, detail after.

## Accuracy principles

- **Deterministic detection.** Rules are code and regexes, not models. The same input always gives the same
  findings, ids and order. AI clients explain and fix findings; they never decide what is vulnerable.
- **No silent changes in accuracy.** A rule change that moves a fixture result must update the fixture labels in
  the same PR, and the PR should say why.
- **Prefer missing to inventing.** If a pattern can't be matched reliably, lower its confidence or leave it out
  rather than risk false alarms that train people to ignore the tool.
- **Cite sources for facts.** Dates, deadlines, standard numbers, version numbers ("enabled by default since"),
  key and signature sizes and vendor support claims need a primary source in the PR description: NIST FIPS/SP/IR
  documents, IETF RFCs and drafts, vendor release notes or source code. Note the date you checked anything that can
  change, such as which sites or products support a feature.
- **Never ship real secrets.** Fixture keys and certificates must be throwaway test material.

## Commits and pull requests

- Branch from `main` and keep each PR focused on one change.
- Run `npm run typecheck`, `npm test` and `npm run build` before opening the PR; CI runs the same commands.
- Write commit messages in the imperative ("Add Kotlin BouncyCastle ECDH rule"), with a body explaining *why*
  when it isn't obvious.
- Update docs that describe behaviour you changed: `README.md`, `packages/cli/README.md`, the Install page
  (`apps/web`), the Agent Skill (`skills/`) and `CHANGELOG.md` (under **Unreleased**).
- Fill in the pull request template, including sources for factual claims.

By contributing you agree that your contributions are licensed under the [Apache License 2.0](LICENSE), and that
you'll follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Security issues

Please don't open public issues for vulnerabilities in pqe itself. See [SECURITY.md](SECURITY.md).
