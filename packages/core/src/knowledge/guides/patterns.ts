// OWNER: knowledge agent. Contract: see ../../types.ts
// Migration guide bodies are Markdown in template literals (escape backticks as \`).

import type { MigrationGuide } from "../../types";

export const PATTERNS_GUIDES: MigrationGuide[] = [
  {
    id: "crypto-agility-pattern",
    from: ["rsa", "ecdsa", "ecdh", "x25519", "ed25519", "ecies", "jwt-rs256", "jwt-es256"],
    to: ["ml-kem-768", "ml-dsa-65", "x25519mlkem768"],
    language: "typescript",
    library: "any (design pattern)",
    title: "Crypto-agility: put cryptography behind an interface so the post-quantum swap is a config change",
    maturity: "ready",
    body: `## Why

Most of the cost of a cryptographic migration is not the new algorithm, it is finding and changing every place that hard-codes the old one: \`RSA.generate(2048)\` in five services, signatures stored without saying which algorithm made them, database columns sized for 256-byte signatures. **Crypto-agility** means you can change algorithms through configuration and a rollout, not a rewrite. NIST's guidance on the post-quantum transition (NIST IR 8547, and its crypto-agility work in CSWP 39) treats it as a core requirement because more transitions will follow.

## The pattern

1. **One module owns cryptography.** Application code calls \`seal()\`, \`open()\`, \`sign()\`, \`verify()\`, never a library primitive directly.
2. **Every output is self-describing.** Ciphertexts, signatures and keys carry an algorithm identifier (and key ID) in a versioned envelope.
3. **Verifiers/decryptors accept a set; producers use one.** Readers support old and new algorithms during the transition; writers switch by configuration.
4. **Keys are looked up by ID** from a key store or KMS, so rotating keys and algorithms is the same operation.
5. **Sizes are not assumed.** Storage and protocols allow kilobyte-sized keys, ciphertexts and signatures.

## Before

\`\`\`ts
import { sign as edSign, createPrivateKey } from 'node:crypto';

// Algorithm and key format hard-coded at every call site; signature stored bare.
const sig = edSign(null, payload, createPrivateKey(process.env.SIGNING_KEY!));
await db.insert({ payload, sig: sig.toString('base64') });
\`\`\`

## After

\`\`\`ts
// crypto/signer.ts: the only file that knows algorithms.
import { sign, verify, KeyObject } from 'node:crypto';

export type SigAlg = 'Ed25519' | 'ML-DSA-65';
export interface SignedEnvelope { v: 1; alg: SigAlg; kid: string; sig: string } // base64

interface KeyRecord { kid: string; alg: SigAlg; privateKey?: KeyObject; publicKey: KeyObject }

export class Signer {
  constructor(
    private readonly keys: Map<string, KeyRecord>,
    private readonly activeKid: string,          // from configuration
    private readonly acceptAlgs: Set<SigAlg>,    // from configuration
  ) {}

  sign(data: Buffer): SignedEnvelope {
    const k = this.keys.get(this.activeKid)!;
    // Ed25519 and ML-DSA both take a null digest in node:crypto (ML-DSA: Node 24.6+)
    return { v: 1, alg: k.alg, kid: k.kid, sig: sign(null, data, k.privateKey!).toString('base64') };
  }

  verify(data: Buffer, env: SignedEnvelope): boolean {
    if (!this.acceptAlgs.has(env.alg)) return false;
    const k = this.keys.get(env.kid);
    if (!k || k.alg !== env.alg) return false;   // never trust alg without the key's own record
    return verify(null, data, k.publicKey, Buffer.from(env.sig, 'base64'));
  }
}

// Call sites never mention an algorithm:
const env = signer.sign(payload);
await db.insert({ payload, signature: JSON.stringify(env) });   // TEXT/JSONB column, not VARCHAR(100)
\`\`\`

Migration then becomes: deploy verifiers with \`acceptAlgs = {Ed25519, ML-DSA-65}\` → add an ML-DSA key → switch \`activeKid\` → re-sign or expire old data → drop Ed25519 from \`acceptAlgs\`.

## Gotchas

- **Do not let the message choose the algorithm.** The verifier must check that the key ID's registered algorithm matches the envelope (JWT "alg confusion" bugs come from skipping this).
- **Downgrade protection.** Once everything supports the new algorithm, remove the old one from the accept list; otherwise attackers who can forge the old one still win.
- **Hybrid/dual signatures** (both classical and PQ) fit the same envelope: \`alg: 'Ed25519+ML-DSA-65'\` with two signatures, verified with AND semantics.
- **Inventory first.** You can't wrap what you haven't found: \`npx -y pqe-cli scan . --cbom -o cbom.json\` produces a CycloneDX cryptography bill of materials to track progress.
- **Sizes**: ML-DSA-65 signatures are 3,309 bytes; ML-KEM-768 ciphertexts 1,088 bytes. Use TEXT/BLOB/JSONB columns, and test message-size limits (queues, headers, cookies, MTU-sensitive UDP protocols).

## Verify

Write a test that signs with one algorithm and verifies after flipping \`activeKid\`, and a test that an envelope claiming an algorithm not registered for its \`kid\` is rejected. Re-run \`npx -y pqe-cli scan .\` and confirm crypto primitives appear only in the crypto module.
`,
  },
  {
    id: "legacy-hashes-node",
    from: ["md5", "sha1", "hmac-md5", "hmac-sha1"],
    to: ["sha-256", "argon2", "hmac-sha256"],
    language: "javascript",
    library: "node:crypto",
    title: "Node.js: replace MD5 and SHA-1 (hashes, HMACs and password hashing)",
    maturity: "ready",
    body: `## Why

MD5 and SHA-1 are broken by ordinary computers: collisions are cheap (seconds for MD5; demonstrated in practice for SHA-1, including chosen-prefix collisions). They must not be used for signatures, certificates, integrity against attackers, or passwords. This is not a quantum problem, it is a today problem, and fixing it is usually quick.

Choose the replacement by **purpose**:

| Purpose | Use |
|---|---|
| Integrity / fingerprints / content addressing | SHA-256 (or SHA-384/512, SHA3-256) |
| Message authentication with a key | HMAC-SHA-256 |
| Password storage | Argon2id (or scrypt; bcrypt is acceptable) — never a plain hash |
| Non-security checksums (cache keys, dedup with no attacker) | MD5 is tolerable, but SHA-256 avoids scanner noise and future misuse |

## Before

\`\`\`js
import { createHash, createHmac } from 'node:crypto';

const etag = createHash('md5').update(body).digest('hex');
const sig = createHmac('sha1', secret).update(payload).digest('hex');
const pwHash = createHash('sha1').update(password + salt).digest('hex'); // never do this
\`\`\`

## After

\`\`\`js
import { createHash, createHmac, timingSafeEqual, scrypt, randomBytes } from 'node:crypto';
import { promisify } from 'node:util';

const etag = createHash('sha256').update(body).digest('hex');

const sig = createHmac('sha256', secret).update(payload).digest();
const expected = Buffer.from(receivedSignatureHex, 'hex');
const ok = expected.length === sig.length && timingSafeEqual(expected, sig); // constant-time compare

// Passwords: Argon2id via a maintained package (e.g. \`argon2\`), or scrypt built into Node:
const salt = randomBytes(16);
const hash = await promisify(scrypt)(password, salt, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });
// store: algorithm id + params + salt + hash, e.g. "scrypt$17$8$1$<salt b64>$<hash b64>"
\`\`\`

## Gotchas

- **Stored data**: existing MD5/SHA-1 digests (file manifests, dedup tables) need a migration plan: dual-write both hashes, backfill, then switch reads.
- **Password migration**: you cannot re-hash without the password. Re-hash on next successful login, or wrap the old hash (\`argon2id(sha1(password))\`) immediately and mark the record.
- **Interop**: external APIs that require HMAC-SHA1 (some webhooks, OAuth 1.0a, TOTP authenticator apps) may force you to keep it at that boundary; HMAC-SHA1 is not broken in the way plain SHA-1 is.
- **Git** still uses SHA-1 object IDs by default (with collision detection); that is outside your code.
- **scrypt memory**: \`N=2^17, r=8\` needs about 128 MiB, so raise \`maxmem\` (default 32 MiB) as shown, and size your servers accordingly.

## Verify

\`npx -y pqe-cli scan .\` should no longer report \`md5\`/\`sha1\` findings outside allow-listed boundaries; add a unit test that the HMAC output length is 32 bytes.
`,
  },
  {
    id: "legacy-hashes-python",
    from: ["md5", "sha1", "hmac-md5", "hmac-sha1", "pbkdf2"],
    to: ["sha-256", "hmac-sha256", "argon2"],
    language: "python",
    library: "hashlib / hmac / argon2-cffi",
    title: "Python: replace MD5 and SHA-1, and store passwords with Argon2id",
    maturity: "ready",
    body: `## Why

MD5 and SHA-1 collisions are practical with ordinary computers, so they are unsafe for signatures, integrity against attackers and password storage. Pick the replacement by purpose: SHA-256 for integrity, HMAC-SHA-256 for keyed authentication, Argon2id for passwords.

## Before

\`\`\`python
import hashlib, hmac

digest = hashlib.md5(data).hexdigest()
tag = hmac.new(secret, payload, hashlib.sha1).hexdigest()
pw = hashlib.sha1((password + salt).encode()).hexdigest()   # never do this
\`\`\`

## After

\`\`\`python
import hashlib, hmac

digest = hashlib.sha256(data).hexdigest()

tag = hmac.new(secret, payload, hashlib.sha256).digest()
ok = hmac.compare_digest(tag, received_tag)                 # constant time

# Passwords: pip install argon2-cffi
from argon2 import PasswordHasher
ph = PasswordHasher()                                       # Argon2id with RFC 9106 low-memory defaults
stored = ph.hash(password)                                  # encodes params + salt + hash
ph.verify(stored, password)                                 # raises on mismatch
if ph.check_needs_rehash(stored):
    stored = ph.hash(password)
\`\`\`

If you need MD5 for a non-security purpose (e.g. a legacy cache key), say so explicitly: \`hashlib.md5(data, usedforsecurity=False)\` (Python 3.9+). It also keeps FIPS-mode systems from rejecting the call.

## Gotchas

- **PBKDF2** (\`hashlib.pbkdf2_hmac\`) is acceptable when FIPS is required; use SHA-256 with at least 600,000 iterations (OWASP guidance) and a 16-byte random salt.
- **Migrating passwords**: re-hash on next login, or wrap old hashes (\`argon2id(old_sha1_hex)\`) right away and flag the records.
- **Django/Flask-Security** etc. have their own hasher settings (\`PASSWORD_HASHERS\`); put Argon2 first rather than calling hashlib yourself.
- **External protocols** that mandate HMAC-SHA1 (TOTP apps, some webhooks) can stay at that boundary.

## Verify

\`npx -y pqe-cli scan .\` should show no remaining \`md5\`/\`sha1\` findings outside intentional, documented spots.
`,
  },
  {
    id: "legacy-ciphers-node",
    from: ["des", "3des", "rc4", "blowfish", "aes-ecb", "aes-128"],
    to: ["aes-256", "chacha20-poly1305"],
    language: "javascript",
    library: "node:crypto",
    title: "Node.js: replace DES/3DES/RC4/Blowfish/ECB (and AES-128 for long-lived data) with AES-256-GCM",
    maturity: "ready",
    body: `## Why

DES (56-bit key) can be brute-forced; Triple DES and Blowfish have 64-bit blocks that leak data after a few tens of gigabytes (Sweet32); RC4 output is biased; ECB mode reveals patterns and has no integrity. None of these is a quantum issue: they are weak today. The fix is an **authenticated** cipher: AES-256-GCM or ChaCha20-Poly1305. AES-128-GCM is still acceptable (NIST treats AES-128 as post-quantum Security Category 1), but AES-256 adds margin for data that must stay secret for decades and is required by CNSA 2.0.

## Before

\`\`\`js
import { createCipheriv } from 'node:crypto';

const c1 = createCipheriv('des-ede3-cbc', key24, iv8);        // 3DES
const c2 = createCipheriv('aes-128-ecb', key16, null);         // ECB: patterns + no integrity
const c3 = createCipheriv('bf-cbc', key, iv8);                 // Blowfish
\`\`\`

## After

\`\`\`js
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

function encrypt(key32, plaintext, aad = Buffer.alloc(0)) {
  const iv = randomBytes(12);                                  // unique per encryption with the same key
  const c = createCipheriv('aes-256-gcm', key32, iv);
  c.setAAD(aad);
  const ct = Buffer.concat([c.update(plaintext), c.final()]);
  return Buffer.concat([Buffer.from([1]), iv, c.getAuthTag(), ct]); // version byte | iv | tag | ct
}

function decrypt(key32, blob, aad = Buffer.alloc(0)) {
  if (blob[0] !== 1) throw new Error('unknown format version');
  const iv = blob.subarray(1, 13), tag = blob.subarray(13, 29), ct = blob.subarray(29);
  const d = createDecipheriv('aes-256-gcm', key32, iv);
  d.setAAD(aad);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]);             // throws if tampered
}
\`\`\`

\`'chacha20-poly1305'\` (with \`authTagLength: 16\`) is a good alternative on CPUs without AES acceleration.

## Gotchas

- **Never reuse an IV/nonce with the same GCM key.** Random 96-bit IVs are fine up to about 2^32 messages per key; rotate keys before that, or use a counter.
- **Keys must be random 32-byte values**, not passwords. Derive from passwords with scrypt/Argon2, and from shared secrets with HKDF.
- **Existing data**: keep a decrypt-only path for the old format (the version byte makes this easy), re-encrypt on read or in a batch job, then delete the old path.
- **Tag check**: always call \`setAuthTag\` before \`final()\`; skipping it removes the integrity guarantee.
- **Legacy algorithms may be unavailable**: OpenSSL 3 moves DES, Blowfish and RC4 to the "legacy" provider, so old code may already fail on new Node versions.

## Verify

Round-trip test, a tamper test (flip one byte, expect an exception), then \`npx -y pqe-cli scan .\` to confirm no \`des\`, \`3des\`, \`rc4\`, \`blowfish\` or \`aes-ecb\` findings remain.
`,
  },
  {
    id: "legacy-ciphers-python",
    from: ["des", "3des", "rc4", "blowfish", "aes-ecb", "aes-128"],
    to: ["aes-256", "chacha20-poly1305"],
    language: "python",
    library: "cryptography (pyca) AEAD",
    title: "Python: replace DES/3DES/RC4/Blowfish/ECB with AES-256-GCM or ChaCha20-Poly1305",
    maturity: "ready",
    body: `## Why

These ciphers and modes are weak against today's computers (small keys, 64-bit blocks, biased keystreams, or no integrity). Use an AEAD from pyca/cryptography, which handles the mode and authentication correctly.

## Before

\`\`\`python
from Crypto.Cipher import DES3, AES      # PyCryptodome
c1 = DES3.new(key24, DES3.MODE_CBC, iv8)
c2 = AES.new(key16, AES.MODE_ECB)          # patterns leak, no integrity
\`\`\`

## After

\`\`\`python
import os
from cryptography.hazmat.primitives.ciphers.aead import AESGCM, ChaCha20Poly1305

key = AESGCM.generate_key(bit_length=256)  # store in a KMS / secret manager
aead = AESGCM(key)                         # or ChaCha20Poly1305(ChaCha20Poly1305.generate_key())

nonce = os.urandom(12)                     # never reuse with the same key
blob = b"\\x01" + nonce + aead.encrypt(nonce, plaintext, aad)   # version | nonce | ct+tag

def decrypt(blob: bytes, aad: bytes) -> bytes:
    assert blob[0] == 1, "unknown format"
    return aead.decrypt(blob[1:13], blob[13:], aad)            # raises InvalidTag if tampered
\`\`\`

## Gotchas

- **Nonce reuse** with AES-GCM is catastrophic; random 96-bit nonces are fine for up to roughly 2^32 messages per key. \`AESGCMSIV\` (pyca 42+) tolerates accidental reuse better.
- **Do not hand-roll CBC + HMAC** unless you must interoperate; if you must, encrypt-then-MAC with separate keys.
- **Password-derived keys** need scrypt/Argon2 (\`cryptography.hazmat.primitives.kdf.scrypt.Scrypt\`), not a hash of the password.
- **Old data**: keep a decrypt-only path for the legacy format, re-encrypt, then remove it.
- **PyCryptodome** offers \`AES.MODE_GCM\` too if you can't switch libraries; the same nonce rules apply.

## Verify

Round-trip and tamper tests, then \`npx -y pqe-cli scan .\`.
`,
  },
  {
    id: "legacy-crypto-java",
    from: ["md5", "sha1", "des", "3des", "rc4", "blowfish", "aes-ecb"],
    to: ["sha-256", "aes-256"],
    language: "java",
    library: "JCA (javax.crypto / java.security)",
    title: "Java: fix Cipher.getInstance(\"AES\") (it means ECB), DES/3DES, MD5 and SHA-1",
    maturity: "ready",
    body: `## Why

The most common Java crypto bug is \`Cipher.getInstance("AES")\`: with the default SunJCE provider that means **AES/ECB/PKCS5Padding**, which leaks patterns and has no integrity. DES/3DES/RC4/Blowfish and MD5/SHA-1 are weak against ordinary computers. Fixing these is quick and independent of the post-quantum work.

## Before

\`\`\`java
Cipher c = Cipher.getInstance("AES");                  // = AES/ECB/PKCS5Padding
Cipher d = Cipher.getInstance("DESede/CBC/PKCS5Padding");
MessageDigest md = MessageDigest.getInstance("MD5");
\`\`\`

## After

\`\`\`java
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import java.security.*;

KeyGenerator kg = KeyGenerator.getInstance("AES");
kg.init(256);
SecretKey key = kg.generateKey();

byte[] iv = new byte[12];
SecureRandom.getInstanceStrong().nextBytes(iv);        // or new SecureRandom()
Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
c.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(128, iv));
c.updateAAD(aad);
byte[] ct = c.doFinal(plaintext);                      // ciphertext || 16-byte tag
// store iv + ct (+ a format version byte)

MessageDigest sha = MessageDigest.getInstance("SHA-256");
Mac mac = Mac.getInstance("HmacSHA256");
\`\`\`

## Gotchas

- **Always spell out the full transformation** (\`algorithm/mode/padding\`); provider defaults differ.
- **GCM IVs** must be unique per key; the JDK refuses to reuse the same key+IV pair on one encrypting \`Cipher\` instance, but cannot protect you across instances.
- **\`getInstanceStrong()\` may block** on some Linux configurations; \`new SecureRandom()\` is fine for IVs and keys.
- **Passwords**: use a dedicated password hashing library (Argon2id, e.g. via Bouncy Castle or Spring Security's \`Argon2PasswordEncoder\`), not \`MessageDigest\`.
- **Legacy data**: keep a decrypt-only path for old formats, then re-encrypt.

## Verify

Round-trip test plus tamper test (\`AEADBadTagException\` expected), then \`npx -y pqe-cli scan .\`.
`,
  },
  {
    id: "insecure-random-js",
    from: ["insecure-random"],
    to: [],
    language: "javascript",
    library: "node:crypto / Web Crypto",
    title: "JavaScript: replace Math.random() for tokens, IDs and keys with a CSPRNG",
    maturity: "ready",
    body: `## Why

\`Math.random()\` is designed to be fast, not unpredictable. V8's generator (xorshift128+) can be reconstructed from a handful of outputs, so tokens built from it (password-reset links, session IDs, API keys, invite codes, nonces) can be predicted. Use a cryptographically secure random number generator (CSPRNG). Quantum computers are irrelevant here; this is a classical bug.

## Before

\`\`\`js
const token = Math.random().toString(36).slice(2);
const otp = Math.floor(Math.random() * 1_000_000);
\`\`\`

## After

\`\`\`js
import { randomBytes, randomInt, randomUUID } from 'node:crypto';

const token = randomBytes(32).toString('base64url');   // 256-bit token
const otp = randomInt(0, 1_000_000).toString().padStart(6, '0'); // unbiased
const id = randomUUID();                               // v4 UUID from the CSPRNG

// Browsers, Deno, Bun, workers and Node 19+ (global Web Crypto):
const bytes = crypto.getRandomValues(new Uint8Array(32));
const uuid = crypto.randomUUID();
\`\`\`

## Gotchas

- **Avoid modulo bias**: \`bytes[0] % 10\` is biased; use \`randomInt\` or rejection sampling.
- **Libraries**: check ID/token packages (\`nanoid\` is CSPRNG-backed; some older "shortid"-style packages are not).
- **Math.random() is fine** for games, jitter, sampling and UI effects; the scanner may flag those, so mark them as accepted.
- **Store only hashes of long-lived tokens** (e.g. SHA-256 of an API key) so a database leak doesn't leak usable tokens.

## Verify

\`npx -y pqe-cli scan .\` reports remaining \`Math.random()\` uses in security-looking contexts; review each.
`,
  },
  {
    id: "insecure-random-python",
    from: ["insecure-random"],
    to: [],
    language: "python",
    library: "secrets (stdlib)",
    title: "Python: use secrets, not random, for tokens, passwords and keys",
    maturity: "ready",
    body: `## Why

Python's \`random\` module is a Mersenne Twister: after observing 624 32-bit outputs, an attacker can predict all future ones. The \`secrets\` module (Python 3.6+) uses the operating system's CSPRNG and is the right tool for anything security-related.

## Before

\`\`\`python
import random, string
token = "".join(random.choice(string.ascii_letters + string.digits) for _ in range(20))
otp = random.randint(0, 999999)
\`\`\`

## After

\`\`\`python
import secrets, string

token = secrets.token_urlsafe(32)                    # 32 random bytes, URL-safe text
key = secrets.token_bytes(32)                        # e.g. an AES-256 key
otp = f"{secrets.randbelow(1_000_000):06d}"
alphabet = string.ascii_letters + string.digits
password = "".join(secrets.choice(alphabet) for _ in range(20))
ok = secrets.compare_digest(a, b)                    # constant-time comparison
\`\`\`

## Gotchas

- **\`random.SystemRandom()\`** is also OS-backed, but \`secrets\` is clearer.
- **NumPy's \`np.random\`** is not cryptographic either.
- **\`uuid.uuid4()\`** uses \`os.urandom\` and is fine for unguessable IDs.
- **\`random\` is fine** for simulations, sampling and tests; mark those as accepted in scan results.

## Verify

\`npx -y pqe-cli scan .\` and grep for \`import random\` in security-relevant modules.
`,
  },
  {
    id: "insecure-random-go",
    from: ["insecure-random"],
    to: [],
    language: "go",
    library: "crypto/rand",
    title: "Go: use crypto/rand, not math/rand, for secrets",
    maturity: "ready",
    body: `## Why

\`math/rand\` and \`math/rand/v2\` are not designed to be unpredictable (\`math/rand/v2\`'s ChaCha8 source is better, but the package documentation still says not to use it for security-sensitive work). Keys, tokens and nonces must come from \`crypto/rand\`.

## Before

\`\`\`go
import "math/rand"

b := make([]byte, 32)
rand.Read(b) // deprecated and not secure
token := fmt.Sprintf("%x", b)
\`\`\`

## After

\`\`\`go
import (
	"crypto/rand"
	"encoding/base64"
	"math/big"
)

token := rand.Text()          // Go 1.24+: 26-character base32 string, 128 bits of entropy

b := make([]byte, 32)
_, _ = rand.Read(b)           // since Go 1.24 crypto/rand.Read never returns an error (it crashes the program on failure)
key := b

n, err := rand.Int(rand.Reader, big.NewInt(1_000_000)) // unbiased number in [0, 1e6)
_ = base64.RawURLEncoding.EncodeToString(key)
\`\`\`

## Gotchas

- **Import aliases**: files importing both packages often alias one; make sure security code uses \`crypto/rand\`.
- **\`math/rand\` is fine** for jitter, shuffling test data and simulations.

## Verify

\`go vet\` won't catch this; \`npx -y pqe-cli scan .\` flags \`math/rand\` in security-looking code.
`,
  },
  {
    id: "insecure-random-java",
    from: ["insecure-random"],
    to: [],
    language: "java",
    library: "java.security.SecureRandom",
    title: "Java/Kotlin: use SecureRandom, not java.util.Random or Math.random(), for secrets",
    maturity: "ready",
    body: `## Why

\`java.util.Random\` is a 48-bit linear congruential generator: two outputs are enough to recover its state and predict everything after. \`Math.random()\` and \`ThreadLocalRandom\` are not cryptographic either. Use \`java.security.SecureRandom\`.

## Before

\`\`\`java
Random r = new Random();
String token = Long.toHexString(r.nextLong());
\`\`\`

## After

\`\`\`java
import java.security.SecureRandom;
import java.util.Base64;

SecureRandom rng = new SecureRandom();        // reuse one instance; thread-safe
byte[] bytes = new byte[32];
rng.nextBytes(bytes);
String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
int otp = rng.nextInt(1_000_000);            // unbiased bound
\`\`\`

Kotlin: \`java.security.SecureRandom()\` the same way; \`kotlin.random.Random\` is not cryptographic.

## Gotchas

- **Don't seed SecureRandom with a constant**; with some algorithms an explicit seed replaces the OS entropy.
- **\`SecureRandom.getInstanceStrong()\`** can block on some Linux setups; the default constructor is fine for tokens and keys.
- **\`UUID.randomUUID()\`** uses SecureRandom and is fine for unguessable IDs.

## Verify

\`npx -y pqe-cli scan .\` flags \`java.util.Random\` / \`Math.random()\` in security-looking code.
`,
  },
  {
    id: "rsa-small-keys-now",
    from: ["rsa-1024", "dsa", "dh"],
    to: ["ml-kem-768", "ml-dsa-65", "x25519mlkem768", "rsa"],
    language: "other",
    library: "any (OpenSSL, node:crypto, cryptography, JCA, Go)",
    title: "RSA keys under 2048 bits (and DSA, small DH groups): replace them now",
    maturity: "ready",
    body: `## Why

RSA-1024 gives about 80 bits of security and NIST disallowed it for signatures and key establishment back in 2013. 512-bit keys are factored routinely; 1024-bit keys are assumed breakable by well-resourced attackers. DSA is no longer approved for signing in FIPS 186-5, and Diffie-Hellman groups under 2048 bits are weak (Logjam). These are **classical** failures: fix them now, without waiting for post-quantum tooling.

**Where to go:**
- Key exchange / encryption: hybrid **X25519MLKEM768** in TLS, **ML-KEM-768** at the application level.
- Signatures: **ML-DSA-65** where your stack supports it.
- If PQ isn't available yet in a given system: RSA-3072 (128-bit classical) or ECDSA P-256 / Ed25519 as a stopgap, accepting a second migration later.

## Before

\`\`\`bash
openssl genrsa -out key.pem 1024
ssh-keygen -t rsa -b 1024
ssh-keygen -t dsa
\`\`\`

\`\`\`js
crypto.generateKeyPairSync('rsa', { modulusLength: 1024 });
\`\`\`

\`\`\`python
rsa.generate_private_key(public_exponent=65537, key_size=1024)
\`\`\`

## After

\`\`\`bash
# Post-quantum where supported (OpenSSL 3.5+)
openssl genpkey -algorithm ML-DSA-65 -out sign.key
openssl genpkey -algorithm ML-KEM-768 -out kem.key
# Classical stopgap
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out key.pem
ssh-keygen -t ed25519
\`\`\`

\`\`\`js
crypto.generateKeyPairSync('ml-dsa-65');                         // Node 24.6+
crypto.generateKeyPairSync('rsa', { modulusLength: 3072 });      // stopgap
\`\`\`

\`\`\`python
from cryptography.hazmat.primitives.asymmetric.mldsa import MLDSA65PrivateKey
MLDSA65PrivateKey.generate()                                      # cryptography 48+
\`\`\`

## Gotchas

- **Find them all**: keys in repositories, HSMs, certificates (\`openssl x509 -noout -text | grep "Public-Key"\`), SSH \`authorized_keys\`, and embedded devices. \`npx -y pqe-cli scan .\` reports small RSA keys in code and PEM files.
- **Rotate, don't just regenerate**: issue new keys, distribute public keys, re-sign/re-encrypt what depends on the old ones, then revoke.
- **Data encrypted under small RSA keys** should be treated as potentially exposed; re-encrypt and consider whether it was already captured.
- **Legacy peers** that only speak RSA-1024 or DSA are themselves a risk; isolate or replace them.

## Verify

\`openssl pkey -in key.pem -noout -text | head -1\` shows the algorithm and size; rerun \`npx -y pqe-cli scan .\` to confirm no \`rsa-1024\`/\`dsa\` findings remain.
`,
  },
];
