# Security policy

pqe is a security tool, so we take reports about pqe itself seriously. Thank you for helping keep it and its
users safe.

## Supported versions

pqe is pre-1.0. Security fixes go into the latest release and the `main` branch only.

| Component | Supported |
|---|---|
| Hosted website checker and MCP server (`https://pqe-indol.vercel.app`) | Current deployment |
| `pqe` CLI and local MCP server (npm) | Latest release |
| GitHub Action (`action.yml`) | Latest release |
| Agent Skill (`skills/post-quantum-readiness`) | `main` |

## Reporting a vulnerability

**Please don't open a public issue, discussion or pull request for a vulnerability.**

Report it privately through GitHub's private vulnerability reporting: go to the repository's **Security** tab and
choose **Report a vulnerability**, or open
<https://github.com/dmoney25632/pqe/security/advisories/new> directly.

Please include:

- which component is affected (website checker, hosted MCP server, CLI, local MCP server, Action, skill),
- the version or commit, or the URL for the hosted service,
- steps to reproduce, and a proof of concept if you have one,
- the impact as you understand it.

What to expect: we aim to acknowledge reports within a few days, keep you updated while we investigate, and agree a
disclosure date with you once a fix is ready. We're happy to credit you in the advisory unless you'd rather stay
anonymous. This is a volunteer project and there is no bug bounty.

## Scope

In scope:

- **Hosted website checker** (`/api/check`, the check pages): for example server-side request forgery to private
  or internal addresses, bypassing host or port restrictions, or injection into rendered results.
- **Paste-code scanner** (`/api/scan`) and the **hosted MCP server** (`/api/mcp`): for example reading files or
  data the endpoint shouldn't expose, code execution, or denial of service from a single small request
  (catastrophic regex backtracking, unbounded memory).
- **CLI and local MCP server**: for example path traversal or writing outside the intended location, command
  injection, following symlinks out of the scan root, leaking key material from scanned files into output or
  snippets, or anything that sends local data off the machine.
- **GitHub Action**: for example shell injection through inputs, or permissions broader than documented.
- **Agent Skill**: instructions or scripts that could make an agent run unintended commands.
- **Wrong security answers caused by a bug**, such as the checker reporting post-quantum key exchange for a server
  that doesn't support it. Ordinary false positives and missed findings are welcome as
  [public issues](https://github.com/dmoney25632/pqe/issues/new/choose); report them privately only if they could
  be exploited.

Out of scope:

- Vulnerabilities in the **sites or code you scan** with pqe. Report those to their owners.
- The **in-memory rate limiter** being per-instance: this is documented, and production relies on platform
  firewall rules.
- Volumetric denial of service, or findings that need a large number of requests.
- Missing security headers or best-practice suggestions with no demonstrated impact.
- Issues in third-party dependencies that pqe doesn't expose; please report those upstream (we still appreciate a
  heads-up if pqe is affected).
- Social engineering, and attacks that need physical access or a compromised machine.
- The **intentionally vulnerable fixtures** described below.

## Test fixtures contain fake, intentionally weak keys and code

`fixtures/vulnerable-app/` is a labelled test corpus for the scanner. It deliberately contains weak cryptography
(RSA-1024, MD5, DES, RC4, legacy TLS settings and more) and **private keys and certificates that were generated
for testing only**. They protect nothing, are not used by any deployment, and must never be used in real systems.
Secret scanners may flag them; that's expected, and not a vulnerability report we need.

If you find a key in this repository *outside* `fixtures/` (or in a test file) that looks real, please do report
it privately.
