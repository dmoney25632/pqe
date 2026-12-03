# Migration patterns by stack

Always check the user's actual versions before proposing code. Maturity notes reflect late 2026 and move
fast; `get_migration_guide` (pqe MCP) is the source of truth when available.

## TLS (any language): enable hybrid key exchange first

Usually a config or runtime upgrade, not a code rewrite.

- **Go 1.24+**: `crypto/tls` offers X25519MLKEM768 by default. Remove any explicit `CurvePreferences` that
  omit it, or add `tls.X25519MLKEM768` first.
- **OpenSSL 3.5+** (nginx, HAProxy, Apache, Python `ssl`, Node 22.20+/24/26, curl): X25519MLKEM768 is in the default
  groups. If a config pins groups, add it: nginx `ssl_ecdh_curve X25519MLKEM768:X25519:prime256v1;`.
- **Node.js**: `tls.createServer({ ecdhCurve: "X25519MLKEM768:X25519:P-256" })` on a Node built with
  OpenSSL 3.5+ (Node 22.20+, 24.5+, 26; not Node 20). Check `process.versions.openssl`.
- **Java**: JDK 27 (JEP 527) offers X25519MLKEM768 in JSSE by default. JDK 24-26 have ML-KEM/ML-DSA in JCA but no
  hybrid TLS groups; use BouncyCastle JSSE or terminate TLS at a PQ-capable proxy on those.
- **Rust**: rustls with the `aws-lc-rs` provider supports X25519MLKEM768 (preferred by default since 0.23.27).
- **CDNs / load balancers**: Cloudflare and others support it by default at the edge; AWS ALB and
  NLB need a `-PQ-` TLS security policy. Check origin connections too.

Verify with `check_domain` / `npx -y pqe-cli check <host>`.

## Key exchange / encryption in application code

Pattern: replace "encrypt a key with RSA" or "ECDH then KDF" with a KEM: `encapsulate(publicKey) ->
(ciphertext, sharedSecret)`, derive an AEAD key from `sharedSecret` with HKDF, encrypt with AES-256-GCM.
During transition, use a **hybrid**: concatenate X25519 and ML-KEM-768 shared secrets into the KDF (or use a
vetted combiner such as X-Wing / HPKE with a hybrid KEM). Never feed only the classical secret.

- **JavaScript/TypeScript**: `@noble/post-quantum` (`ml_kem768.keygen / encapsulate / decapsulate`), pure JS,
  audited. Node 24.7+ also exposes ML-KEM via `crypto.encapsulate` / `crypto.decapsulate` (OpenSSL 3.5).
- **Python**: pyca/`cryptography` 48+ has ML-KEM (OpenSSL 3.5+ backend; the PyPI wheels qualify). `liboqs-python`
  exists but its upstream says it is for research and prototyping, not production.
- **Go**: `crypto/mlkem` (1.24+) for ML-KEM-768/1024; `filippo.io/mlkem768` or `github.com/cloudflare/circl` for
  hybrids (X-Wing).
- **Java**: JDK 24+ `KEM.getInstance("ML-KEM")` and `KeyPairGenerator.getInstance("ML-KEM-768")`; BouncyCastle
  for older JDKs.
- **C#/.NET**: .NET 10 `System.Security.Cryptography.MLKem` (platform-dependent: needs OpenSSL 3.5+ on Linux,
  recent Windows CNG); BouncyCastle otherwise.
- **Rust**: `ml-kem` (RustCrypto) or `aws-lc-rs` (`kem::DecapsulationKey` with `ML_KEM_768`).
- **C/C++**: OpenSSL 3.5+ EVP_PKEY "ML-KEM-768" with `EVP_PKEY_encapsulate`; or liboqs.

## Signatures

Pattern: keep the signing interface; swap the algorithm behind it; plan key distribution and verification
on all consumers *before* switching producers (dual-sign or accept both during transition).

- **JS/TS**: `@noble/post-quantum` `ml_dsa65.sign / verify`. JWT/JOSE: RFC 9964 (May 2026) defines `ML-DSA-44/65/87`
  with the `AKP` key type; library and IdP support is still uneven, so keep classical JWTs short-lived and
  design for agility. Don't invent other `alg` values.
- **Python**: pyca/`cryptography` 48+ ML-DSA (49+ for ML-DSA X.509 certificates).
- **Go**: `crypto/mldsa` (Go 1.27+); `github.com/cloudflare/circl/sign/mldsa/mldsa65` on older Go.
- **Java**: JDK 24+ `Signature.getInstance("ML-DSA")`; BouncyCastle for older JDKs.
- **.NET**: .NET 10 `MLDsa` (experimental API surface; check platform support).
- **Rust**: `ml-dsa` (RustCrypto), `aws-lc-rs` (unstable PQ signature APIs).
- **Firmware / code signing / roots**: consider SLH-DSA or LMS/XMSS (stateful, needs careful state handling).
- **Web PKI certificates**: not yet PQ at public CAs; nothing to change in app code, but keep certificate
  handling algorithm-agnostic.

## Already-broken classical crypto (quick wins)

| From | To | Watch out for |
|---|---|---|
| MD5 / SHA-1 for integrity or signatures | SHA-256 (or SHA-384) | stored digests need dual-read or rehash |
| MD5 / SHA-1 / unsalted SHA-256 for passwords | Argon2id / scrypt / bcrypt | rehash on next login |
| DES / 3DES / RC4 / Blowfish / AES-ECB | AES-256-GCM or ChaCha20-Poly1305 | new nonce per message; migrate stored data |
| RSA-1024 / DH-1024 | ML-KEM / ML-DSA (not RSA-3072 as the "quantum" fix) | peers' support |
| TLS 1.0/1.1 | TLS 1.3 (1.2 minimum) | old clients |

## Crypto-agility refactor (when PQ isn't available on the stack yet)

Move every algorithm choice into one module (`crypto/policy.ts` etc.) with named purposes
(`sessionKem`, `tokenSigner`), version stored ciphertext/signatures with an algorithm id, and accept old +
new during rollout. This turns the eventual PQ switch into a config change.
