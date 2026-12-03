# How accurate is pqe?

We ran `pqe scan` (v0.1.1, then the fixes that became v0.1.2) on 13 real open-source projects and checked
its findings by hand. Last run: 2026-12-03.

## Short version

- **When pqe flags something, it's almost always real.** Of about 200 medium-or-worse findings read line by
  line, 1 was wrong (about 99.5% precise).
- **It can miss things.** Searching the same projects by hand turned up about 35 places pqe missed. v0.1.2
  catches about 30 of them. The rest are listed under [Known gaps](#known-gaps).
- **It stays quiet on clean code.** On Express (no cryptography of its own) it reported nothing.

pqe matches patterns in source and config files. It doesn't run your code, so treat a clean scan as
"nothing found", not as proof there's nothing there. Crypto in dependencies, TLS terminators and cloud key
services needs checking too (`pqe check <domain>` covers your public sites).

## How we measured

- Shallow clones, never built or run. Each scanned with `pqe scan --json` before and after the fixes.
- **Precision:** every medium-or-worse finding in non-test code, plus a sample from test code, read line by
  line. A finding counts as wrong only if the line doesn't really use or configure the flagged algorithm.
- **Recall:** each repository grepped for crypto APIs (`PKCS1v15`, ECDSA/ECDH, `getInstance`, `SigningKey`,
  `pow(`, `ssl_*`, `KexAlgorithms`, Nimbus builders…), then each hit checked against pqe's findings.

## Results

| Project | What it is | Wrong findings | Misses found → fixed in 0.1.2 |
|---|---|---|---|
| panva/jose | JavaScript JOSE/JWT | 0 | 3 → 2 |
| jpadilla/pyjwt | Python JWT | 0 | 4 → 4 |
| golang-jwt/jwt | Go JWT | 0 | 2 → 0 |
| paramiko/paramiko | Python SSH | 2 (hybrid X25519 rated critical) | 12 → 12 |
| rustls/rustls | Rust TLS | 1 | 0 |
| jwtk/jjwt | Java JWT | 0 | 4 → 4 (more remain) |
| spring-projects/spring-security-samples | Java/Spring | 0 | 5 → 5 |
| h5bp/server-configs-nginx | nginx config | 0 | 0 |
| h5bp/server-configs-apache | Apache config | 0 | 1 → 1 |
| dev-sec/ansible-collection-hardening | Ansible | 0 | 2 → 0 |
| jtesta/ssh-audit | SSH auditing tool | 0 | 0 |
| mozilla/server-side-tls | TLS guidelines (data) | 0 | 0 |
| expressjs/express | Web framework, no crypto | 0 | 0 |

The paramiko false positives were fixed in 0.1.2 (X25519 next to ML-KEM is now seen as half of a hybrid
exchange). The rustls one, a `debug_assert_ne!(alg, &agreement::X25519)`, remains.

## Severity

- Key exchange and public-key encryption are **critical** (data recorded today can be decrypted later).
- Signatures are **high**; public certificates and keys **medium**.
- Findings in tests, examples, benchmarks and vendored code are one step lower.

## Known gaps

- Algorithm names built at runtime (for example a `JCA_NAME` constant passed through a template).
- SSH algorithm lists written in code (paramiko's `_preferred_kex`) or in Ansible variables.
- RSA/EC keys built from raw numbers in Python (`RSAPublicNumbers(...)`).
- A ternary that picks the algorithm (`saltLength ? 'RSA-PSS' : 'RSASSA-PKCS1-v1_5'`).
- Ed25519 signing through Go's `crypto.Signer` interface.
- Test-harness folders whose names don't say "test" (for example `tap/`, `bogo/`), so findings there aren't lowered.

Found a miss or a false alarm? [Open an issue](https://github.com/dmoney25632/pqe/issues) with the line,
or add a case to `packages/core/test/scanner/realworld.test.ts`.
