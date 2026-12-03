# pqe

**Find quantum-vulnerable cryptography in your code, check any website for post-quantum TLS, and let your AI assistant fix it.**

Quantum computers will break RSA, elliptic-curve crypto (ECDSA, ECDH, Ed25519, X25519) and Diffie-Hellman.
Traffic recorded today can be decrypted later ("harvest now, decrypt later"), so key exchange needs to move
to post-quantum algorithms (ML-KEM, ML-DSA) now. `pqe` shows you where you stand and what to change:

- **`pqe scan`**: finds RSA/ECC/DH and already-weak crypto (MD5, SHA-1, DES, RC4) across JS/TS, Python,
  Go, Java, Kotlin, C#, Rust, C/C++, PHP, Ruby, Swift, configs, dependencies and PEM files. Grades your
  readiness, explains every finding, and suggests the replacement.
- **`pqe check <domain>...`**: does a server support hybrid post-quantum TLS (X25519MLKEM768)? Check one host
  in detail, or a whole list with a summary table.
- **`pqe ssh <host>...`**: does an SSH server offer post-quantum key exchange (mlkem768x25519-sha256)? Prints the
  `sshd_config` fix.
- **`pqe mcp`**: an MCP server so Claude, Cursor, VS Code, Codex, Gemini and others can scan, explain,
  plan and propose fixes.
- **SARIF, CycloneDX CBOM, Markdown and JSON** outputs, and a GitHub Action for CI.
- **A typed library**: `import { scanFiles, checkDomain } from "pqe-cli"` (see [Use as a library](#use-as-a-library)).

Open source (Apache-2.0). Local scans never leave your machine. Website: **https://pqe-indol.vercel.app** ·
source, docs and Learn articles: **https://github.com/dmoney25632/pqe**. Requires Node.js 20+.

## 30-second quick start

```bash
npx -y pqe-cli scan                  # scan the current directory
npx -y pqe-cli check example.com     # check a website's TLS
npx -y pqe-cli ssh github.com        # check an SSH server's key exchange
npx -y pqe-cli explain rsa           # why RSA is at risk, and what replaces it
```

Add it to your AI assistant (Claude Code shown; others below), then ask *"Is this repo ready for post-quantum crypto?"*

```bash
claude mcp add pqe -- npx -y pqe-cli mcp
```

Or install it: `npm i -g pqe-cli` (then `pqe scan`), or `npm i -D pqe-cli` in a project (then `npx pqe-cli scan`).

## Add pqe to your AI

Every client runs the same local server: `npx -y pqe-cli mcp` (Node.js 20+). It reads files on your machine
only when the assistant calls `scan_path` or `generate_cbom`, and sends nothing anywhere.

### Claude Code

```bash
claude mcp add pqe -- npx -y pqe-cli mcp
# for every project: claude mcp add --scope user pqe -- npx -y pqe-cli mcp
```

### Claude Desktop

Settings → Developer → Edit Config (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "pqe": { "command": "npx", "args": ["-y", "pqe-cli", "mcp"] }
  }
}
```

Claude Desktop doesn't start in your project folder, so give it absolute paths ("scan /Users/me/code/api").

### Cursor

`.cursor/mcp.json` in your project (or `~/.cursor/mcp.json` for all projects):

```json
{
  "mcpServers": {
    "pqe": { "command": "npx", "args": ["-y", "pqe-cli", "mcp"] }
  }
}
```

### VS Code (GitHub Copilot agent mode)

`code --add-mcp '{"name":"pqe","type":"stdio","command":"npx","args":["-y","pqe-cli","mcp"]}'`, or `.vscode/mcp.json`. Note the `servers` key:

```json
{
  "servers": {
    "pqe": { "type": "stdio", "command": "npx", "args": ["-y", "pqe-cli", "mcp"] }
  }
}
```

### Devin Desktop (formerly Windsurf)

`~/.config/devin/mcp_config.json` (Windows: `%APPDATA%\devin\mcp_config.json`; per project: `.devin/mcp_config.json`;
older Windsurf releases: `~/.codeium/windsurf/mcp_config.json`):

```json
{
  "mcpServers": {
    "pqe": { "command": "npx", "args": ["-y", "pqe-cli", "mcp"] }
  }
}
```

### OpenAI Codex CLI

`codex mcp add pqe -- npx -y pqe-cli mcp`, or edit `~/.codex/config.toml`:

```toml
[mcp_servers.pqe]
command = "npx"
args = ["-y", "pqe-cli", "mcp"]
```

### Gemini CLI

`gemini mcp add --scope user pqe npx -- -y pqe mcp`, or edit `~/.gemini/settings.json` (or `.gemini/settings.json` in a project):

```json
{
  "mcpServers": {
    "pqe": { "command": "npx", "args": ["-y", "pqe-cli", "mcp"] }
  }
}
```

### ChatGPT, Claude.ai and other remote connectors

Use the hosted server at `https://pqe-indol.vercel.app/api/mcp` (Streamable HTTP, no sign-in); the
[Install page](https://pqe-indol.vercel.app/install) has copy-paste steps. You can also [deploy your own copy](https://github.com/dmoney25632/pqe#deploy-the-website-to-vercel).

- **Claude.ai**: Customize → Connectors → Add custom connector → paste the URL.
- **ChatGPT**: Settings → Apps → Advanced settings → turn on Developer mode (beta), then Create app → paste the URL, no authentication.

The hosted server can't see your disk: it offers `scan_code` (paste code), `check_domain`, `explain_algorithm`,
`get_migration_guide` and `pq_readiness_plan`. Code you paste is scanned in memory and not stored.

> **Windows:** if `npx` isn't found, use `"command": "cmd", "args": ["/c", "npx", "-y", "pqe-cli", "mcp"]`.

### Agent Skill

For Claude Code and other clients that support [Agent Skills](https://agentskills.io), the
`post-quantum-readiness` skill teaches the assistant a full audit workflow (scan → triage → explain → diffs →
plan → CBOM). Copy `skills/post-quantum-readiness` from the [repository](https://github.com/dmoney25632/pqe) into
`~/.claude/skills/` (or your project's `.claude/skills/`). For Claude.ai, zip that folder and upload it under
Customize → Skills.

### What the assistant gets

| Tool | What it does |
|---|---|
| `scan_path` | Scan a folder; compact summary with file:line, why and fix (or full JSON / CBOM / SARIF) |
| `scan_code` | Scan code passed as text |
| `check_domain` | Post-quantum TLS check of a host |
| `check_ssh` | Post-quantum SSH key exchange check of a server, with the `sshd_config` fix (local server only) |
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
  --exclude <glob>       Extra patterns to skip (repeatable); .gitignore and .pqeignore are always honoured
  --fail-on <sev>        Exit 1 if any unsuppressed finding is at least this severity
  --write-baseline[=file]  Accept all current findings into a baseline (default .pqe-baseline.json); exits 0
  --baseline[=file]      Hide findings listed in a baseline (.pqe-baseline.json is used automatically)
  --no-baseline          Ignore baseline files
  --show-suppressed      Also list suppressed findings, marked as suppressed
  --all                  Show every finding in the terminal

pqe check <domain|url>... [options]   TLS check; several hosts print a summary table
  --port <n>             TLS port (default 443, or the port in the URL)
  --timeout <ms>         Per-connection timeout (default 8000)
  -f, --file <path>      Hosts file: one host or URL per line, # comments ok ("-" = stdin)
  --concurrency <n>      Hosts checked at once (default 4, max 16)
  --fail-on-no-pq        Exit 1 if any host doesn't use PQ key exchange with a browser-like client
  --json                 JSON (an array when checking several hosts)

pqe ssh <host[:port]>... [options]   SSH key exchange check; same --file, --concurrency,
  --port 22, --timeout, --fail-on-no-pq and --json options, plus:
  --allow-private        Also check private/loopback addresses (internal servers, bastions)
pqe explain <algorithm> | --list
pqe guide <algorithm> [--lang python]
pqe learn [slug]
pqe mcp
pqe --version | --help
```

Exit codes: `0` success, `1` findings matched `--fail-on` (or `check`/`ssh` couldn't connect to a host, or a host
lacks post-quantum key exchange with `--fail-on-no-pq`), `2` usage or runtime error.
Colours turn off automatically when output isn't a terminal, or with `NO_COLOR=1` / `--no-color`.

### Checking many hosts, and SSH

```bash
pqe check example.com api.example.com cdn.example.com
pqe check --file hosts.txt --fail-on-no-pq      # CI: fail if any endpoint lacks PQ key exchange
pqe ssh github.com git.example.com:2222
pqe ssh --file servers.txt --json
```

With more than one host (or `--file`) you get one row per host (grade, PQ yes/partial/no, negotiated group, TLS
version, certificate key, days left) and a verdict such as "3 of 5 hosts use post-quantum key exchange". "partial"
means the server supports X25519MLKEM768 but picks a classical group for a browser-like client, so it doesn't count
as PQ for `--fail-on-no-pq`.

`pqe ssh` reads the server's identification string and its key exchange offer (SSH_MSG_KEXINIT), then hangs up: it
never logs in or completes a key exchange. It reports whether the server offers `mlkem768x25519-sha256` (OpenSSH 9.9+,
the default in 10.0) or `sntrup761x25519-sha512`, weak algorithms (SHA-1 Diffie-Hellman, `ssh-rsa`, DSA, CBC, MD5),
Terrapin exposure, and the `sshd_config` change that fixes it, usually just upgrading OpenSSH. Like `check`, it refuses
private, loopback and link-local addresses unless you pass `--allow-private`. To confirm a fix by hand:
`ssh -Q kex` (what your client supports) and `ssh -vv <host> 2>&1 | grep 'kex: algorithm'` (what a connection uses).

### Suppressing findings

Sometimes a finding is known and accepted for now (a partner API that only speaks RSA, a vendor SDK you can't change).
pqe gives you three ways to say so, and never hides anything silently: suppressed findings are left out of `--fail-on`
and the findings list, but still count in the grade (accepting a risk doesn't remove it), and every report says "N findings suppressed (M inline, K baseline)", SARIF keeps them as
suppressed results, and the CBOM still lists all crypto.

- **Inline comment.** Put `pqe-ignore` in a comment on the finding's line, or alone on the line directly above it.
  Any comment style works (`//`, `#`, `/* */`, `--`, `;`, `<!-- -->`). Add a reason, and optionally limit it to a
  rule or algorithm:

  ```js
  const key = generateKeyPairSync("rsa", opts); // pqe-ignore: legacy partner API, tracked in JIRA-12
  // pqe-ignore[rsa] partner API only accepts RSA-OAEP until 2027
  const wrapped = publicEncrypt(partnerKey, sessionKey);
  ```

  The filter in `[...]` (comma-separated) matches an algorithm id (`rsa`, `ecdh`), an algorithm family, a rule id
  (`js.crypto.generateKeyPair.rsa`) or a rule-id prefix (`js.crypto`). A filter that doesn't match leaves the finding open.
- **`.pqeignore`** at the scan root: gitignore-syntax paths pqe never scans (generated code, third-party copies).
  Merged with `--exclude`.
- **Baseline file** (`.pqe-baseline.json`): accept everything that exists today, fail only on what's new. See below.

## Using pqe in CI

`--fail-on <severity>` makes `pqe scan` exit 1 when any open finding is at least that severity, so a CI job fails.
On an existing codebase that usually fails on day one, and keeps failing on legacy crypto you can't change yet.
The fix is a baseline:

1. Run once, locally: `npx -y pqe-cli scan --write-baseline`. This writes `.pqe-baseline.json` with a fingerprint of
   every current finding (rule, file and the normalised line of code, but no line numbers, so it survives code
   moving around in the file). Optionally add a `"reason"` to entries.
2. Commit `.pqe-baseline.json`.
3. In CI run `npx -y pqe-cli scan --fail-on high`. The baseline is picked up automatically (or pass `--baseline <file>`),
   so the build fails only on **new** findings. Baselined ones are counted and shown as suppressed in code scanning.
4. As you migrate, re-run `--write-baseline` to drop fixed entries (reasons for remaining entries are kept).

For a one-off acceptance in new code, prefer an inline `pqe-ignore: <reason>` comment next to the code, so the
decision is reviewed with it. `--show-suppressed` lists everything that was accepted, with its reason.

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
      - uses: dmoney25632/pqe@v0
        with:
          fail-on: high        # optional; omit to report without failing
          # baseline: .pqe-baseline.json   # the default; used only if the file exists ('' to disable)
```

Findings show up in the repository's **Security → Code scanning** tab and as PR annotations.

### Any CI

```bash
npx -y pqe-cli scan --sarif -o pqe.sarif --fail-on high   # uses .pqe-baseline.json if committed
npx -y pqe-cli scan --cbom -o cbom.json --no-tests    # keep a crypto inventory per release
```

## Use as a library

`npm i pqe-cli` also gives you a typed ESM API (Node.js 20+; TypeScript types included). Importing it never runs the CLI.

```ts
import { writeFile } from "node:fs/promises";
import { scan, scanFiles, toSARIF, checkDomain, getAlgorithm } from "pqe-cli";

// Scan a directory on disk (honours .gitignore and .pqeignore, like `pqe scan`)
const result = await scan({ root: "./src", includeTests: false, minSeverity: "medium" });
console.log(result.summary.grade, result.summary.headline);
for (const f of result.findings) {
  console.log(`${f.file}:${f.line}  ${f.severity}  ${f.title}  -> ${f.remediation.summary}`);
}

// Or scan code you already have in memory (no filesystem access)
const snippet = scanFiles([
  { path: "keys.js", content: `crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });` },
]);
console.log(snippet.findings[0]?.algorithmId); // "rsa"

// SARIF 2.1.0 for code scanning (toCBOM and toMarkdown work the same way)
await writeFile("pqe.sarif", JSON.stringify(toSARIF(result), null, 2));

// Does a website negotiate post-quantum TLS? (public hosts only; errors are in the result, not thrown)
const site = await checkDomain("example.com");
console.log(site.grade, site.pq.x25519mlkem768, site.pq.negotiatedGroup, site.headline);

console.log(getAlgorithm("rsa")?.whyAtRisk);
```

What's exported:

| Area | Exports |
|---|---|
| Scanning | `scan(options)`, `scanFiles(files, options?)` |
| Reports | `toSARIF`, `toCBOM` (CycloneDX 1.6), `toMarkdown`, `allFindings`, `suppressedLine` |
| Suppressions | `createBaseline`, `parseBaseline`, `BaselineError`, `BASELINE_FILE`, `IGNORE_FILE` |
| Network checks | `checkDomain(host, { port, timeoutMs })`, `checkSsh(host, { port, timeoutMs, allowPrivate })`, `parseSshTarget`, `HostInputError`, `RECOMMENDED_KEX`, `SSHD_KEX_LINE` |
| Knowledge base | `ALGORITHMS`, `getAlgorithm`, `MIGRATION_GUIDES`, `getMigrationGuide`, `findMigrationGuides` |
| MCP | `registerPqeTools(server, options)`: add pqe's tools, resources and prompt to your own `McpServer` |
| Other | `VERSION`, and types such as `ScanResult`, `Finding`, `ScanOptions`, `DomainCheckResult`, `SshCheckResult`, `Algorithm`, `MigrationGuide` |

Embedding the MCP tools in your own server:

```ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerPqeTools, VERSION } from "pqe-cli";

const server = new McpServer({ name: "my-server", version: VERSION });
registerPqeTools(server, { allowFilesystem: true }); // false: only tools that take code/hosts as input
await server.connect(new StdioServerTransport());
```

The CLI's exit codes and output formats are stable; the library API follows semver from 1.0, and may still change
in 0.x minor releases.

## Privacy

- `pqe scan` and `pqe mcp` run entirely on your machine. No telemetry; code never leaves it.
- `pqe check` connects only to the host you name.
- `npx` downloads the package from npm; after that, scans work offline.
- The hosted MCP server (`/api/mcp` on the website) scans pasted code in memory and does not store it.

## License

Apache-2.0
