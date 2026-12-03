# pqe

**Find quantum-vulnerable cryptography in your code, check any website for post-quantum TLS, and let your AI assistant fix it.**

Quantum computers will break RSA, elliptic-curve crypto (ECDSA, ECDH, Ed25519, X25519) and Diffie-Hellman.
Traffic recorded today can be decrypted later ("harvest now, decrypt later"), so key exchange needs to move
to post-quantum algorithms (ML-KEM, ML-DSA) now. `pqe` shows you where you stand and what to change:

- **`pqe scan`**: finds RSA/ECC/DH and already-weak crypto (MD5, SHA-1, DES, RC4) across JS/TS, Python,
  Go, Java, Kotlin, C#, Rust, C/C++, PHP, Ruby, Swift, configs, dependencies and PEM files. Grades your
  readiness, explains every finding, and suggests the replacement.
- **`pqe check <domain>`**: does a server support hybrid post-quantum TLS (X25519MLKEM768)?
- **`pqe mcp`**: an MCP server so Claude, Cursor, VS Code, Codex, Gemini and others can scan, explain,
  plan and propose fixes.
- **SARIF, CycloneDX CBOM, Markdown and JSON** outputs, and a GitHub Action for CI.

Open source (Apache-2.0). Local scans never leave your machine. Source, docs and Learn articles: **https://github.com/dmoney25632/pqe** (the website's domain is still to be decided).

## 30-second quick start

```bash
npx -y pqe scan                  # scan the current directory
npx -y pqe check example.com     # check a website's TLS
npx -y pqe explain rsa           # why RSA is at risk, and what replaces it
```

Add it to your AI assistant (Claude Code shown; others below), then ask *"Is this repo ready for post-quantum crypto?"*

```bash
claude mcp add pqe -- npx -y pqe mcp
```

### Before the npm release: run from source

`pqe` isn't published to npm yet, so `npx -y pqe …` won't resolve until the first release. Until then, build it
from a clone (Node.js 20+):

```bash
git clone https://github.com/dmoney25632/pqe && cd pqe && npm install && npm run build -w pqe
node packages/cli/dist/index.js scan .
```

and wherever this README says `npx -y pqe mcp`, use `node /absolute/path/to/pqe/packages/cli/dist/index.js mcp`:

```bash
claude mcp add pqe -- node /absolute/path/to/pqe/packages/cli/dist/index.js mcp
```

```json
{
  "mcpServers": {
    "pqe": { "command": "node", "args": ["/absolute/path/to/pqe/packages/cli/dist/index.js", "mcp"] }
  }
}
```

## Add pqe to your AI

Every client runs the same local server: `npx -y pqe mcp` (Node.js 20+). It reads files on your machine
only when the assistant calls `scan_path` or `generate_cbom`, and sends nothing anywhere.

### Claude Code

```bash
claude mcp add pqe -- npx -y pqe mcp
# for every project: claude mcp add --scope user pqe -- npx -y pqe mcp
```

### Claude Desktop

Settings → Developer → Edit Config (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "pqe": { "command": "npx", "args": ["-y", "pqe", "mcp"] }
  }
}
```

Claude Desktop doesn't start in your project folder, so give it absolute paths ("scan /Users/me/code/api").

### Cursor

`.cursor/mcp.json` in your project (or `~/.cursor/mcp.json` for all projects):

```json
{
  "mcpServers": {
    "pqe": { "command": "npx", "args": ["-y", "pqe", "mcp"] }
  }
}
```

### VS Code (GitHub Copilot agent mode)

`code --add-mcp '{"name":"pqe","type":"stdio","command":"npx","args":["-y","pqe","mcp"]}'`, or `.vscode/mcp.json`. Note the `servers` key:

```json
{
  "servers": {
    "pqe": { "type": "stdio", "command": "npx", "args": ["-y", "pqe", "mcp"] }
  }
}
```

### Devin Desktop (formerly Windsurf)

`~/.config/devin/mcp_config.json` (Windows: `%APPDATA%\devin\mcp_config.json`; per project: `.devin/mcp_config.json`;
older Windsurf releases: `~/.codeium/windsurf/mcp_config.json`):

```json
{
  "mcpServers": {
    "pqe": { "command": "npx", "args": ["-y", "pqe", "mcp"] }
  }
}
```

### OpenAI Codex CLI

`codex mcp add pqe -- npx -y pqe mcp`, or edit `~/.codex/config.toml`:

```toml
[mcp_servers.pqe]
command = "npx"
args = ["-y", "pqe", "mcp"]
```

### Gemini CLI

`gemini mcp add --scope user pqe npx -- -y pqe mcp`, or edit `~/.gemini/settings.json` (or `.gemini/settings.json` in a project):

```json
{
  "mcpServers": {
    "pqe": { "command": "npx", "args": ["-y", "pqe", "mcp"] }
  }
}
```

### ChatGPT, Claude.ai and other remote connectors

Use the hosted server at `https://<website>/api/mcp` (Streamable HTTP, no sign-in). The exact URL is shown on the
website's Install page; the domain is still to be decided. You can also [deploy your own copy](https://github.com/dmoney25632/pqe#deploy-the-website-to-vercel).

- **Claude.ai**: Customize → Connectors → Add custom connector → paste the URL.
- **ChatGPT**: Settings → Apps → Advanced settings → turn on Developer mode (beta), then Create app → paste the URL, no authentication.

The hosted server can't see your disk: it offers `scan_code` (paste code), `check_domain`, `explain_algorithm`,
`get_migration_guide` and `pq_readiness_plan`. Code you paste is scanned in memory and not stored.

> **Windows:** if `npx` isn't found, use `"command": "cmd", "args": ["/c", "npx", "-y", "pqe", "mcp"]`.

### Agent Skill

For Claude Code and other clients that support [Agent Skills](https://agentskills.io), the
`post-quantum-readiness` skill teaches the assistant a full audit workflow (scan → triage → explain → diffs →
plan → CBOM). Copy `skill/post-quantum-readiness` from the [repository](https://github.com/dmoney25632/pqe) into
`~/.claude/skills/` (or your project's `.claude/skills/`). For Claude.ai, zip that folder and upload it under
Customize → Skills.

### What the assistant gets

| Tool | What it does |
|---|---|
| `scan_path` | Scan a folder; compact summary with file:line, why and fix (or full JSON / CBOM / SARIF) |
| `scan_code` | Scan code passed as text |
| `check_domain` | Post-quantum TLS check of a host |
| `explain_algorithm` | Plain-English explanation of any algorithm ("RSA-2048", "Kyber", "ECDSA P-256") |
| `get_migration_guide` | Before/after code for a language and library |
| `pq_readiness_plan` | Prioritised plan: key exchange first, with the reasoning |
| `generate_cbom` | CycloneDX 1.6 crypto bill of materials, optionally written to a file |

Plus resources (`pqe://learn/{slug}` articles, `pqe://algorithms`) and a `pq-audit` prompt.

## CLI usage

```text
pqe scan [path]          Scan code (default: .)
  --json | --sarif | --cbom | --md     Output format (default: terminal report)
  -o, --output <file>    Write to a file (format inferred from .sarif / .cdx.json / .md / .json)
  --min-severity <sev>   critical | high | medium | low | info
  --no-tests             Skip tests, fixtures, examples, vendored code
  --exclude <glob>       Extra patterns to skip (repeatable); .gitignore is always honoured
  --fail-on <sev>        Exit 1 if any finding is at least this severity
  --all                  Show every finding in the terminal

pqe check <domain|url> [--port 443] [--json]
pqe explain <algorithm> | --list
pqe guide <algorithm> [--lang python]
pqe learn [slug]
pqe mcp
pqe --version | --help
```

Exit codes: `0` success, `1` findings matched `--fail-on` (or `check` couldn't connect), `2` usage or runtime error.
Colours turn off automatically when output isn't a terminal, or with `NO_COLOR=1` / `--no-color`.

## CI

### GitHub Action

```yaml
name: pqe
on: [push, pull_request]
permissions:
  contents: read
  security-events: write   # to upload SARIF to code scanning
jobs:
  pqe:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: dmoney25632/pqe@main  # this repository's action.yml
        with:
          fail-on: high        # optional; omit to report without failing
```

Findings show up in the repository's **Security → Code scanning** tab and as PR annotations.

### Any CI

```bash
npx -y pqe scan --sarif -o pqe.sarif --fail-on high
npx -y pqe scan --cbom -o cbom.json --no-tests    # keep a crypto inventory per release
```

## Privacy

- `pqe scan` and `pqe mcp` run entirely on your machine. No telemetry; code never leaves it.
- `pqe check` connects only to the host you name.
- `npx` downloads the package from npm; after that, scans work offline.
- The hosted MCP server (`/api/mcp` on the website) scans pasted code in memory and does not store it.

## License

Apache-2.0
