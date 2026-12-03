// OWNER: knowledge agent. Contract: see ../../types.ts
// Migration guide bodies are Markdown in template literals (escape backticks as \`).

import type { MigrationGuide } from "../../types";

export const C_OPENSSL_GUIDES: MigrationGuide[] = [
  {
    id: "openssl-tls-hybrid-groups",
    from: ["ecdh", "x25519", "dh", "tls-legacy"],
    to: ["x25519mlkem768", "secp256r1mlkem768"],
    language: "c",
    library: "OpenSSL 3.5+ (libssl)",
    title: "C/C++ with OpenSSL 3.5+: hybrid post-quantum TLS groups, no oqs-provider needed",
    maturity: "ready",
    body: `## Why

OpenSSL **3.5** (April 2025, a long-term-support release) added native ML-KEM, ML-DSA and SLH-DSA plus the hybrid TLS groups **X25519MLKEM768**, **SecP256r1MLKEM768** and **SecP384r1MLKEM1024**. Its default group list prefers the hybrid and its default client key shares are X25519MLKEM768 and X25519:

\`\`\`text
?*X25519MLKEM768 / ?*X25519:?secp256r1 / ?X448:?secp384r1:?secp521r1 / ?ffdhe2048:?ffdhe3072
\`\`\`

So any program linked against OpenSSL 3.5+ that does not override the groups is already post-quantum for key exchange. You **no longer need the Open Quantum Safe \`oqs-provider\`** for ML-KEM in TLS; remove it unless you need non-NIST algorithms, and note that its pre-standard Kyber group code points are obsolete.

## Steps

1. Check the library your binary actually loads: \`openssl version -a\`, \`ldd ./app | grep -E 'ssl|crypto'\`, or \`OpenSSL_version(OPENSSL_VERSION)\` at runtime.
2. Search the code for \`SSL_CTX_set1_groups_list\`, \`SSL_CTX_set1_curves_list\`, \`SSL_set1_groups*\`, \`SSL_CTX_set_ecdh_auto\`, and config files with \`Groups =\` / \`Curves =\`.
3. Either remove the override or put the hybrid first. OpenSSL 3.5's syntax also lets you extend the defaults with \`DEFAULT\`.
4. Keep TLS 1.3 enabled (\`SSL_CTX_set_max_proto_version(ctx, 0)\` or \`TLS1_3_VERSION\`).

## Before

\`\`\`c
SSL_CTX *ctx = SSL_CTX_new(TLS_server_method());
SSL_CTX_set1_groups_list(ctx, "P-256:P-384");          /* classical only */
SSL_CTX_set_max_proto_version(ctx, TLS1_2_VERSION);    /* no TLS 1.3 = no hybrid */
\`\`\`

## After

\`\`\`c
SSL_CTX *ctx = SSL_CTX_new(TLS_server_method());
SSL_CTX_set_min_proto_version(ctx, TLS1_2_VERSION);
/* Option A: don't call set1_groups at all (OpenSSL 3.5+ defaults prefer X25519MLKEM768). */
/* Option B: explicit list, hybrid first. */
if (SSL_CTX_set1_groups_list(ctx, "X25519MLKEM768:X25519:SecP256r1MLKEM768:P-256:P-384") != 1) {
    /* Fails on OpenSSL < 3.5, which doesn't know the hybrid names. */
    ERR_print_errors_fp(stderr);
}
\`\`\`

System-wide, in \`openssl.cnf\`:

\`\`\`ini
openssl_conf = openssl_init

[openssl_init]
ssl_conf = ssl_sect

[ssl_sect]
system_default = system_default_sect

[system_default_sect]
Groups = X25519MLKEM768:X25519:SecP256r1MLKEM768:P-256:P-384
\`\`\`

## Gotchas

- **ClientHello size and middleboxes.** The hybrid key share makes the ClientHello larger than one typical TCP segment. The OpenSSL manual notes rare failures or timeouts from firewall software; it suggests prepending \`?X25519MLKEM768:\` without a \`*\` so the hybrid is offered only after a HelloRetryRequest, if a specific client population has this problem.
- **Distribution OpenSSL versions.** Many LTS distributions still ship OpenSSL 3.0 or 3.2; statically linking or vendoring 3.5+ may be necessary.
- **FIPS provider.** Whether ML-KEM is available inside a FIPS-validated provider depends on the validated module version you deploy.
- **Pure ML-KEM groups** (MLKEM768, MLKEM1024) also exist; use them only if policy requires non-hybrid (for example CNSA 2.0 profiles use ML-KEM-1024).

## Verify

\`\`\`bash
echo | openssl s_client -connect localhost:443 2>/dev/null | grep "Negotiated TLS1.3 group"
# Negotiated TLS1.3 group: X25519MLKEM768
openssl list -tls-groups    # shows which groups your OpenSSL knows (3.5+)
\`\`\`
`,
  },
  {
    id: "openssl-evp-mlkem-mldsa",
    from: ["rsa", "rsa-1024", "ecdh", "ecies", "ecdsa", "ed25519", "dsa"],
    to: ["ml-kem-768", "ml-dsa-65", "slh-dsa"],
    language: "c",
    library: "OpenSSL 3.5+ (libcrypto EVP)",
    title: "C/C++ with OpenSSL 3.5+: ML-KEM and ML-DSA through the EVP API and the command line",
    maturity: "ready",
    body: `## Why

OpenSSL 3.5+ implements ML-KEM (FIPS 203), ML-DSA (FIPS 204) and SLH-DSA (FIPS 205) in its default provider, reachable through the same EVP APIs you use for RSA and EC. The \`EVP_PKEY_encapsulate\`/\`EVP_PKEY_decapsulate\` KEM API has existed since OpenSSL 3.0, so the code shape is familiar.

## Steps

1. Link against OpenSSL 3.5 or later and check the version at runtime.
2. Generate keys with \`EVP_PKEY_Q_keygen(NULL, NULL, "ML-KEM-768")\` / \`"ML-DSA-65"\`.
3. Encapsulate/decapsulate with the EVP KEM API; sign with \`EVP_PKEY_sign_message_init\` + \`EVP_PKEY_sign\` (or \`EVP_DigestSign*\` as for Ed25519).
4. Store keys as PKCS#8/SPKI PEM (\`PEM_write_bio_PrivateKey\`, \`PEM_write_bio_PUBKEY\`).

## Before

\`\`\`c
EVP_PKEY *rsa = EVP_RSA_gen(2048);
/* ... EVP_PKEY_encrypt with RSA-OAEP to wrap a data key ... */
\`\`\`

## After: ML-KEM-768 encapsulation

\`\`\`c
#include <openssl/evp.h>

EVP_PKEY *kem = EVP_PKEY_Q_keygen(NULL, NULL, "ML-KEM-768");

/* Sender (with the recipient's public key) */
EVP_PKEY_CTX *ectx = EVP_PKEY_CTX_new_from_pkey(NULL, kem, NULL);
unsigned char *ct = NULL, *ss = NULL;
size_t ctlen = 0, sslen = 0;
EVP_PKEY_encapsulate_init(ectx, NULL);
EVP_PKEY_encapsulate(ectx, NULL, &ctlen, NULL, &sslen);   /* sizes: 1088, 32 */
ct = OPENSSL_malloc(ctlen);
ss = OPENSSL_malloc(sslen);
EVP_PKEY_encapsulate(ectx, ct, &ctlen, ss, &sslen);

/* Recipient (with the private key) */
EVP_PKEY_CTX *dctx = EVP_PKEY_CTX_new_from_pkey(NULL, kem, NULL);
unsigned char ss2[32];
size_t ss2len = sizeof(ss2);
EVP_PKEY_decapsulate_init(dctx, NULL);
EVP_PKEY_decapsulate(dctx, ss2, &ss2len, ct, ctlen);
/* ss == ss2: feed into HKDF (EVP_KDF "HKDF") to derive an AES-256-GCM key */
\`\`\`

## After: ML-DSA-65 signature

\`\`\`c
EVP_PKEY *key = EVP_PKEY_Q_keygen(NULL, NULL, "ML-DSA-65");
EVP_PKEY_CTX *sctx = EVP_PKEY_CTX_new_from_pkey(NULL, key, NULL);
EVP_SIGNATURE *alg = EVP_SIGNATURE_fetch(NULL, "ML-DSA-65", NULL);
size_t siglen = 0;
EVP_PKEY_sign_message_init(sctx, alg, NULL);         /* params may carry a "context-string" */
EVP_PKEY_sign(sctx, NULL, &siglen, msg, msglen);      /* 3309 */
unsigned char *sig = OPENSSL_malloc(siglen);
EVP_PKEY_sign(sctx, sig, &siglen, msg, msglen);
EVP_SIGNATURE_free(alg);
\`\`\`

Check every return value (\`<= 0\` means failure) in real code; it is omitted above for brevity.

## Command line

\`\`\`bash
openssl genpkey -algorithm ML-DSA-65 -out mldsa.key
openssl pkey -in mldsa.key -pubout -out mldsa.pub
openssl pkeyutl -sign -rawin -inkey mldsa.key -in msg.txt -out msg.sig
openssl pkeyutl -verify -rawin -pubin -inkey mldsa.pub -in msg.txt -sigfile msg.sig

openssl genpkey -algorithm ML-KEM-768 -out kem.key
openssl pkey -in kem.key -pubout -out kem.pub
openssl pkeyutl -encap -pubin -inkey kem.pub -out ct.bin -secret ss1.bin
openssl pkeyutl -decap -inkey kem.key -in ct.bin -secret ss2.bin
cmp ss1.bin ss2.bin && echo same-secret
\`\`\`

## Gotchas

- **Private key formats.** OpenSSL can store ML-KEM/ML-DSA private keys as seed, expanded key, or both; provider parameters such as \`ml-kem.retain_seed\` and \`ml-kem.prefer_seed\` control this. Other tools (Cloudflare uploads, some HSMs, other libraries) may require the seed-only form, so test interop.
- **Implicit rejection** in ML-KEM: a bad ciphertext yields a random secret, not an error.
- **Sizes**: ML-KEM-768 ct 1,088 B / ek 1,184 B; ML-DSA-65 sig 3,309 B / pk 1,952 B.
- **oqs-provider** is no longer needed for these algorithms; loading both can cause name clashes. Remove it unless you need other algorithms.
- **HSMs via PKCS#11** need vendor support for the new mechanisms; check before moving keys.

## Verify

\`\`\`bash
openssl list -kem-algorithms | grep -i ml-kem
openssl list -signature-algorithms | grep -i ml-dsa
\`\`\`
`,
  },
  {
    id: "openssl-mldsa-private-pki",
    from: ["x509-rsa-cert", "x509-ec-cert", "x509-ed25519-cert"],
    to: ["ml-dsa-65", "ml-dsa-87", "x509-pq-cert"],
    language: "config",
    library: "OpenSSL 3.5+ (certificates)",
    title: "Private PKI: issue ML-DSA certificates with OpenSSL 3.5+ (RFC 9881), and know where they work",
    maturity: "available-experimental",
    body: `## Why

Certificates authenticate servers, clients, devices and code. A quantum computer could recover a CA's or server's private key from its RSA/ECDSA public key and impersonate it. RFC 9881 standardises ML-DSA keys and signatures in X.509, and OpenSSL 3.5+ can create such certificates. The **public web** is not there yet: publicly trusted CAs do not issue ML-DSA certificates and browsers are exploring other designs (for example Merkle Tree Certificates). **Private PKI** (service mesh, IoT, internal mTLS, code signing) is where you can start, especially for long-lived roots.

## Steps

1. Inventory certificates and their lifetimes: \`npx -y pqe-cli scan .\` finds certificates and keys in repositories; also export from your CA and secret stores.
2. Start with a lab CA hierarchy using ML-DSA-87 (root) and ML-DSA-65 (intermediate / leaf), and test every relying party.
3. Keep classical chains in parallel until all clients can validate ML-DSA (dual hierarchies, or separate endpoints).
4. Plan HSM support for the root key before production.

## Before

\`\`\`bash
openssl req -x509 -newkey rsa:2048 -nodes -keyout ca.key -out ca.pem -days 3650 -subj "/CN=Example Root"
\`\`\`

## After

\`\`\`bash
# Root CA
openssl req -x509 -newkey ML-DSA-87 -nodes -keyout root.key -out root.pem \\
  -days 3650 -subj "/CN=Example PQ Root" \\
  -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign"

# Leaf key + CSR, signed by the root
openssl req -new -newkey ML-DSA-65 -nodes -keyout leaf.key -out leaf.csr -subj "/CN=svc.internal"
openssl x509 -req -in leaf.csr -CA root.pem -CAkey root.key -days 90 -out leaf.pem \\
  -extfile <(printf "subjectAltName=DNS:svc.internal\\nextendedKeyUsage=serverAuth")

openssl x509 -in leaf.pem -noout -text | grep "Signature Algorithm"   # ML-DSA-87 (issuer's)
openssl verify -CAfile root.pem leaf.pem
\`\`\`

## Gotchas

- **Client support is the bottleneck.** TLS stacks, language runtimes, proxies, browsers and HSMs must all understand ML-DSA. Today that means OpenSSL 3.5+, BoringSSL/AWS-LC-based stacks, Go 1.27+ (\`crypto/x509\`, TLS 1.3 signature schemes), pyca/cryptography 49+, .NET 10 (with OS support) and others; test each.
- **ML-DSA in TLS needs TLS 1.3.**
- **Size.** Each ML-DSA-65 certificate carries a ~1.9 KB public key and a 3.3 KB signature; a three-certificate chain adds roughly 10-15 KB to every full handshake. Keep chains short.
- **Composite / hybrid certificates** (ML-DSA combined with RSA or ECDSA in one certificate) are being standardised in the IETF LAMPS working group; tooling support varies.
- **Revocation and CT** infrastructure (OCSP responders, CRL tooling, logs) must also handle the new algorithms.

## Verify

\`openssl verify\` as above, then connect each real client (\`curl\`, your service mesh sidecar, your SDKs) to a test server presenting the ML-DSA chain.
`,
  },
];
