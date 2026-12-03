# Launch kit

Everything needed to ship pqe 0.1.0 and get it listed. Work top to bottom. Submission details were
checked on 2026-12-03; directories change often, so re-check anything marked **(unverified)**.

Copy used everywhere:

| | |
|---|---|
| Name | pqe |
| One-liner (≤ 100 chars) | Find quantum-vulnerable crypto (RSA, ECC, DH) in code and check sites for post-quantum TLS. |
| Website | https://pqe-indol.vercel.app |
| Hosted MCP (no auth) | https://pqe-indol.vercel.app/api/mcp |
| Local MCP | `npx -y pqe-cli mcp` |
| Repo | https://github.com/dmoney25632/pqe |
| Registry name | `io.github.dmoney25632/pqe` |
| Privacy | https://pqe-indol.vercel.app/privacy |
| Docs / setup | https://pqe-indol.vercel.app/install |
| License | Apache-2.0 |

**Short description (≈ 400 chars):**

> pqe finds the cryptography quantum computers will break and tells you what to change. Check any website
> for post-quantum TLS (X25519MLKEM768) in seconds, scan code in 13 languages plus configs, keys and
> dependencies for RSA, ECC and Diffie-Hellman, and get before/after migration code. Works as a website, a
> hosted MCP connector (no install, no sign-up), a local MCP server, a CLI and a GitHub Action. Free and open source.

**Tags:** `post-quantum`, `pqc`, `cryptography`, `security`, `tls`, `ml-kem`, `migration`, `sast`, `cbom`, `mcp`

---

## 1. Publishing checklist (in order)

### Before anything is published

- [ ] `packages/cli/package.json` has `"mcpName": "io.github.dmoney25632/pqe"`. It must be in the
      **published tarball**; the registry reads it from npm. If 0.1.0 goes out without it, you must publish
      0.1.1 before the registry step.
- [ ] `packages/cli/package.json` has `repository` (`{"type":"git","url":"git+https://github.com/dmoney25632/pqe.git","directory":"packages/cli"}`),
      `homepage` and `bugs`. `npm publish --provenance` refuses packages without a matching `repository.url`,
      and npm/directories use these for links.
- [ ] Versions match: `packages/cli/package.json`, `action.yml` default, `server.json` (`version` **and**
      `packages[0].version`).
- [ ] `npm pack -w pqe-cli --dry-run` shows `dist/`, `dist/learn/`, `README.md`, `LICENSE`.
- [ ] Hosted endpoint answers: `curl -s -X POST https://pqe-indol.vercel.app/api/mcp -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"smoke","version":"0"}}}'`

### Step 1: npm

First publish is manual (see [RELEASING.md](RELEASING.md) for trusted publishing afterwards):

```bash
npm login
npm ci && npm test && npm run build
npm pack -w pqe-cli --dry-run
npm publish -w pqe-cli --access public --provenance=false   # publishConfig sets provenance: true, which only works in CI
npm view pqe mcpName          # must print io.github.dmoney25632/pqe
npx -y pqe-cli@0.1.0 --version    # smoke test from a clean dir
```

### Step 2: GitHub release (+ Action on Marketplace)

The Marketplace checkbox only exists in the web UI, so do the **first** release there, not with `gh release create`:

1. Open `action.yml` on GitHub → banner **Draft a release**.
2. Tick **Publish this Action to the GitHub Marketplace**; fix any metadata warnings until "Everything looks good!".
3. Primary category **Security**, secondary **Code quality**.
4. Tag `v0.1.0`, title `pqe 0.1.0`, notes from CHANGELOG → **Publish release** (needs 2FA and the Marketplace
   Developer Agreement accepted once).
5. Create/move the `v0` tag if the release workflow doesn't (`git tag -f v0 v0.1.0 && git push -f origin v0`).

### Step 3: official MCP Registry

`server.json` is at the repo root and validates against the 2025-12-11 schema.

```bash
# install (macOS/Linux) — or: brew install mcp-publisher
curl -L "https://github.com/modelcontextprotocol/registry/releases/latest/download/mcp-publisher_$(uname -s | tr '[:upper:]' '[:lower:]')_$(uname -m | sed 's/x86_64/amd64/;s/aarch64/arm64/').tar.gz" | tar xz mcp-publisher && sudo mv mcp-publisher /usr/local/bin/

cd /path/to/pqe            # repo root, where server.json lives
mcp-publisher validate     # local check, no network publish
mcp-publisher login github # device flow: open github.com/login/device, enter the code, log in as dmoney25632
mcp-publisher publish

# confirm
curl -s "https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.dmoney25632/pqe"
```

Common errors: *"Registry validation failed for package"* → `mcpName` missing from the published npm version.
*"You do not have permission"* → logged in as a GitHub user other than `dmoney25632`.
Each later release: bump both versions in `server.json`, then `mcp-publisher publish` again (a version can't be
republished; the description is capped at 100 chars).

Downstream: PulseMCP and (apparently) Glama's connector index read the official registry, so this step feeds them.

### Step 4: directories

Do these in the order of section 2. Glama first: awesome-mcp-servers and awesome-remote-mcp-servers both
require a Glama listing/badge.

---

## 2. Directory submissions

Legend: ✅ verified on 2026-12-03 · ⚠️ partly verified · ❓ unverified

### Glama ✅

- **Servers (repo-based):** https://glama.ai/mcp/servers → **Add Server** (https://glama.ai/mcp/servers/add). Give
  the GitHub repo URL.
- **Connectors (remote):** https://glama.ai/mcp/connectors. Connector IDs are registry names
  (`io.github.dmoney25632/pqe`), so it most likely appears after Step 3 ❓.
- **Claim ownership:** add `glama.json` at the repo root, then run the claim flow on the listing:

  ```json
  { "$schema": "https://glama.ai/mcp/schemas/server.json", "maintainers": ["dmoney25632"] }
  ```
- **Needed after listing:** the score badge (for the awesome lists), e.g.
  `[![pqe MCP server](https://glama.ai/mcp/servers/dmoney25632/pqe/badges/score.svg)](https://glama.ai/mcp/servers/dmoney25632/pqe)`
  — copy the exact slug from your listing page.
- Copy: one-liner + short description + tags above.

### awesome-mcp-servers (punkpeye) ✅

- Repo: https://github.com/punkpeye/awesome-mcp-servers — fork, edit `README.md`, open a PR.
- **Requires:** a backlink to your Glama server listing (README badge or website), noted in the PR description.
- Category: **🔒 Security** (`#security`). Keep alphabetical order within the section.
- Legend used: 📇 TypeScript · ☁️ hosted · 🏠 local · 🍎 🪟 🐧 OSes.
- Line to paste (fix the Glama slug if it differs):

```markdown
- [dmoney25632/pqe](https://github.com/dmoney25632/pqe) [![dmoney25632/pqe MCP server](https://glama.ai/mcp/servers/dmoney25632/pqe/badges/score.svg)](https://glama.ai/mcp/servers/dmoney25632/pqe) 📇 ☁️ 🏠 🍎 🪟 🐧 - Find quantum-vulnerable crypto (RSA, ECC, DH) in code across 13 languages, check any site's TLS for post-quantum key exchange (X25519MLKEM768) and get before/after migration code. Hosted at `https://pqe-indol.vercel.app/api/mcp` or local via `npx -y pqe-cli mcp`.
```

PR title: `Add pqe (post-quantum crypto scanner and TLS checker)`. PR body: one sentence + "Glama listing: <url>, linked from README badge".

### awesome-remote-mcp-servers (punkpeye) ✅

- Repo: https://github.com/punkpeye/awesome-remote-mcp-servers — **star the repo first** (required), fork, PR.
- **Requires:** a Glama **connector** badge, and your **website** (not README) must link to the Glama connector
  page; put that page's URL in the PR. CI sends a real `initialize` to the endpoint.
- Category: **🔒 Security**, alphabetical. Entry (3 lines, description ≤ 120 chars):

```markdown
- [pqe](https://pqe-indol.vercel.app) `https://pqe-indol.vercel.app/api/mcp`
  [![pqe MCP connector](https://glama.ai/mcp/connectors/io.github.dmoney25632/pqe/badges/score.svg)](https://glama.ai/mcp/connectors/io.github.dmoney25632/pqe)
  🔓 - Check sites for post-quantum TLS, scan pasted code for RSA/ECC/DH and get migration plans.
```

### mcp.so ✅

- https://mcp.so/submit — choose **MCP Server** (repo) or **Remote Server**; fields: Repository URL (required),
  Name. Sign-in may be required ❓.
- There is an optional $39 "pay and submit automatically" path. Not needed; use the free review queue.
- Name `pqe`, repo `https://github.com/dmoney25632/pqe`. Paste the short description and tags if asked.

### PulseMCP ✅ (closed)

- https://www.pulsemcp.com/submit says submissions are **paused**, and that servers on the official MCP Registry
  will be picked up automatically when they reopen. Nothing to do beyond Step 3. Re-check monthly.

### Smithery ⚠️

- Smithery was acquired by Arcade.dev; its hosting proxy, accounts and CLI shut down on 2026-10-31
  (https://smithery.ai/future). smithery.ai continues as a read-only directory. `smithery.ai/new` and the old
  publish docs now 404, and no current submission route is documented. **Skip** unless a submit route reappears.

### Cursor directory ⚠️

- cursor.directory rate-limited automated checks (HTTP 429), so the submit page itself is **unverified**.
- Its source repo (https://github.com/cursor/community-plugins) now documents **Grok Build Directory**:
  https://grok-build.directory/plugins/new — sign in (X/GitHub/Google), paste the repo URL; it auto-detects
  components per the Open Plugins spec (https://open-plugins.com), including MCP servers from a root `.mcp.json`.
  Submissions get an automated security scan.
- pqe has no root `.mcp.json`, so nothing would be detected today. To list it, add one:

  ```json
  { "mcpServers": { "pqe": { "url": "https://pqe-indol.vercel.app/api/mcp" } } }
  ```
- Meanwhile the Install page's one-click Cursor button already covers Cursor users.

### Anthropic's Claude directory (connectors + plugins) ✅

Portal: https://claude.ai/directory/manage → **Submit new**. Needs a paid Claude plan (Pro/Max/Team/Enterprise).

- **MCP connector** (the hosted server) — best fit, ready now:
  - URL `https://pqe-indol.vercel.app/api/mcp`, authentication: none (public data).
  - Every tool needs a `title` and `readOnlyHint`/`destructiveHint` annotation: pqe's tools already have them.
  - Listing fields: name (≤ 100), one-liner (≤ 200), description (≤ 2,000), 1–5 categories, docs URL
    (`/install`), privacy URL (`/privacy`), support contact (GitHub issues), icon (`/icon.svg`), permanent slug (`pqe`).
  - Use cases: "Check whether a website uses post-quantum key exchange", "Scan code for RSA/ECC and propose
    ML-KEM/ML-DSA migrations", "Make a prioritised post-quantum migration plan". Reads data only.
  - Seven compliance acknowledgements; listed as **Community** by default after an automated scan.
- **Plugin bundle** (skill + connector together) — skills can't be submitted alone. Needs a plugin folder with
  `.claude-plugin/plugin.json`, the skill under it, and an MCP config pointing at the same hosted URL. Run
  `claude plugin validate ./<plugin-folder>` first. Not set up in this repo yet.

### Agent Skills directories

| Where | How | Status |
|---|---|---|
| **skills.sh** (Vercel) | No submission form; ranked by installs via the `skills` CLI. Install command: `npx skills add https://github.com/dmoney25632/pqe/tree/main/skills/post-quantum-readiness` (the CLI scans `skills/` and the root by default, so `npx skills add dmoney25632/pqe` alone won't find `skill/…` unless you pass `--full-depth`). | ✅ |
| **Claude directory** | As a plugin bundle (above). | ✅ |
| **SkillsMP**, **claude-plugins.dev** | Reported to crawl GitHub automatically; nothing to submit. | ❓ |
| **agentskills.io** | The open spec; not a directory. The skill already follows it. | ❓ |

Skill copy: **post-quantum-readiness** — "A migration playbook for agents: inventory quantum-vulnerable crypto,
prioritise by harvest-now risk, migrate with staged rollouts, verify. Never claims quantum-safe without evidence."
Tags: `security`, `cryptography`, `post-quantum`, `migration`.

### GitHub Marketplace (Action) ✅

- Done in Step 2. Requirements: public repo, single `action.yml` at root, **unique `name`** (can't match an existing
  action, category or GitHub user/org), 2FA, developer agreement. Published immediately, no review.
- Listing copy comes from `action.yml` (`name`, `description`, `branding`) and the README.

---

## 3. Launch posts

Lead with the 5-second website check: it's the thing anyone can try with zero setup.

### Show HN

Rules (https://news.ycombinator.com/showhn.html): must be something people can try without sign-up, made by you,
and you need to be around to answer. Don't ask anyone to upvote. Post Tue–Thu morning US Eastern.

**Title:**

```
Show HN: Pqe – Check if a site uses post-quantum TLS, and scan code for RSA/ECC
```

**URL:** `https://pqe-indol.vercel.app/check`

**First comment:**

```
Hi HN. I built pqe because "are we ready for post-quantum?" usually turns into a spreadsheet nobody finishes.

Type a domain at the link and in a few seconds you'll see whether it negotiates a post-quantum hybrid key
exchange (X25519MLKEM768). The checker sends a hand-built TLS 1.3 ClientHello with an ML-KEM-768 key share,
the way current Chrome and Firefox do, and reports which group the server picks. Big CDNs mostly say yes; a lot
of origin servers, APIs and internal tools still say no.

The rest is for fixing it:
- A scanner (CLI and GitHub Action) for RSA, ECDSA/ECDH, DH and already-weak stuff like MD5/SHA-1, across 13
  languages plus configs, PEM keys and dependency manifests. Outputs SARIF and a CycloneDX 1.6 CBOM.
- `pqe ssh host` checks whether an SSH server offers mlkem768x25519-sha256.
- An MCP server (hosted, no auth, or local via npx) so Claude/Cursor/etc. can scan a repo and write the migration.
- Plain-English guides on what quantum computers do and don't break.

Honest limits: it's pattern-based static analysis, so expect some false positives and misses (there's a baseline
file and inline ignores). Symmetric crypto and hashes are mostly fine against quantum attacks; the urgent part is
key exchange, because of harvest-now-decrypt-later. Signatures matter on a longer timeline.

Apache-2.0, no accounts, no tracking. Code: https://github.com/dmoney25632/pqe

I'd especially like to hear about servers where the result looks wrong, and about crypto usage the scanner misses.
```

### Reddit: r/netsec

r/netsec is strict: technical content only, self-promotion is limited (when in doubt, ask the mods via modmail
first), personal data gets removed, and tool links are welcome in the **monthly discussion & tool thread**. Its
current rules page couldn't be fetched automatically, so **read the sidebar/wiki before posting** ⚠️.

Recommended: post the tool in the monthly tool thread, and save a standalone link post for a technical write-up
(for example, "What we learned probing N sites for X25519MLKEM768"), linking the article, not the homepage.

**Tool-thread comment:**

```
pqe — open-source post-quantum readiness checks (Apache-2.0).

- TLS: sends a TLS 1.3 ClientHello with an X25519MLKEM768 key share and reports the group the server picks
  (web: https://pqe-indol.vercel.app/check, CLI: `npx pqe-cli check host`, bulk via --file).
- SSH: reads the KEXINIT offer to see if mlkem768x25519-sha256 / sntrup761x25519 are offered, no login.
- Code: static scan for RSA/ECC/DH and weak primitives in 13 languages, configs, PEM keys and deps;
  SARIF + CycloneDX 1.6 CBOM; GitHub Action with baseline support.

Pattern-based, so FP/FN reports are very welcome: https://github.com/dmoney25632/pqe/issues
```

**Possible link-post title (only with a real write-up):**

```
Probing TLS servers for hybrid ML-KEM key exchange: how the check works and what we found
```

### X / Bluesky (≤ 280 chars)

```
Does your site use post-quantum TLS? Type the domain and find out in about 5 seconds:
https://pqe-indol.vercel.app/check

pqe also scans code for RSA/ECC that quantum computers will break, and plugs into Claude/Cursor as an MCP server. Free, open source.
```

### LinkedIn

```
"Harvest now, decrypt later" means traffic recorded today can be read once large quantum computers exist. The fix,
post-quantum key exchange (ML-KEM), is already in every major browser, but many servers don't use it yet.

I built pqe, a free open-source tool to check where you stand:
• Check any website in about 5 seconds: https://pqe-indol.vercel.app/check
• Scan code, configs and keys for RSA, ECC and Diffie-Hellman, with before/after fixes
• Add it to Claude, ChatGPT or Cursor as an MCP connector so your AI can plan the migration

No sign-up, no tracking. Feedback welcome: https://github.com/dmoney25632/pqe
```

---

## 4. After launch

**First 48 hours**
- [ ] Stay on the HN thread; answer every technical question, concede limits plainly, never argue about votes.
- [ ] Watch https://github.com/dmoney25632/pqe/issues (the `checker accuracy` and `scanner accuracy` labels come from the
      issue templates) and reply within a day.
- [ ] Watch Vercel runtime errors and rate-limit hits on `/api/check` and `/api/mcp`; adjust limits if real users get blocked.
- [ ] Smoke-test after any spike: website check, hosted MCP `initialize`, `npx -y pqe-cli@latest --version`.

**First two weeks**
- [ ] Turn every "result looks wrong" report into a test fixture before fixing.
- [ ] Ship a 0.1.x with fixes; then bump `server.json` and `mcp-publisher publish`.
- [ ] Follow up on directory PRs/reviews (Glama claim, awesome lists, Claude directory status, mcp.so).
- [ ] Re-check PulseMCP and the Cursor/Grok directory submit pages.
- [ ] Add the Glama badge and "Listed on" links to the README once listings are live.

**Ongoing**
- [ ] Keep `npm audit` / Dependabot green; respond to security reports per SECURITY.md.
- [ ] Track: npm weekly downloads, GitHub stars/issues, registry/Glama listing health, hosted MCP request counts.
- [ ] If you write the TLS-survey article, that's the r/netsec link post.
