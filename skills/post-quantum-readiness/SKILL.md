---
name: post-quantum-readiness
description: Audits code and infrastructure for cryptography that quantum computers will break (RSA, ECDSA, ECDH, Diffie-Hellman, DSA) or that is already weak (MD5, SHA-1, DES, RC4), explains the risk in plain English, and proposes concrete migrations to post-quantum algorithms (ML-KEM, ML-DSA, SLH-DSA, hybrid X25519MLKEM768). Use when the user asks about post-quantum or quantum-safe cryptography, PQC migration or readiness, harvest-now-decrypt-later, Kyber/ML-KEM or Dilithium/ML-DSA, a crypto inventory or CBOM, CNSA 2.0 / NIST IR 8547 deadlines, or whether a site's TLS is quantum-safe; also when reviewing code that generates keys, signs, encrypts or configures TLS.
license: Apache-2.0
compatibility: Works best with the pqe MCP server (local: npx -y pqe-cli mcp; hosted, no install: https://pqe-indol.vercel.app/api/mcp). Falls back to the pqe CLI via npx (Node.js 20+). Network is only needed for npx, the hosted server and domain checks.
metadata:
  homepage: https://github.com/dmoney25632/pqe
  version: "0.1.0"
---

# Post-quantum readiness

Help the user find quantum-vulnerable cryptography, understand why it matters, and fix it with
concrete, reviewable changes. Teach as you go: one or two sentences of "why" per decision.

## Ground rules

- **Evidence only.** Never say code or a system is "quantum-safe" unless a tool result or the code itself
  shows it. Say what wasn't checked (dependencies' internals, cloud KMS/HSM, TLS terminators, VPNs, SSH).
- **Never "fix" quantum risk by enlarging RSA/ECC/DH keys.** Shor's algorithm breaks every size. The fix is a
  different algorithm (or a hybrid). Bumping RSA-1024 → 3072 is a valid *classical* fix only, and say so.
- **Key exchange first.** Harvest-now-decrypt-later makes key exchange / public-key encryption the most urgent;
  signatures next; symmetric and hashes last (Grover only halves strength). See `references/severity-policy.md`.
- **Prefer hybrids** (X25519MLKEM768 for TLS, ML-KEM + X25519 for custom protocols) during the transition.
- **Don't break compatibility silently.** Flag wire formats, stored ciphertext, key files, peers and HSM support.
  Propose staged rollouts (dual-support → migrate → remove) when data or other parties are involved.
- **Accepting a risk is the user's call, not yours.** When the user decides to live with a finding for now (legacy
  partner, vendor SDK, scheduled migration), don't delete or obfuscate the code: add a comment with
  `pqe-ignore: <their reason>` on that line (or alone on the line above), optionally scoped like
  `pqe-ignore[rsa]: <reason>`. For "accept everything that exists today, fail CI only on new findings", suggest
  `npx -y pqe-cli scan --write-baseline` and committing `.pqe-baseline.json`. Never add ignores, `.pqeignore` entries or
  baseline entries to make findings disappear without the user's explicit agreement, and always report how many
  findings are suppressed (scan output says "N findings suppressed").
- **Don't roll your own crypto.** Use the platform's or a well-maintained library's PQ APIs; note when support is
  experimental.

## Step 1: Scan

Prefer the pqe MCP tools when they are available (tool names like `scan_path`, `explain_algorithm`):

| Goal | MCP tool | CLI fallback |
|---|---|---|
| Scan a folder | `scan_path {path}` | `npx -y pqe-cli scan <path> --json` |
| Scan pasted code | `scan_code {files:[{path,content}]}` | write to a temp dir, then scan it |
| Explain an algorithm | `explain_algorithm {algorithm}` | `npx -y pqe-cli explain <name>` |
| Code migration guide | `get_migration_guide {algorithmId, language}` | `npx -y pqe-cli guide <alg> --lang <lang>` |
| Prioritised plan | `pq_readiness_plan {path}` | build it yourself from the JSON with `references/severity-policy.md` |
| CBOM | `generate_cbom {path, outPath}` | `npx -y pqe-cli scan <path> --cbom -o cbom.json` |
| Check a site's TLS | `check_domain {host}` | `npx -y pqe-cli check <host> --json` (several hosts: `npx -y pqe-cli check a.com b.com --json`) |
| Check an SSH server | `check_ssh {host}` (local server only) | `npx -y pqe-cli ssh <host> --json` |

With only the hosted server (no `scan_path`), read the relevant files yourself and pass them to `scan_code` in batches (largest crypto-heavy files first), and tell the user a local install scans the whole repo. If neither MCP nor `npx` is available, fall back to a manual search (see `references/manual-search.md`) and say
the results are best-effort.

For a large repo, start with `minSeverity: "high"` (CLI: `--min-severity high`), then widen. The CLI JSON can be
big; `scripts/summarize.mjs` (in this skill folder) condenses it:

```bash
npx -y pqe-cli scan . --json > /tmp/pqe.json; node scripts/summarize.mjs /tmp/pqe.json
```

## Step 2: Triage

For each finding (highest severity first):

1. **Open the code** around `file:line`. Confirm it's a real use, not a comment, a string in docs, a
   constant table, or dead code. Downgrade or drop false positives and tell the user which ones you dropped.
2. **Classify what it protects**: key exchange / encryption of data in transit or at rest? Signatures
   (auth tokens, code, firmware, documents)? Hashing for integrity, passwords, or just cache keys?
3. **Estimate data lifetime**: secrets that must stay confidential for years (health, finance, government,
   long-term credentials) raise urgency. Ask the user if unclear.
4. **Separate production from tests/fixtures/vendored code** (`inTestOrVendor` / `[test]`). Mention them, but
   don't lead with them.
5. **Group** duplicates: one root cause (e.g. a shared `crypto.ts` helper) often explains many findings.

## Step 3: Explain

Tell the user, briefly and concretely, why each important finding matters *in this codebase*:
"`src/session.ts:41` wraps session keys with RSA-OAEP. Anyone recording this traffic today could decrypt
it once a large quantum computer exists (harvest now, decrypt later)." Use `explain_algorithm` for
background, and link the Learn article it returns. Tone and phrasing: `references/talking-to-users.md`.

## Step 4: Propose fixes

- Call `get_migration_guide` with the algorithm and language (or read `references/migration-patterns.md`).
- Propose **small, concrete diffs** the user can review, one concern per change. Show before/after.
- Prefer, in order: (1) configuration-only changes (enable X25519MLKEM768 in TLS / CDN / load balancer),
  (2) library upgrades that bring PQ by default (Go 1.24+, OpenSSL 3.5+, recent BoringSSL/rustls, JDK 27+),
  (3) code changes to hybrid KEMs / PQ signatures, (4) crypto-agility refactors (one module owns algorithm
  choice) where direct migration isn't possible yet.
- State maturity honestly ("ML-DSA in this library is experimental", "no PQ option on this stack yet").
- Quick wins also count: MD5/SHA-1 for security → SHA-256+; DES/3DES/RC4 → AES-GCM / ChaCha20-Poly1305;
  AES-128 → AES-256 for long-lived secrets.
- Never change key sizes as the "quantum fix"; never introduce home-made hybrids; keep existing
  authenticated-encryption properties.
- If you edit files, run the project's tests and re-scan to show the finding is gone.

## Step 5: Plan and inventory

- Use `pq_readiness_plan` (or the policy reference) to give the user an ordered plan with reasoning:
  key exchange → already-broken crypto → signatures/certificates → symmetric/hash → inventory & CI.
- Offer a CBOM (`generate_cbom` with `outPath: "cbom.json"`) and a CI gate:
  `npx -y pqe-cli scan --sarif -o pqe.sarif --fail-on high` or the pqe GitHub Action. On a codebase with legacy crypto,
  pair it with a committed baseline (`npx -y pqe-cli scan --write-baseline`) so CI fails only on new findings.
- For public endpoints, offer `check_domain` and explain the result. For SSH servers (bastions, git hosts, deploy
  targets), offer `check_ssh` (or `npx -y pqe-cli ssh <host>`): it reports whether `mlkem768x25519-sha256` is offered and
  gives the `sshd_config` fix.

## Reporting format

Keep the final answer short and skimmable:

```
Grade: D (42/100) — 3 critical, 5 high (production), 4 in tests
Most urgent: RSA-OAEP key wrapping in src/session.ts (harvest-now-decrypt-later)
Plan: 1) hybrid ML-KEM for session keys  2) replace MD5 tokens  3) ML-DSA for release signing (later)
Proposed changes: <diffs or file list>
Not checked: <what pqe can't see>
```

## References

- `references/algorithms.md`: cheat sheet of classical vs post-quantum algorithms and their status.
- `references/severity-policy.md`: how to rank findings, HNDL and Mosca's inequality, deadlines.
- `references/migration-patterns.md`: per-language/library patterns with code.
- `references/talking-to-users.md`: how to explain quantum risk without hype.
- `references/manual-search.md`: grep patterns when pqe can't run.
