# Algorithm cheat sheet

Status legend: **broken** = Shor's algorithm breaks it at any key size · **weakened** = Grover roughly halves
its security bits · **insecure today** = broken classically, quantum or not · **fine** = classical and stays
strong · **PQ** = post-quantum standard.

## Public-key: key exchange and encryption (most urgent: harvest-now-decrypt-later)

| Algorithm | Status | Replace with |
|---|---|---|
| RSA (OAEP, PKCS#1 v1.5 encryption, RSA-KEM), any size | broken | ML-KEM-768 (hybrid with X25519 during transition) |
| ECDH / ECDHE (P-256, P-384, P-521), X25519, X448 | broken | X25519MLKEM768 (TLS), ML-KEM-768 + X25519 (custom) |
| Finite-field DH / DHE, ElGamal | broken | ML-KEM-768 |
| ECIES, JWE `RSA-OAEP*` / `ECDH-ES*` | broken | HPKE with an ML-KEM (or X-Wing) KEM, when your stack supports it |
| **ML-KEM-512/768/1024** (FIPS 203, formerly Kyber) | PQ | default to 768; 1024 for CNSA 2.0 |
| **X25519MLKEM768** (TLS hybrid, RFC 10024, IANA 0x11EC) | PQ | the TLS default in Chrome, Firefox, Safari (iOS/macOS 26), Cloudflare, Go 1.24+, OpenSSL 3.5+, JDK 27 |
| X25519Kyber768Draft00 (0x6399) | obsolete draft | X25519MLKEM768 |

## Public-key: signatures (urgent for long-lived keys)

| Algorithm | Status | Replace with |
|---|---|---|
| RSA-PSS / RSA PKCS#1 v1.5 signatures, any size | broken | ML-DSA-65 |
| ECDSA (P-256/384/521, secp256k1), EdDSA (Ed25519, Ed448) | broken | ML-DSA-44/65/87 |
| DSA | broken *and* deprecated | ML-DSA-65 |
| **ML-DSA-44/65/87** (FIPS 204, formerly Dilithium) | PQ | general-purpose default (65) |
| **SLH-DSA** (FIPS 205, formerly SPHINCS+) | PQ | conservative, hash-based; large/slow sigs; good for roots & firmware |
| **FN-DSA** (Falcon; FIPS 206 not yet final) | PQ (pending) | small signatures; hard to implement safely |
| **LMS / XMSS** (SP 800-208) | PQ, stateful | firmware/code signing where state can be managed |

## Symmetric, hashes, MACs, KDFs (lowest quantum priority)

| Algorithm | Status | Notes |
|---|---|---|
| AES-128 | weakened (~64-bit vs Grover, in theory) | fine for most uses; AES-256 for long-lived secrets / CNSA 2.0 |
| AES-192/256, ChaCha20-Poly1305 | fine | |
| SHA-256, SHA-3-256 | fine | SHA-384/512 preferred by CNSA 2.0 |
| SHA-384, SHA-512, SHA3-384/512 | fine | |
| HMAC-SHA-256+, HKDF, PBKDF2/scrypt/Argon2 | fine | |
| MD5, SHA-1 (for security) | insecure today | SHA-256+ (collisions are practical) |
| DES, 3DES, RC4, Blowfish, ECB mode | insecure today | AES-GCM or ChaCha20-Poly1305 |
| RSA < 2048, DH < 2048, P-192 | insecure today | (and broken by quantum) → PQ |

## Not cryptography to flag

- Non-security hashing (cache keys, ETags, dedup, checksums vs accidental corruption): MD5/SHA-1 are OK, but
  say so explicitly and suggest a comment; switching to SHA-256 is cheap if in doubt.
- `Math.random`-style RNG is a different issue (not quantum-related): mention only if used for secrets.

## Timelines worth knowing (cite cautiously, they change)

- NIST IR 8547 (final, October 2026): quantum-vulnerable public-key algorithms deprecated after 2030, disallowed after 2035,
  at every key size.
- US federal (EO 14412 and OMB M-26-15, June 2026): most sensitive systems need PQ key establishment by
  31 Dec 2030 and PQ signatures by 31 Dec 2031.
- NSA CNSA 2.0: new national-security-system acquisitions compliant from 1 Jan 2027; exclusive PQ use by 2030-2033
  depending on product type (networking and firmware signing 2030; browsers/servers/cloud and OSes 2033).
- Browsers and big CDNs already negotiate X25519MLKEM768 by default; much public web traffic is hybrid today.
