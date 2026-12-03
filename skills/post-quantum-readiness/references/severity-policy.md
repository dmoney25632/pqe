# Severity and prioritisation policy

pqe assigns severities; use this to sanity-check them and to order work.

## Why key exchange comes first: harvest now, decrypt later (HNDL)

An attacker can record encrypted traffic or copy ciphertext today and decrypt it once a cryptographically
relevant quantum computer (CRQC) exists. So anything whose confidentiality depends on RSA/ECDH/DH key
exchange is *already* exposed for data that must stay secret past that date.

**Mosca's inequality:** if `X + Y > Z` you are late, where
X = years the data must stay confidential, Y = years your migration will take, Z = years until a CRQC.
With Z plausibly 10-15 years and Y often 5+ for large organisations, any data with a 5-10 year secrecy
need is in scope now.

Signatures are different: a forged signature requires the quantum computer at the time of the attack, so
there's no retroactive exposure. But trust anchors (root CAs, firmware/secure-boot keys, code-signing keys,
long-lived document signatures) take years to rotate, so plan them early.

## Default severity

| Situation | Severity |
|---|---|
| Key exchange / public-key encryption with RSA/ECC/DH protecting data in transit or at rest, production code | **critical** |
| Already-broken classical crypto used for security (MD5/SHA-1 signatures or integrity, DES/RC4, RSA<2048) | **critical/high** |
| Signatures with RSA/ECDSA/EdDSA in production (tokens, code signing, certificates) | **high** |
| Long-lived trust anchors (root CA keys, firmware signing) with classical signatures | **high** (raise priority) |
| TLS config without hybrid PQ groups, legacy TLS 1.0/1.1 | **high** (TLS 1.0/1.1) / **medium** (no PQ group) |
| AES-128, SHA-256 where policy needs CNSA 2.0 | **low/medium** |
| Key/certificate files in the repo (PEM) | **medium**, plus a secrets-hygiene note if private |
| Same usage inside tests, fixtures, examples, vendored code | lower by 1-2 levels |
| Non-security hashing (cache keys, checksums) | **info** |

Raise priority when: data has a long secrecy lifetime, the code is a shared helper used by many call
sites, keys are long-lived or hard to rotate, or the system is externally reachable.

Lower priority when: the code path is test-only, dead, behind a feature flag that's off, or the
platform (e.g. a managed TLS terminator) already provides hybrid PQ.

## Order of work (the plan)

1. Key exchange / public-key encryption (HNDL). Often config-only for TLS.
2. Already-broken classical crypto (quick wins, auditors flag them first).
3. Signatures and certificates (start with long-lived roots and firmware/code signing).
4. Symmetric and hash upgrades (AES-256, SHA-384+) where cheap.
5. Make it stick: CBOM inventory, crypto-agility (one module owns algorithm choice), CI gate
   (`pqe scan --fail-on high` / the pqe GitHub Action).
