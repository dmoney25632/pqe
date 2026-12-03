// OWNER: knowledge agent. Contract: see ../../types.ts
// Migration guide bodies are Markdown in template literals (escape backticks as \`).

import type { MigrationGuide } from "../../types";

export const PYTHON_GUIDES: MigrationGuide[] = [
  {
    id: "python-tls-hybrid-kex",
    from: ["ecdh", "x25519", "dh", "tls-legacy"],
    to: ["x25519mlkem768"],
    language: "python",
    library: "ssl (stdlib) / OpenSSL 3.5",
    title: "Python: hybrid post-quantum TLS comes from the OpenSSL your Python links against",
    maturity: "ready",
    body: `## Why

Python's \`ssl\` module (and everything built on it: \`requests\`, \`urllib3\`, \`httpx\`, \`aiohttp\`, \`asyncio\` servers, Gunicorn/Uvicorn with TLS) uses the OpenSSL library Python was built against. OpenSSL 3.5 and later offer and prefer the hybrid post-quantum group **X25519MLKEM768** by default. So the migration is mostly an **environment** change: run Python on an OpenSSL 3.5+ build and do not pin the key-exchange groups.

## Steps

1. Check every environment (laptops, CI images, containers, Lambda/Cloud Run runtimes):

   \`\`\`bash
   python3 -c "import ssl; print(ssl.OPENSSL_VERSION)"
   # want: OpenSSL 3.5.0 or later
   \`\`\`

2. If it is older (OpenSSL 3.0 is still common on older LTS distributions such as Debian 12 and Ubuntu 22.04/24.04), upgrade the base image/OS to one that ships OpenSSL 3.5+, or use a Python build that bundles a newer OpenSSL. Rebuild virtualenvs afterwards.
3. Remove code that narrows the groups, for example \`ctx.set_ecdh_curve("prime256v1")\`, unless you have a specific need. Leaving OpenSSL's defaults in place is what enables the hybrid.
4. Keep TLS 1.3 allowed (\`ctx.maximum_version\` unset or \`TLSVersion.TLSv1_3\`). Hybrid groups exist only in TLS 1.3.
5. Systems-wide policy: on Linux distributions with crypto-policies or an \`openssl.cnf\` \`Groups\` setting, make sure the configured list includes \`X25519MLKEM768\`.

## Before

\`\`\`python
import ssl

ctx = ssl.create_default_context(ssl.Purpose.CLIENT_AUTH)
ctx.load_cert_chain("cert.pem", "key.pem")
ctx.maximum_version = ssl.TLSVersion.TLSv1_2   # blocks TLS 1.3, so no hybrid
ctx.set_ecdh_curve("prime256v1")               # pins a classical curve
\`\`\`

## After

\`\`\`python
import ssl

assert ssl.OPENSSL_VERSION_INFO >= (3, 5, 0), ssl.OPENSSL_VERSION  # fail fast in CI

ctx = ssl.create_default_context(ssl.Purpose.CLIENT_AUTH)
ctx.load_cert_chain("cert.pem", "key.pem")
ctx.minimum_version = ssl.TLSVersion.TLSv1_2
# No maximum_version and no set_ecdh_curve(): OpenSSL 3.5+ defaults prefer X25519MLKEM768.
\`\`\`

## Gotchas

- **\`ssl.OPENSSL_VERSION\` is about the linked library**, not about \`pip install cryptography\` (which bundles its own OpenSSL and does not affect \`ssl\`).
- **Bigger ClientHello**: ~1.2 KB more key share data, so it spans two packets. Old middleboxes occasionally drop such handshakes; test through your real network path.
- **Reverse proxies decide.** If nginx, a cloud load balancer or a CDN terminates TLS in front of your Python app, configure it there (see those guides).
- **LibreSSL builds** (some macOS system Pythons) follow LibreSSL's own support, not OpenSSL's; check before assuming.

## Verify

\`\`\`bash
echo | openssl s_client -connect your-host:443 2>/dev/null | grep "Negotiated TLS1.3 group"
# Negotiated TLS1.3 group: X25519MLKEM768
npx -y pqe-cli check your-host.example
\`\`\`
`,
  },
  {
    id: "python-cryptography-ml-kem",
    from: ["rsa", "rsa-1024", "ecies", "ecdh", "x25519", "elgamal"],
    to: ["ml-kem-768", "ml-kem-1024", "hkdf"],
    language: "python",
    library: "cryptography (pyca)",
    title: "Python: replace RSA-OAEP / ECDH key wrapping with ML-KEM-768 in pyca/cryptography (48+)",
    maturity: "ready",
    body: `## Why

Data encrypted to an RSA or elliptic-curve public key can be stored now and decrypted once a large quantum computer exists. ML-KEM (FIPS 203) replaces that step. \`cryptography\` (pyca) added an ML-KEM module in **47.0.0** (AWS-LC and BoringSSL backends) and extended it to the regular OpenSSL backend (OpenSSL 3.5.0 or later) in **48.0.0**. The PyPI wheels bundle a recent OpenSSL, so \`pip install "cryptography>=48"\` gives you ML-KEM-768 and ML-KEM-1024 on Linux, macOS and Windows.

## Steps

1. \`pip install -U "cryptography>=48"\` and pin it.
2. Recipient: \`MLKEM768PrivateKey.generate()\`; publish \`public_key().public_bytes_raw()\` (1,184 bytes) or the SPKI encoding.
3. Sender: \`shared_secret, ciphertext = public_key.encapsulate()\`; derive an AES key with HKDF; encrypt with AES-256-GCM.
4. Recipient: \`private_key.decapsulate(ciphertext)\` gives the same secret.
5. For a hybrid (recommended during the transition), also do an X25519 exchange and feed both secrets into HKDF, as below.

## Before

\`\`\`python
from cryptography.hazmat.primitives.asymmetric import rsa, padding
from cryptography.hazmat.primitives import hashes
import os

priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
data_key = os.urandom(32)
oaep = padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None)
wrapped = priv.public_key().encrypt(data_key, oaep)
assert priv.decrypt(wrapped, oaep) == data_key
\`\`\`

## After (hybrid ML-KEM-768 + X25519 → HKDF → AES-256-GCM)

\`\`\`python
import os
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric.mlkem import MLKEM768PrivateKey
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

# Recipient key pairs (store the private keys like any other secret)
pq_priv = MLKEM768PrivateKey.generate()
ec_priv = X25519PrivateKey.generate()
pq_pub, ec_pub = pq_priv.public_key(), ec_priv.public_key()

def derive(ss_pq: bytes, ss_ec: bytes, transcript: bytes) -> bytes:
    return HKDF(algorithm=hashes.SHA256(), length=32, salt=None,
                info=b"myapp/hybrid-seal/v1" + transcript).derive(ss_pq + ss_ec)

def seal(plaintext: bytes, aad: bytes = b"") -> dict:
    ss_pq, kem_ct = pq_pub.encapsulate()                     # (shared_secret, ciphertext)
    eph = X25519PrivateKey.generate()
    eph_pub = eph.public_key().public_bytes_raw()
    ss_ec = eph.exchange(ec_pub)
    key = derive(ss_pq, ss_ec, eph_pub + kem_ct)
    nonce = os.urandom(12)
    return {"kem_ct": kem_ct, "eph_pub": eph_pub, "nonce": nonce,
            "body": AESGCM(key).encrypt(nonce, plaintext, aad)}

def open_(msg: dict, aad: bytes = b"") -> bytes:
    ss_pq = pq_priv.decapsulate(msg["kem_ct"])
    ss_ec = ec_priv.exchange(X25519PublicKey.from_public_bytes(msg["eph_pub"]))
    key = derive(ss_pq, ss_ec, msg["eph_pub"] + msg["kem_ct"])
    return AESGCM(key).decrypt(msg["nonce"], msg["body"], aad)

assert open_(seal(b"hello")) == b"hello"
\`\`\`

## Gotchas

- **Return order.** \`encapsulate()\` returns \`(shared_secret, ciphertext)\`; mixing them up gives silently wrong keys.
- **Implicit rejection.** \`decapsulate()\` does not raise on a tampered ciphertext; you find out when AES-GCM raises \`InvalidTag\`.
- **Sizes.** ML-KEM-768 ciphertext 1,088 bytes, public key 1,184 bytes; ML-KEM-1024: 1,568 and 1,568. Private keys serialise as a 64-byte seed (\`private_bytes_raw()\`).
- **Backend support.** If your \`cryptography\` is built against a system OpenSSL older than 3.5 (some distro packages), \`generate()\` raises \`UnsupportedAlgorithm\`. Check in CI.
- **Hazmat.** These are low-level primitives; the HKDF \`info\` label and transcript binding above matter. Prefer a reviewed higher-level protocol (HPKE, TLS) when one fits.
- **No ML-KEM-512 class** in this module; use 768 (recommended) or 1024 (CNSA 2.0).

## Verify

\`\`\`python
from cryptography.hazmat.primitives.asymmetric.mlkem import MLKEM768PrivateKey
k = MLKEM768PrivateKey.generate()
ss, ct = k.public_key().encapsulate()
assert k.decapsulate(ct) == ss and len(ct) == 1088
\`\`\`
`,
  },
  {
    id: "python-cryptography-ml-dsa",
    from: ["ecdsa", "ed25519", "ed448", "rsa", "rsa-1024", "dsa"],
    to: ["ml-dsa-65", "ml-dsa-87"],
    language: "python",
    library: "cryptography (pyca)",
    title: "Python: sign and verify with ML-DSA-65 in pyca/cryptography (48+)",
    maturity: "ready",
    body: `## Why

RSA, ECDSA and Ed25519 signatures become forgeable once a large quantum computer exists. ML-DSA (FIPS 204) is the standard replacement. pyca/cryptography added an ML-DSA module in 47.0.0 (AWS-LC/BoringSSL) and OpenSSL 3.5+ backend support in 48.0.0; 49.0.0 added X.509 certificate/CSR/CRL signing with ML-DSA keys, and 50.0.0 lets the X.509 verification APIs accept ML-DSA-44/65/87 (RFC 9881).

## Steps

1. \`pip install -U "cryptography>=48"\` (49+ if you need ML-DSA certificates).
2. Put an algorithm identifier next to every stored signature so verifiers can support both old and new algorithms during the transition.
3. Generate an ML-DSA-65 key, distribute the public key, and dual-sign (classical + ML-DSA) until all verifiers are upgraded.

## Before

\`\`\`python
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

key = Ed25519PrivateKey.generate()
sig = key.sign(b"release-1.2.3.tar.gz digest")     # 64 bytes
key.public_key().verify(sig, b"release-1.2.3.tar.gz digest")
\`\`\`

## After

\`\`\`python
from cryptography.hazmat.primitives.asymmetric.mldsa import MLDSA65PrivateKey, MLDSA65PublicKey
from cryptography.hazmat.primitives import serialization

key = MLDSA65PrivateKey.generate()
msg = b"release-1.2.3.tar.gz digest"
sig = key.sign(msg, context=b"myapp/release/v1")   # 3309 bytes; context is optional
pub = key.public_key()
pub.verify(sig, msg, context=b"myapp/release/v1")  # raises InvalidSignature on failure

# Distribute / store
pub_raw = pub.public_bytes_raw()                    # 1952 bytes
pub_pem = pub.public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)
seed = key.private_bytes_raw()                      # 32-byte seed; protect it like any private key
same_key = MLDSA65PrivateKey.from_seed_bytes(seed)
\`\`\`

## Gotchas

- **Sizes.** Signature 3,309 bytes, public key 1,952 bytes. Check column types, message limits and anything that embeds signatures in URLs or headers.
- **Context must match** between signer and verifier.
- **Seed-only private keys.** \`private_bytes*\` returns the seed form; some other tools expect the expanded key. Test interoperability with whatever else reads your keys (HSMs, OpenSSL, Go, Java).
- **Backend.** A \`cryptography\` linked against an older system OpenSSL raises \`UnsupportedAlgorithm\`.
- **Large messages.** For huge files, sign a SHA-512 digest with a clear domain label, or use the external-mu API (\`sign_mu\`, \`MLDSAMuHasher\`, 49+/50+) if you need streaming.

## Verify

\`\`\`python
from cryptography.exceptions import InvalidSignature
try:
    pub.verify(sig, b"tampered", context=b"myapp/release/v1")
    raise SystemExit("should not verify")
except InvalidSignature:
    print("ok", len(sig))   # ok 3309
\`\`\`
`,
  },
  {
    id: "python-liboqs",
    from: ["rsa", "ecdh", "ecdsa", "ed25519", "x25519"],
    to: ["ml-kem-768", "ml-dsa-65", "slh-dsa"],
    language: "python",
    library: "liboqs-python (Open Quantum Safe)",
    title: "Python: prototype post-quantum algorithms with liboqs-python",
    maturity: "available-experimental",
    body: `## Why

\`liboqs-python\` wraps liboqs from the Open Quantum Safe project. It exposes many algorithms (ML-KEM, ML-DSA, SLH-DSA, Falcon, HQC, Classic McEliece, ...) behind one API, which makes it useful for experiments, benchmarks and interoperability tests. The OQS project itself describes liboqs as intended for research and prototyping, **not production**. For production Python code prefer pyca/cryptography 48+ (ML-KEM, ML-DSA).

## Steps

1. Install liboqs (the C library) and then \`pip install liboqs-python\`, following the project's README; the wrapper needs a matching liboqs shared library.
2. List what your build supports: \`oqs.get_enabled_kem_mechanisms()\`, \`oqs.get_enabled_sig_mechanisms()\`.
3. Use the FIPS names (\`"ML-KEM-768"\`, \`"ML-DSA-65"\`), not the pre-standard \`"Kyber768"\`/\`"Dilithium3"\`.

## Before

\`\`\`python
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey
a, b = X25519PrivateKey.generate(), X25519PrivateKey.generate()
shared = a.exchange(b.public_key())
\`\`\`

## After

\`\`\`python
import oqs

# Key encapsulation
with oqs.KeyEncapsulation("ML-KEM-768") as receiver, oqs.KeyEncapsulation("ML-KEM-768") as sender:
    public_key = receiver.generate_keypair()
    ciphertext, ss_sender = sender.encap_secret(public_key)
    ss_receiver = receiver.decap_secret(ciphertext)
    assert ss_sender == ss_receiver

# Signatures
message = b"hello"
with oqs.Signature("ML-DSA-65") as signer, oqs.Signature("ML-DSA-65") as verifier:
    signer_public_key = signer.generate_keypair()
    signature = signer.sign(message)
    assert verifier.verify(message, signature, signer_public_key)
\`\`\`

## Gotchas

- **Not for production** according to its maintainers; no FIPS validation.
- **Algorithm availability depends on build flags**; check the enabled lists rather than assuming.
- **Secret key export**: \`export_secret_key()\` returns raw bytes that you must protect yourself.
- **Use it to test sizes and speed**, then move the real implementation to a maintained library.

## Verify

\`\`\`python
import oqs
print("ML-KEM-768" in oqs.get_enabled_kem_mechanisms(), "ML-DSA-65" in oqs.get_enabled_sig_mechanisms())
\`\`\`
`,
  },
];
