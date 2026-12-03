// OWNER: knowledge agent. Contract: see ../../types.ts
// Migration guide bodies are Markdown in template literals (escape backticks as \`).

import type { MigrationGuide } from "../../types";

export const NODE_GUIDES: MigrationGuide[] = [
  {
    id: "node-tls-hybrid-kex",
    from: ["ecdh", "x25519", "dh", "tls-legacy"],
    to: ["x25519mlkem768"],
    language: "javascript",
    library: "node:tls / node:https",
    title: "Node.js: get hybrid post-quantum TLS (X25519MLKEM768) by upgrading Node and not pinning curves",
    maturity: "ready",
    body: `## Why

TLS key exchange is the part of your stack that "harvest now, decrypt later" attacks target: anyone who records your traffic today can decrypt it once a large quantum computer exists, unless the handshake used a post-quantum key exchange. The fix in TLS 1.3 is the hybrid group **X25519MLKEM768** (X25519 plus ML-KEM-768, RFC 10024).

Node.js gets it from its bundled OpenSSL. OpenSSL 3.5 and later offer and prefer X25519MLKEM768 by default, so on a recent Node it is usually already on, unless your code pins \`ecdhCurve\`.

| Node.js line | Bundled OpenSSL | Hybrid PQ TLS by default |
|---|---|---|
| 26.x | 3.5.x | Yes |
| 24.x from 24.5.0 | 3.5.x | Yes |
| 22.x from 22.20.0 | 3.5.x | Yes |
| 20.x (end of life April 2026) | 3.0.x | No: OpenSSL 3.0 has no ML-KEM |

Distribution packages and custom builds that link a system OpenSSL follow the system library instead, so check rather than assume.

## Steps

1. Check what you run in each environment (dev, CI, containers, serverless):

   \`\`\`bash
   node -p "process.versions.node + ' / OpenSSL ' + process.versions.openssl"
   # want OpenSSL 3.5.0 or later
   \`\`\`

2. Upgrade to Node 24.5+ / 22.20+ / 26, and update base images (\`node:22\`, \`node:24\` and so on).
3. Search for code that pins key-exchange groups (\`ecdhCurve\`, \`tls.DEFAULT_ECDH_CURVE\`, \`--tls-ecdh-curve\`-style config) and either remove it or put the hybrid first.
4. Keep TLS 1.3 enabled. Hybrid groups exist only in TLS 1.3, so a server forced to TLS 1.2 (\`maxVersion: 'TLSv1.2'\`) can never negotiate them.

## Before

\`\`\`js
import https from 'node:https';

// Pinning classical curves silently disables the post-quantum hybrid.
const server = https.createServer(
  { key, cert, ecdhCurve: 'P-256:P-384', maxVersion: 'TLSv1.2' },
  app,
);
\`\`\`

## After

\`\`\`js
import https from 'node:https';

const server = https.createServer(
  {
    key,
    cert,
    minVersion: 'TLSv1.2',
    // Option A (recommended): omit ecdhCurve. The default 'auto' uses OpenSSL's
    // defaults, which prefer X25519MLKEM768 on OpenSSL 3.5+.
    // Option B: list groups explicitly, hybrid first.
    ecdhCurve: 'X25519MLKEM768:X25519:P-256:P-384',
  },
  app,
);
\`\`\`

The same applies to clients (\`https.request\`, \`tls.connect\`, undici/fetch agents): with default options on Node 24.5+/22.20+ they offer X25519MLKEM768 to servers.

## Gotchas

- **Unknown group name on old OpenSSL.** On a Node built against OpenSSL older than 3.5, the string \`X25519MLKEM768\` is unknown and creating the secure context throws. Prefer Option A (omit \`ecdhCurve\`) if one codebase must run on several Node versions.
- **Bigger ClientHello.** By default the client sends a 1,216-byte X25519MLKEM768 key share alongside the 32-byte X25519 one, so the ClientHello usually spans two TCP packets. Some old middleboxes, firewalls and load balancers mishandle that and the handshake stalls. Test through your real network path.
- **FIPS mode.** If you need every component FIPS-approved, prefer \`SecP256r1MLKEM768:X25519MLKEM768:...\` (both are offered by OpenSSL 3.5).
- **Terminating proxies.** If TLS ends at a load balancer, CDN or ingress controller, that component decides; see the nginx, Caddy, Cloudflare and AWS ALB guides.
- **Certificates are a separate problem.** Hybrid key exchange protects confidentiality now. Your RSA/ECDSA certificate still authenticates the server, which is fine until a quantum computer exists, and is migrated later.

## Verify

\`\`\`bash
# OpenSSL 3.5+ client: prints the negotiated group
echo | openssl s_client -connect your-host:443 2>/dev/null | grep "Negotiated TLS1.3 group"
# Negotiated TLS1.3 group: X25519MLKEM768

# Or use pqe's checker
npx -y pqe-cli check your-host.example
\`\`\`
`,
  },
  {
    id: "node-native-ml-kem",
    from: ["rsa", "rsa-1024", "ecies", "ecdh", "x25519", "elgamal"],
    to: ["ml-kem-768", "x25519mlkem768"],
    language: "javascript",
    library: "node:crypto",
    title: "Node.js: replace RSA/ECDH key wrapping with ML-KEM-768 using node:crypto (Node 24.7+)",
    maturity: "ready",
    body: `## Why

If your application encrypts data to someone's public key (RSA-OAEP key wrapping, ECIES, "sealed boxes", ECDH followed by AES), anyone who stores the ciphertext can decrypt it once a large quantum computer exists. ML-KEM (FIPS 203) is the standard replacement: it is a **key encapsulation mechanism**. Instead of encrypting your data key with the public key, you ask ML-KEM for a fresh 32-byte shared secret plus a ciphertext that only the private-key holder can open. You then derive a symmetric key from that secret and encrypt the data with AES-256-GCM.

Node.js has native, OpenSSL-backed ML-KEM in \`node:crypto\`: key generation since 24.7.0, plus \`crypto.encapsulate()\` / \`crypto.decapsulate()\` added in 24.7.0. It requires a Node built with OpenSSL 3.5 or later (all official Node 24 and 26 builds). Node 22 does not have these APIs; use the \`@noble/post-quantum\` guide there.

## Steps

1. Require Node 24.7+ (check \`node -v\`) and OpenSSL 3.5+ (\`process.versions.openssl\`).
2. Generate an ML-KEM-768 key pair for each recipient; publish the public key (SPKI DER or PEM).
3. Sender: \`encapsulate(publicKey)\` gives \`{ sharedKey, ciphertext }\`. Derive an AES key from \`sharedKey\` with HKDF and encrypt the payload with AES-256-GCM. Send \`ciphertext\`, the IV, the GCM tag and the encrypted payload.
4. Recipient: \`decapsulate(privateKey, ciphertext)\` gives the same \`sharedKey\`; derive the same AES key and decrypt.
5. During the transition, consider a hybrid: also run X25519 and feed both secrets into HKDF (see the @noble/post-quantum guide for a worked example), so security never drops below today's.

## Before (RSA-OAEP key wrapping)

\`\`\`js
import { generateKeyPairSync, publicEncrypt, privateDecrypt, randomBytes, constants } from 'node:crypto';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const dataKey = randomBytes(32);
const wrapped = publicEncrypt({ key: publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, dataKey);
const unwrapped = privateDecrypt({ key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, wrapped);
\`\`\`

## After (ML-KEM-768 + HKDF + AES-256-GCM)

\`\`\`js
import {
  generateKeyPairSync, encapsulate, decapsulate, hkdfSync,
  createCipheriv, createDecipheriv, randomBytes,
} from 'node:crypto';

// Recipient, once: generate and publish the public key.
const { publicKey, privateKey } = generateKeyPairSync('ml-kem-768');
const publicPem = publicKey.export({ type: 'spki', format: 'pem' });

// Sender
function seal(recipientPublicKey, plaintext, aad = Buffer.alloc(0)) {
  const { sharedKey, ciphertext: kemCt } = encapsulate(recipientPublicKey);
  const key = Buffer.from(hkdfSync('sha256', sharedKey, Buffer.alloc(0), 'myapp/seal/v1', 32));
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(aad);
  const body = Buffer.concat([c.update(plaintext), c.final()]);
  return { kemCt, iv, tag: c.getAuthTag(), body };
}

// Recipient
function open(privateKey, { kemCt, iv, tag, body }, aad = Buffer.alloc(0)) {
  const sharedKey = decapsulate(privateKey, kemCt);
  const key = Buffer.from(hkdfSync('sha256', sharedKey, Buffer.alloc(0), 'myapp/seal/v1', 32));
  const d = createDecipheriv('aes-256-gcm', key, iv);
  d.setAAD(aad);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]);
}
\`\`\`

## Gotchas

- **Sizes.** ML-KEM-768 encapsulation (public) key: 1,184 bytes. Ciphertext: 1,088 bytes (versus 256 for RSA-2048 OAEP). Shared secret: 32 bytes. Check database columns, message size limits, QR codes and URL parameters.
- **A KEM is not "encrypt with the public key".** You cannot choose the secret; you get one. Wrap your existing data keys by encrypting them with the KEM-derived key if you need to keep them.
- **Decapsulation never throws on a wrong ciphertext.** ML-KEM uses implicit rejection: a tampered or mismatched ciphertext yields a random-looking secret, so the failure shows up as an AES-GCM authentication error. That is by design.
- **Bind context.** Put a protocol label (and ideally the recipient key ID) in the HKDF \`info\` or the AES-GCM AAD so ciphertexts cannot be replayed into another context.
- **Private key storage.** \`privateKey.export({ type: 'pkcs8', format: 'pem' })\` works. Node 26.0+ also supports a 64-byte \`raw-seed\` export and writes seed-only PKCS#8 by default when a seed is available; Node 24 does not have \`raw-seed\`. Most HSMs and cloud KMSs are still adding ML-KEM; check before designing around them.
- **Runtime mismatch.** Code that must also run on Node 22, Deno, Bun or browsers should use \`@noble/post-quantum\` or WebCrypto where available.

## Verify

\`\`\`js
import assert from 'node:assert';
const msg = Buffer.from('hello');
assert.deepEqual(open(privateKey, seal(publicKey, msg)), msg);
console.log(encapsulate(publicKey).ciphertext.length); // 1088
\`\`\`

Run \`npx -y pqe-cli scan .\` afterwards: remaining \`publicEncrypt\`/RSA-OAEP call sites are listed as findings.
`,
  },
  {
    id: "node-noble-hybrid-kem",
    from: ["ecies", "ecdh", "x25519", "rsa", "elgamal"],
    to: ["xwing", "ml-kem-768", "hkdf"],
    language: "typescript",
    library: "@noble/post-quantum",
    title: "JavaScript/TypeScript (any runtime): hybrid X25519 + ML-KEM-768 with @noble/post-quantum",
    maturity: "available-experimental",
    body: `## Why

\`@noble/post-quantum\` is a small pure-JavaScript implementation of ML-KEM (FIPS 203), ML-DSA (FIPS 204) and SLH-DSA (FIPS 205). It runs anywhere JavaScript runs: Node 20/22, Deno, Bun, browsers and edge workers, which makes it the easiest option when you cannot rely on Node 24's native \`node:crypto\` support.

During the transition the recommended pattern is **hybrid**: combine a classical X25519 exchange with ML-KEM-768 so the result is secure if either holds. You can use the library's ready-made X-Wing construction, or build the combiner yourself with HKDF.

Maturity: the library is widely used and carefully written, but its README states it **has not been independently audited**. Prefer an OpenSSL/AWS-LC-backed API (Node 24.7+ \`node:crypto\`, WebCrypto where available) for high-assurance server code.

## Steps

1. \`npm install @noble/post-quantum @noble/curves @noble/hashes\`
2. Decide between X-Wing (option A, a fixed, specified combiner; recommended) and a custom HKDF combiner (option B, if you must interoperate with an existing protocol).
3. Store the recipient's private key as securely as any other private key; publish its public key.
4. Use the 32-byte shared secret only as input to a KDF, then encrypt with AES-256-GCM or ChaCha20-Poly1305.

## Before (X25519 / ECIES-style)

\`\`\`ts
import { x25519 } from '@noble/curves/ed25519.js';

const recipient = x25519.keygen();
const eph = x25519.keygen();
const shared = x25519.getSharedSecret(eph.secretKey, recipient.publicKey); // quantum-vulnerable
\`\`\`

## After, option A: X-Wing (X25519 + ML-KEM-768)

\`\`\`ts
import { XWing } from '@noble/post-quantum/hybrid.js';

const recipient = XWing.keygen();                 // publicKey: 1216 bytes
const { cipherText, sharedSecret } = XWing.encapsulate(recipient.publicKey); // cipherText: 1120 bytes
const recovered = XWing.decapsulate(cipherText, recipient.secretKey);
// sharedSecret and recovered are equal 32-byte keys
\`\`\`

X-Wing is specified in the IETF CFRG draft draft-connolly-cfrg-xwing-kem. Record the draft/library version you deployed so the other side can match it.

## After, option B: explicit HKDF combiner

\`\`\`ts
import { ml_kem768 } from '@noble/post-quantum/ml-kem.js';
import { x25519 } from '@noble/curves/ed25519.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { concatBytes, utf8ToBytes } from '@noble/hashes/utils.js';

// Recipient long-term keys
const pq = ml_kem768.keygen();   // publicKey 1184 B, secretKey 2400 B
const ec = x25519.keygen();

// Sender
const { cipherText, sharedSecret: ssPq } = ml_kem768.encapsulate(pq.publicKey);
const eph = x25519.keygen();
const ssEc = x25519.getSharedSecret(eph.secretKey, ec.publicKey);
// Bind every public value into the derivation (domain separation + transcript)
const info = concatBytes(utf8ToBytes('myapp/hybrid-kem/v1'), eph.publicKey, ec.publicKey, cipherText, pq.publicKey);
const key = hkdf(sha256, concatBytes(ssPq, ssEc), undefined, info, 32);
// send: eph.publicKey (32 B) + cipherText (1088 B)

// Recipient
const ssPq2 = ml_kem768.decapsulate(cipherText, pq.secretKey);
const ssEc2 = x25519.getSharedSecret(ec.secretKey, eph.publicKey);
const key2 = hkdf(sha256, concatBytes(ssPq2, ssEc2), undefined, info, 32);
\`\`\`

## Gotchas

- **API versions.** Code above is for \`@noble/post-quantum\` 0.5.x and \`@noble/curves\`/\`@noble/hashes\` 2.x (note the \`.js\` subpath imports). Argument orders and names have changed between major releases; check the README of the version you install.
- **Do not just XOR or concatenate secrets without a KDF**, and include the ciphertext and public keys in the KDF input. Hand-made combiners are a classic source of subtle bugs, which is why option A exists.
- **Implicit rejection.** \`decapsulate\` returns a pseudo-random secret instead of throwing on a bad ciphertext; you detect tampering when the AEAD fails.
- **Sizes.** Hybrid ciphertext ≈ 1.1 KB and public key ≈ 1.2 KB, versus 32 bytes for X25519 alone.
- **Constant time.** JavaScript engines give weaker side-channel guarantees than native code. That is fine for most client-side and server-side uses, but HSM-grade requirements need a native or hardware implementation.
- **Pre-standard Kyber is not ML-KEM.** Libraries or data created with "Kyber768" round-3 code are not interoperable with FIPS 203 ML-KEM.

## Verify

\`\`\`ts
console.assert(Buffer.from(key).equals(Buffer.from(key2)));
console.assert(cipherText.length === 1088 && pq.publicKey.length === 1184);
\`\`\`
`,
  },
  {
    id: "node-ml-dsa-signatures",
    from: ["ecdsa", "ed25519", "ed448", "rsa", "rsa-1024", "dsa"],
    to: ["ml-dsa-65", "ml-dsa-44", "slh-dsa"],
    language: "javascript",
    library: "node:crypto / @noble/post-quantum",
    title: "Node.js: sign and verify with ML-DSA-65 (node:crypto on Node 24.6+, or @noble/post-quantum)",
    maturity: "ready",
    body: `## Why

ECDSA, Ed25519 and RSA signatures will be forgeable once a large quantum computer exists. Signatures are not exposed to "harvest now, decrypt later", but anything that must stay trustworthy for years (software updates, firmware, documents, long-lived API keys, internal PKI) needs a post-quantum path. ML-DSA (FIPS 204) is the standard general-purpose replacement; ML-DSA-65 is the common default.

Node.js supports ML-DSA natively in \`node:crypto\` from **24.6.0** (key generation, \`crypto.sign\`, \`crypto.verify\`) when built with OpenSSL 3.5+, which all official Node 24 and 26 builds are. \`@noble/post-quantum\` works on any runtime, including Node 22 and browsers.

## Steps

1. Add an algorithm identifier to everything you sign (a header field, a key ID that maps to an algorithm), so verifiers know which algorithm to use. This is the crypto-agility step that makes later swaps cheap.
2. Generate an ML-DSA-65 key pair and distribute the public key alongside (not instead of) the old one.
3. Sign new artifacts with ML-DSA, or with both algorithms during the transition ("dual signing"); teach verifiers to accept either.
4. Once all verifiers understand ML-DSA, stop issuing classical signatures.

## Before

\`\`\`js
import { generateKeyPairSync, sign, verify } from 'node:crypto';

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const sig = sign(null, data, privateKey);           // 64 bytes
const ok = verify(null, data, publicKey, sig);
\`\`\`

## After: node:crypto (Node 24.6+)

\`\`\`js
import { generateKeyPairSync, sign, verify } from 'node:crypto';

const { publicKey, privateKey } = generateKeyPairSync('ml-dsa-65');
const sig = sign(null, data, privateKey);           // algorithm must be null/undefined: 3309 bytes
const ok = verify(null, data, publicKey, sig);

// Optional domain separation (FIPS 204 "context", up to 255 bytes; Node 24.8+):
const sig2 = sign(null, data, { key: privateKey, context: Buffer.from('myapp/release/v1') });
verify(null, data, { key: publicKey, context: Buffer.from('myapp/release/v1') }, sig2);

// Keys export as usual
const spkiPem = publicKey.export({ type: 'spki', format: 'pem' });
\`\`\`

## After: @noble/post-quantum (any runtime)

\`\`\`js
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

const keys = ml_dsa65.keygen();                     // publicKey 1952 B, secretKey 4032 B
const sig = ml_dsa65.sign(data, keys.secretKey);    // 0.5.x argument order: (message, secretKey)
const ok = ml_dsa65.verify(sig, data, keys.publicKey);
\`\`\`

## Gotchas

- **Size.** ML-DSA-65 signatures are 3,309 bytes and public keys 1,952 bytes, against 64 and 32 bytes for Ed25519 and 256 bytes for an RSA-2048 signature. Check HTTP header limits (many proxies cap headers at 8-16 KB), JWT/cookie sizes, database columns (\`VARBINARY(256)\` will not do) and QR codes.
- **Need tiny signatures or extreme conservatism?** FN-DSA (Falcon, FIPS 206) will give ~666-byte signatures but is not final yet. SLH-DSA (FIPS 205) relies only on hashes but signatures are 7.8-50 KB.
- **Context strings must match** on both sides, or verification fails.
- **Pre-hash variants (HashML-DSA) are different algorithms** with different signatures; use plain ML-DSA unless a protocol requires otherwise.
- **HSM/KMS support** for ML-DSA is arriving but uneven; check your provider before moving signing keys.
- **Verifiers first.** Roll out verification support everywhere before switching signers, otherwise old clients reject new artifacts.

## Verify

\`\`\`js
import assert from 'node:assert';
assert.equal(sig.length, 3309);
assert.ok(verify(null, data, publicKey, sig));
assert.ok(!verify(null, Buffer.from('tampered'), publicKey, sig));
\`\`\`
`,
  },
];
