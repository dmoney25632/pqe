# pqe: get ready for post-quantum cryptography

Quantum computers will break RSA and elliptic-curve cryptography, which protect almost everything online today. Data recorded now can be decrypted later ("harvest now, decrypt later"), and NIST IR 8547 deprecates these algorithms after 2030 and disallows them after 2035.

**pqe** is a free, open-source toolkit that helps you find out where you're exposed and fix it:

| | What it does | Who it's for |
|---|---|---|
| 🌐 **Website checker** | Type any domain and see whether it uses post-quantum (hybrid ML-KEM) key exchange, plus TLS and certificate health | Everyone |
| 🤖 **Add to your AI** | An MCP server and an Agent Skill, so Claude, Cursor, VS Code, Codex, ChatGPT and others can scan your codebase, explain each finding and propose fixes | Developers |
| 🔎 **CLI scanner** | `npx pqe scan .` finds quantum-vulnerable crypto across 12+ languages, configs, keys and dependencies, and outputs a CBOM (CycloneDX 1.6) and SARIF for CI | Developers, security teams |
| 📚 **Learn** | In-depth, plain-English guides on how encryption works, what quantum computers change, and how to migrate | Everyone |

## Quick start

**Add pqe to your AI in one step, nothing to install:** add `https://pqe-indol.vercel.app/api/mcp` as a connector
(Claude, ChatGPT) or remote MCP server (Claude Code, Cursor, VS Code, Codex, Gemini CLI, Devin). Exact steps for each
app, plus one-click buttons, are on the [Install page](https://pqe-indol.vercel.app/install).

```bash
claude mcp add --transport http pqe https://pqe-indol.vercel.app/api/mcp
```

The local server and CLI below also read whole folders on your machine:

```bash
# Scan a codebase (runs locally, nothing leaves your machine)
npx pqe scan .

# Gate CI on new findings only: accept today's once, commit .pqe-baseline.json
npx pqe scan --write-baseline && npx pqe scan --fail-on high

# Check a website (or several: npx pqe check a.com b.com, or --file hosts.txt)
npx pqe check example.com

# Check an SSH server's key exchange
npx pqe ssh github.com

# Add to Claude Code
claude mcp add pqe -- npx -y pqe mcp
```

**Website: https://pqe-indol.vercel.app.** Setup for every other AI client is on its [Install page](https://pqe-indol.vercel.app/install) and in [packages/cli/README.md](packages/cli/README.md).
Accepting known findings (`pqe-ignore: <reason>` comments, `.pqeignore`, baselines) is covered in
[Using pqe in CI](packages/cli/README.md#using-pqe-in-ci).
The hosted MCP server (for ChatGPT, Claude.ai and other clients that take a URL) is `https://pqe-indol.vercel.app/api/mcp`.

### Before the npm release: run from source

The `pqe` package isn't on npm yet, so `npx pqe …` won't work until the first release. Until then:

```bash
git clone https://github.com/dmoney25632/pqe && cd pqe && npm install && npm run build -w pqe
node packages/cli/dist/index.js scan .

# MCP: point your client at the built file instead of `npx -y pqe mcp`
claude mcp add pqe -- node /absolute/path/to/pqe/packages/cli/dist/index.js mcp
```

In JSON configs use `"command": "node", "args": ["/absolute/path/to/pqe/packages/cli/dist/index.js", "mcp"]`.

## Repository layout

```
packages/core     Scanner engine, TLS and SSH checkers, knowledge base, shared MCP tools
packages/cli      The `pqe` npm package: CLI and local MCP server
apps/web          The website (Next.js): checker, paste-code scanner, install guides, Learn, remote MCP
skill/            Agent Skill (post-quantum-readiness) for Claude and other skill-aware agents
content/learn     Learn articles (Markdown), shared by the website and the MCP server
fixtures/         Labelled vulnerable and clean sample projects used to test scanner accuracy
action.yml        GitHub Action for CI scanning
```

## Development

```bash
npm install
npm test             # core, cli and website tests
npm run build        # core typecheck, CLI bundle, website build
npm run scan -- ./fixtures/vulnerable-app
npm run dev -w @pqe/web
```

## Deploy the website to Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fdmoney25632%2Fpqe&root-directory=apps%2Fweb&project-name=pqe&repository-name=pqe)

(The button clones this repository, so it works once the repository is public.)

The website (`apps/web`) is a Next.js 15 app in an npm-workspaces monorepo. Project settings:

| Setting | Value |
|---|---|
| Framework Preset | Next.js |
| Root Directory | `apps/web` |
| Include files outside the root directory in the Build Step | **Enabled** (the app imports `packages/core` and reads `content/learn`) |
| Install Command | `cd ../.. && npm ci` (set in `apps/web/vercel.json`: installs all workspaces from the root lockfile) |
| Build Command | `next build` (`apps/web/vercel.json`; `@pqe/core` is compiled from source, nothing to prebuild) |
| Output Directory | default (`.next`) |
| Node.js Version | 20.x or later |

Function durations are set in the route files (`maxDuration`): `/api/check` 60 s, `/api/mcp` 60 s, `/api/scan` 30 s.
The Learn Markdown is traced into the functions that read it at runtime (`outputFileTracingIncludes` in
`apps/web/next.config.ts`), including the remote MCP server's `pqe://learn/...` resources.

Environment variables (all optional):

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | Public origin, e.g. `https://example.org`. Set it once you add a custom domain. Default: `https://$VERCEL_PROJECT_PRODUCTION_URL`, else `https://$VERCEL_URL`, else `http://localhost:3000`. Used for canonical URLs, the sitemap, the hosted MCP URL on the Install page and links in MCP tool output. Resolved at build time, so redeploy after changing it. |
| `TRUSTED_IP_HEADER` | Only if the app is **not** behind Vercel's edge: the header your proxy sets to the client IP (used for rate limiting). |
| `PQE_LEARN_DIR` | Absolute path to the Learn Markdown, if not at `<repo>/content/learn`. Not needed on Vercel. |

**Rate limits.** `/api/check`, `/api/scan` and `/api/mcp` have an in-memory rate limiter, but it is per
function instance, so on Vercel it is only a speed bump. In production add
[Vercel Firewall](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting) rate-limit rules for
`/api/check`, `/api/scan` and `/api/mcp` (for example by IP, 10/min for check, 30/min for scan, 60/min for MCP).

## Publishing the CLI to npm

```bash
npm run build -w pqe && npm publish -w pqe --access public
```

Before publishing:

1. Bump `version` in `packages/cli/package.json` (and `VERSION` in `packages/core` if it is reported by the CLI/MCP server).
2. Once the website has its final domain, set `DEFAULT_SITE_URL` in `packages/core/src/mcp/site.ts`: the CLI prints
   links to it (users can override with `PQE_SITE_URL`).
3. `npm test && npm run build`.
4. `npm pack -w pqe --dry-run` and check that only `dist/` (including `dist/learn/*.md`), `README.md` and
   `package.json` ship.
5. Test the tarball: `npm pack -w pqe` then, in an empty folder,
   `npx -y /path/to/pqe-<version>.tgz scan .` and `npx -y /path/to/pqe-<version>.tgz mcp` (Ctrl-C to exit).

## Accuracy

A security tool must be trustworthy. Detection is rule-based and deterministic, so the same code always gives the same result. It is tested against a labelled corpus (`fixtures/`) for full recall on known-vulnerable code and zero false alarms on clean code. AI agents use pqe's findings to explain and fix issues; they don't decide on their own what is vulnerable. If you find a false positive or a miss, please open an issue with a minimal example.

## License

Apache-2.0
