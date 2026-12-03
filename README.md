<div align="center">

<a href="https://pqe-indol.vercel.app"><img src=".github/assets/og-home.png" alt="pqe: get ready for post-quantum" width="820"></a>

<h3>Find the cryptography quantum computers will break, and fix it.</h3>

<p>A website checker, an AI connector, a code scanner and a plain-English guide to post-quantum cryptography.<br>Free, open source, no sign-up.</p>

<p>
  <a href="https://pqe-indol.vercel.app"><b>Website</b></a> ·
  <a href="https://pqe-indol.vercel.app/check"><b>Check a site</b></a> ·
  <a href="https://pqe-indol.vercel.app/install"><b>Add to your AI</b></a> ·
  <a href="https://pqe-indol.vercel.app/learn"><b>Learn</b></a> ·
  <a href="CONTRIBUTING.md"><b>Contribute</b></a>
</p>

<p>
  <a href="https://www.npmjs.com/package/pqe-cli"><img alt="npm: pqe-cli" src="https://img.shields.io/npm/v/pqe-cli?color=c0392b&label=npm%20pqe-cli"></a>
  <a href="https://github.com/dmoney25632/pqe/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/dmoney25632/pqe/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: Apache-2.0" src="https://img.shields.io/badge/license-Apache--2.0-3b4ba8"></a>
  <a href="https://pqe-indol.vercel.app/install"><img alt="MCP server: hosted and local" src="https://img.shields.io/badge/MCP-hosted%20%2B%20local-1f7a4d"></a>
  <a href="https://pqe-indol.vercel.app/learn/the-new-standards"><img alt="NIST FIPS 203, 204, 205" src="https://img.shields.io/badge/NIST-FIPS%20203%20%C2%B7%20204%20%C2%B7%20205-6b5b3e"></a>
  <a href="CONTRIBUTING.md"><img alt="PRs welcome" src="https://img.shields.io/badge/PRs-welcome-b4446c"></a>
</p>

</div>

---

## Why this matters now

RSA, elliptic curves and Diffie-Hellman protect almost everything online. A large quantum computer running Shor's
algorithm breaks all of them, at every key size. That computer doesn't exist yet, but anyone can **record encrypted
traffic today and decrypt it later** ("harvest now, decrypt later"). Anything that must stay secret for years is
already exposed.

The fixes exist. NIST published the post-quantum standards ML-KEM, ML-DSA and SLH-DSA in 2024, and current browsers
already use the hybrid key exchange X25519MLKEM768. NIST IR 8547 deprecates quantum-vulnerable algorithms after
2030 and disallows them after 2035. The hard part is finding every place your systems still use the old ones.
**pqe finds them and tells you exactly what to change.**

## What's inside

<table>
<tr>
<td width="50%" valign="top">

### 🌐 Website checker
Type a domain and see in seconds whether it uses post-quantum key exchange, with a grade, a plain-English verdict
and copy-paste fixes for nginx, Apache, Caddy, HAProxy, Node, Go, Java, Cloudflare, AWS, Google Cloud and Azure.

**[Check a site →](https://pqe-indol.vercel.app/check)**

</td>
<td width="50%" valign="top">

### 🤖 Add to your AI
An MCP server and an Agent Skill, so Claude, ChatGPT, Cursor, VS Code, Codex, Gemini CLI and Devin can scan your
code, explain each finding and write the migration. The hosted connector needs nothing installed.

**[Add it in one step →](https://pqe-indol.vercel.app/install)**

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 🔎 Scanner and CLI
Finds quantum-vulnerable and already-weak crypto across 13 languages, configs, keys, certificates and dependencies.
Exports SARIF and a CycloneDX 1.6 crypto bill of materials. Also checks websites and SSH servers in bulk.

**[Try it on a snippet →](https://pqe-indol.vercel.app/scan)**

</td>
<td width="50%" valign="top">

### 📚 Learn
Nine short, honest guides: what encryption actually does, what quantum computers change (and what they don't),
the new standards, hybrids, deadlines and a step-by-step migration playbook. Plus a guide to 68 algorithms.

**[Start reading →](https://pqe-indol.vercel.app/learn)**

</td>
</tr>
</table>

<p align="center">
  <img src=".github/assets/shot-check.jpg" alt="pqe website checker result for cloudflare.com: grade B, post-quantum key exchange yes" width="880">
</p>

## Add pqe to your AI

The fastest way works in any app that supports MCP connectors, with no install, account or key:

```text
https://pqe-indol.vercel.app/api/mcp
```

| App | How |
|---|---|
| **Claude** (web & desktop) | Customize → Connectors → Add custom connector → paste the URL |
| **ChatGPT** | Settings → Apps → Advanced settings → Developer mode → Create app → paste the URL, no authentication |
| **Claude Code** | `claude mcp add --transport http pqe https://pqe-indol.vercel.app/api/mcp` |
| **Cursor** · **VS Code** | One-click buttons on the [Install page](https://pqe-indol.vercel.app/install#cursor) |
| **Codex CLI** | `codex mcp add pqe --url https://pqe-indol.vercel.app/api/mcp` |
| **Gemini CLI** | `gemini mcp add --transport http pqe https://pqe-indol.vercel.app/api/mcp` |
| **Devin Desktop** (Windsurf) | Add `"pqe": { "serverUrl": "https://pqe-indol.vercel.app/api/mcp" }` to `mcpServers` in `mcp_config.json` |

Then just ask: *"Scan this repo for quantum-vulnerable crypto and propose fixes"*, *"Is our API domain using
post-quantum key exchange?"* or *"Make a migration plan for our Go services, most urgent first."*

<details>
<summary><b>Tools your AI gets</b></summary>

<br>

| Tool | What it does | Hosted | Local |
|---|---|:-:|:-:|
| `scan_code` | Scan code passed as text | ✓ | ✓ |
| `check_domain` | Post-quantum TLS check for any public site | ✓ | ✓ |
| `explain_algorithm` | What an algorithm is, its quantum risk, what replaces it | ✓ | ✓ |
| `get_migration_guide` | Before/after code for your language and library | ✓ | ✓ |
| `pq_readiness_plan` | A prioritised migration plan, key exchange first | ✓ | ✓ |
| `scan_path` | Scan a folder on your machine | | ✓ |
| `generate_cbom` | Write a CycloneDX 1.6 crypto bill of materials | | ✓ |
| `check_ssh` | Post-quantum key exchange check for an SSH server | | ✓ |

Plus every Learn article as an MCP resource (`pqe://learn/...`) and a `pq-audit` prompt. The local server
(`npx -y pqe-cli mcp`) can also read whole folders; it ships with the npm release.

</details>

<details>
<summary><b>Agent Skill</b>: a migration playbook for Claude and other agents</summary>

<br>

The [`post-quantum-readiness`](skills/post-quantum-readiness) skill teaches an agent the full workflow: inventory,
prioritise by harvest-now risk, migrate with staged rollouts, verify. It never claims something is quantum-safe
without evidence, and never "fixes" quantum risk by enlarging RSA keys.

- **Claude.ai / Desktop:** [download the zip](https://pqe-indol.vercel.app/downloads/post-quantum-readiness.zip),
  then Customize → Skills → Upload a skill.
- **Claude Code:**
  ```bash
  curl -fsSL https://pqe-indol.vercel.app/downloads/post-quantum-readiness.zip -o /tmp/pqe-skill.zip \
    && mkdir -p ~/.claude/skills && unzip -oq /tmp/pqe-skill.zip -d ~/.claude/skills
  ```
- **Other agents** (Cursor, Codex, Gemini CLI and more, via the [skills CLI](https://skills.sh)):
  `npx skills add dmoney25632/pqe`

</details>

## Scan your code

<p align="center">
  <img src=".github/assets/shot-scan.jpg" alt="pqe code scanner: grade D with RSA, ECDH and MD5 findings and their fixes" width="880">
</p>

Every finding says what was found, why it matters in your context and what to use instead, linked to a
language-specific migration guide with before/after code. Key exchange is ranked first because of harvest-now
risk, then signatures, then symmetric crypto and hashes.

```bash
npx pqe-cli scan .                                   # grade, what was found, top issues
npx pqe-cli scan . --details                         # every finding, with why and how to fix
npx pqe-cli scan --sarif -o pqe.sarif --fail-on high
npx pqe-cli scan --cbom -o cbom.json                 # CycloneDX 1.6 crypto bill of materials
npx pqe-cli explain rsa                              # what it is, why it's at risk, what replaces it
npx pqe-cli guide rsa --lang python                  # before/after migration code
```

Nothing leaves your machine. `.gitignore` is respected, and snippets never include key material.

**How accurate is it?** On 13 real open-source projects, about 99% of serious findings were real uses of the
flagged algorithm. It can still miss crypto that's built at runtime; see [docs/ACCURACY.md](docs/ACCURACY.md) for
every project, result and known gap.

<details>
<summary><b>Languages and formats</b></summary>

<br>

JavaScript, TypeScript, Python, Go, Java, Kotlin, C#, Rust, C, C++, PHP, Ruby and Swift; server, TLS and SSH
configs; PEM keys and certificates (key type, size and signature hash); and dependency manifests. Post-quantum and
hybrid use (ML-KEM, ML-DSA, X25519MLKEM768) is recognised and credited.

</details>

## Check websites and SSH servers

<p align="center">
  <img src=".github/assets/terminal.jpg" alt="pqe check across five hosts and pqe ssh github.com in a terminal" width="820">
</p>

```bash
npx pqe-cli check example.com                        # one site, full detail
npx pqe-cli check --file hosts.txt --fail-on-no-pq   # many hosts, a summary table, fail CI if any lacks PQ
npx pqe-cli ssh git.example.com                      # does your SSH server offer mlkem768x25519-sha256?
```

The checker sends a real TLS 1.3 ClientHello carrying an ML-KEM-768 key share, the way current browsers do, and
reports which group the server picks. The SSH check reads the server's key-exchange offer without logging in.

## Use it in CI

```yaml
# .github/workflows/pqe.yml
name: Post-quantum readiness
on: [push, pull_request]
permissions: { contents: read, security-events: write }
jobs:
  pqe:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: dmoney25632/pqe@v0
        with: { fail-on: high }
```

Findings appear inline in GitHub code scanning. Legacy crypto you can't change yet? Run
`npx pqe-cli scan --write-baseline` once and commit `.pqe-baseline.json`: CI then fails only on **new** findings.
Accept a single line with a `// pqe-ignore: <reason>` comment. Accepted findings are never hidden silently: they
stay in SARIF, the CBOM and the grade. More in [Using pqe in CI](packages/cli/README.md#using-pqe-in-ci).

## Learn

<p align="center">
  <img src=".github/assets/shot-learn.jpg" alt="pqe Learn: post-quantum cryptography in plain English" width="880">
</p>

| # | Article | Level |
|:-:|---|---|
| 1 | [What encryption actually does](https://pqe-indol.vercel.app/learn/what-is-encryption) | Beginner |
| 2 | [How public-key cryptography works](https://pqe-indol.vercel.app/learn/how-public-key-crypto-works) | Beginner |
| 3 | [What quantum computers change (and what they don't)](https://pqe-indol.vercel.app/learn/what-quantum-computers-change) | Beginner |
| 4 | [Harvest now, decrypt later](https://pqe-indol.vercel.app/learn/harvest-now-decrypt-later) | Intermediate |
| 5 | [The new standards: ML-KEM, ML-DSA, SLH-DSA and friends](https://pqe-indol.vercel.app/learn/the-new-standards) | Intermediate |
| 6 | [Hybrid cryptography: belt and braces](https://pqe-indol.vercel.app/learn/hybrid-cryptography) | Intermediate |
| 7 | [Deadlines and regulations](https://pqe-indol.vercel.app/learn/deadlines-and-regulations) | Intermediate |
| 8 | [Migration playbook](https://pqe-indol.vercel.app/learn/migration-playbook) | Advanced |
| 9 | [FAQ and myths](https://pqe-indol.vercel.app/learn/faq-and-myths) | Beginner |

The articles live in [`content/learn`](content/learn) as Markdown, shared by the website, the CLI (`pqe learn`) and
the MCP server.

## How it works

```mermaid
flowchart LR
  subgraph core["@pqe/core"]
    S["Scanner<br/>rule engine"]
    T["TLS + SSH<br/>checkers"]
    K["Knowledge base<br/>68 algorithms · 36 guides"]
    M["MCP tools"]
  end
  L[("Learn articles")] --> M
  S --> M
  T --> M
  K --> M
  M --> CLI["pqe CLI<br/>+ local MCP (stdio)"]
  M --> WEB["Website<br/>+ hosted MCP (/api/mcp)"]
  CLI --> GA["GitHub Action"]
  CLI --> AI1["Claude Code · Cursor · VS Code<br/>Codex · Gemini CLI"]
  WEB --> AI2["Claude · ChatGPT<br/>any MCP client"]
```

**Accuracy comes first.** Detection is rule-based and deterministic, so the same code always gives the same
result. AI agents use pqe's findings to explain and fix issues; they don't decide on their own what is
vulnerable. Every rule is tested against a labelled corpus in [`fixtures/`](fixtures): full recall on
known-vulnerable code, zero actionable findings on clean code, and ReDoS timing tests for every pattern. Facts
and dates in the knowledge base cite their sources. Found a false positive or a miss?
[Open an issue](https://github.com/dmoney25632/pqe/issues/new/choose) with a minimal example.

**Secure by design.** The hosted checker only connects to public addresses on standard TLS ports, so it can't be
used to probe private networks or scan ports. Pasted code is scanned in memory and never stored. Tool output marks
scanned code as untrusted, so hostile files can't give your AI instructions.

## Run from source

```bash
git clone https://github.com/dmoney25632/pqe && cd pqe
npm install && npm run build -w pqe-cli
node packages/cli/dist/index.js scan .

# Local MCP server for your AI
claude mcp add pqe -- node "$PWD/packages/cli/dist/index.js" mcp
```

## Project layout

```text
packages/core     Scanner engine, TLS and SSH checkers, knowledge base, shared MCP tools
packages/cli      the `pqe-cli` npm package: CLI and local MCP server
apps/web          Website (Next.js): checker, code scanner, install guides, Learn, hosted MCP
skills/           Agent Skill (post-quantum-readiness)
content/learn     Learn articles (Markdown)
fixtures/         Labelled vulnerable and clean sample projects for accuracy tests
action.yml        GitHub Action
docs/             Deployment and release guides
```

## Contributing

Contributions are very welcome, especially new scanner rules, migration guides for more languages and libraries,
and corrections. [CONTRIBUTING.md](CONTRIBUTING.md) gets you set up in a couple of minutes; please follow the
[Code of Conduct](CODE_OF_CONDUCT.md).

```bash
npm install
npm test                 # core, CLI and website tests
npm run dev -w @pqe/web  # website on http://localhost:3000
```

Want your own copy of the website and hosted MCP server? See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
Maintainers releasing to npm: [docs/RELEASING.md](docs/RELEASING.md).

## Security

Please report vulnerabilities privately through
[GitHub security advisories](https://github.com/dmoney25632/pqe/security/advisories/new), not public issues.
See [SECURITY.md](SECURITY.md). The keys and weak code under `fixtures/` are deliberately fake test samples.

## License

[Apache-2.0](LICENSE). Use it, fork it, ship it.

<div align="center">
<br>
<sub>If pqe helped you, a ⭐ helps others find it.</sub>
</div>
