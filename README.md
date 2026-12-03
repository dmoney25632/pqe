# pqe: get ready for post-quantum cryptography

Quantum computers will break RSA and elliptic-curve cryptography, which protect almost everything online today. Data recorded now can be decrypted later ("harvest now, decrypt later"), and NIST plans to deprecate these algorithms by 2030 and disallow them by 2035.

**pqe** is a free, open-source toolkit that helps you find out where you're exposed and fix it:

| | What it does | Who it's for |
|---|---|---|
| 🌐 **Website checker** | Type any domain and see whether it uses post-quantum (hybrid ML-KEM) key exchange, plus TLS and certificate health | Everyone |
| 🤖 **Add to your AI** | An MCP server and an Agent Skill, so Claude, Cursor, VS Code, Codex, ChatGPT and others can scan your codebase, explain each finding and propose fixes | Developers |
| 🔎 **CLI scanner** | `npx pqe scan .` finds quantum-vulnerable crypto across 12+ languages, configs, keys and dependencies, and outputs a CBOM (CycloneDX 1.6) and SARIF for CI | Developers, security teams |
| 📚 **Learn** | In-depth, plain-English guides on how encryption works, what quantum computers change, and how to migrate | Everyone |

## Quick start

```bash
# Scan a codebase (runs locally, nothing leaves your machine)
npx pqe scan .

# Check a website
npx pqe check example.com

# Add to Claude Code
claude mcp add pqe -- npx -y pqe mcp
```

Setup for every other AI client is in [packages/cli/README.md](packages/cli/README.md) and on the website's Install page.

## Repository layout

```
packages/core     Scanner engine, TLS checker, knowledge base, shared MCP tools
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
npm test             # core + cli tests
npm run build        # core typecheck, CLI bundle, website build
npm run scan -- ./fixtures/vulnerable-app
npm run dev -w @pqe/web
```

## Accuracy

A security tool must be trustworthy. Detection is rule-based and deterministic, so the same code always gives the same result. It is tested against a labelled corpus (`fixtures/`) for full recall on known-vulnerable code and zero false alarms on clean code. AI agents use pqe's findings to explain and fix issues; they don't decide on their own what is vulnerable. If you find a false positive or a miss, please open an issue with a minimal example.

## License

Apache-2.0
