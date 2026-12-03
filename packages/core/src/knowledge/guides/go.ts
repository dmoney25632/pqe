// OWNER: knowledge agent. Contract: see ../../types.ts
// Migration guide bodies are Markdown in template literals (escape backticks as \`).

import type { MigrationGuide } from "../../types";

export const GO_GUIDES: MigrationGuide[] = [
  {
    id: "go-tls-hybrid-kex",
    from: ["ecdh", "x25519", "dh", "tls-legacy"],
    to: ["x25519mlkem768", "secp256r1mlkem768"],
    language: "go",
    library: "Go crypto/tls",
    title: "Go: hybrid post-quantum TLS is on by default since Go 1.24, unless CurvePreferences turns it off",
    maturity: "ready",
    body: `## Why

Go's \`crypto/tls\` enables the hybrid **X25519MLKEM768** key exchange by default since **Go 1.24** (when \`Config.CurvePreferences\` is nil). **Go 1.26** additionally enabled **SecP256r1MLKEM768** and **SecP384r1MLKEM1024** by default. Go 1.27 added opt-in pure **MLKEM1024**. That covers clients and servers, and everything built on \`crypto/tls\`: \`net/http\`, gRPC-Go, Caddy, Traefik and many more.

The most common reason a Go service is *not* post-quantum is an explicit \`CurvePreferences\` list copied from an old hardening guide: any non-nil list replaces the defaults, and if it does not name a hybrid, the hybrid is gone.

## Steps

1. Build with Go 1.24 or later (\`go version\`; also check the \`go\`/\`toolchain\` lines in \`go.mod\` and your CI/Docker images).
2. Search for \`CurvePreferences\` and \`GODEBUG=tlsmlkem=0\` / \`tlssecpmlkem=0\` (in code, \`go.mod\` \`godebug\` lines, \`//go:debug\` directives, environment variables).
3. Prefer deleting \`CurvePreferences\`. If policy requires an explicit list, include the hybrids.
4. Make sure TLS 1.3 is allowed (\`MaxVersion\` unset or \`tls.VersionTLS13\`).

## Before

\`\`\`go
cfg := &tls.Config{
	MinVersion:       tls.VersionTLS12,
	CurvePreferences: []tls.CurveID{tls.CurveP256, tls.X25519}, // replaces the defaults: no post-quantum
}
\`\`\`

## After

\`\`\`go
// Option A (recommended): leave CurvePreferences nil and get Go's defaults,
// which include X25519MLKEM768 (Go 1.24+) and the P-256/P-384 hybrids (Go 1.26+).
cfg := &tls.Config{MinVersion: tls.VersionTLS12}

// Option B: an explicit list must name the hybrids.
cfg = &tls.Config{
	MinVersion: tls.VersionTLS12,
	CurvePreferences: []tls.CurveID{
		tls.X25519MLKEM768,
		tls.SecP256r1MLKEM768, // Go 1.26+
		tls.X25519,
		tls.CurveP256,
	},
}
\`\`\`

Since Go 1.24 the *order* of \`CurvePreferences\` is ignored (crypto/tls picks the order itself); only membership matters.

## Gotchas

- **GODEBUG switches.** \`tlsmlkem=0\` removes X25519MLKEM768 from the default set and \`tlssecpmlkem=0\` removes the P-256/P-384 hybrids. They exist as escape hatches for broken peers; check you have not inherited them. (Since Go 1.27 they no longer override an explicit \`CurvePreferences\`.)
- **Large ClientHello.** Clients now send a ~1.2 KB key share. Go 1.24's release notes mention servers that mishandle large records and time out; if a specific peer breaks, fix the peer or scope the workaround to that one client config.
- **FIPS 140-3 mode** (\`GOFIPS140\`): prefer \`SecP256r1MLKEM768\` where every component must be approved.
- **Certificates** are unaffected: hybrid key exchange works with your existing RSA/ECDSA certificates.
- **Reverse proxies** in front of Go services decide the client-facing handshake.

## Verify

\`\`\`go
conn, err := tls.Dial("tcp", "example.com:443", &tls.Config{})
if err != nil { log.Fatal(err) }
state := conn.ConnectionState()
fmt.Println(state.CurveID) // X25519MLKEM768 (ConnectionState.CurveID was added in Go 1.25)
\`\`\`

Or from a shell: \`echo | openssl s_client -connect host:443 2>/dev/null | grep "Negotiated TLS1.3 group"\`, or \`npx -y pqe-cli check host\`.
`,
  },
  {
    id: "go-mlkem-mldsa",
    from: ["rsa", "rsa-1024", "ecdh", "ecies", "x25519", "ecdsa", "ed25519"],
    to: ["ml-kem-768", "ml-dsa-65", "hkdf"],
    language: "go",
    library: "Go crypto/mlkem (1.24+), crypto/mldsa (1.27+)",
    title: "Go: application-level ML-KEM (crypto/mlkem) and ML-DSA (crypto/mldsa) in the standard library",
    maturity: "ready",
    body: `## Why

Go ships post-quantum primitives in the standard library: \`crypto/mlkem\` (ML-KEM-768 and ML-KEM-1024, FIPS 203) since **Go 1.24**, and \`crypto/mldsa\` (ML-DSA-44/65/87, FIPS 204) since **Go 1.27**, which also taught \`crypto/x509\` and \`crypto/tls\` about ML-DSA. Go 1.24 also added \`crypto/hkdf\`, which you need to turn shared secrets into keys. Go 1.26 added \`crypto/hpke\` with post-quantum hybrid KEMs, which is the best choice if you need public-key encryption of messages.

## Steps

1. Upgrade the toolchain (\`go 1.24\` for ML-KEM, \`go 1.27\` for ML-DSA in \`go.mod\`).
2. Replace RSA-OAEP / ECDH key wrapping with ML-KEM (ideally hybrid with X25519, or use \`crypto/hpke\`).
3. Replace ECDSA/Ed25519 signing with ML-DSA where verifiers can be upgraded; keep an algorithm identifier with every signature.

## Before

\`\`\`go
priv, _ := ecdh.X25519().GenerateKey(rand.Reader)
peer, _ := ecdh.X25519().GenerateKey(rand.Reader)
shared, _ := priv.ECDH(peer.PublicKey()) // quantum-vulnerable

sk, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
sig, _ := ecdsa.SignASN1(rand.Reader, sk, digest[:])
\`\`\`

## After: ML-KEM-768 key encapsulation

\`\`\`go
import (
	"crypto/hkdf"
	"crypto/mlkem"
	"crypto/sha256"
)

// Receiver
dk, err := mlkem.GenerateKey768()
if err != nil { return err }
ekBytes := dk.EncapsulationKey().Bytes() // 1184 bytes, send to the sender

// Sender
ek, err := mlkem.NewEncapsulationKey768(ekBytes)
if err != nil { return err }
sharedKey, ciphertext := ek.Encapsulate() // 32-byte secret, 1088-byte ciphertext

// Receiver
recovered, err := dk.Decapsulate(ciphertext)
if err != nil { return err }

// Derive the actual AES-256-GCM key from the secret
aesKey, err := hkdf.Key(sha256.New, recovered, nil, "myapp/seal/v1", 32)
_ = sharedKey
\`\`\`

## After: ML-DSA-65 signatures (Go 1.27+)

\`\`\`go
import "crypto/mldsa"

sk, err := mldsa.GenerateKey(mldsa.MLDSA65())
if err != nil { return err }
pubBytes := sk.PublicKey().Bytes() // 1952 bytes

opts := &mldsa.Options{Context: "myapp/release/v1"}
sig, err := sk.Sign(nil, msg, opts) // 3309 bytes
if err != nil { return err }

pk, err := mldsa.NewPublicKey(mldsa.MLDSA65(), pubBytes)
if err != nil { return err }
if err := mldsa.Verify(pk, msg, sig, opts); err != nil { return err }
\`\`\`

## Gotchas

- **Store the seed.** \`dk.Bytes()\` returns the 64-byte seed form of an ML-KEM decapsulation key; recreate it with \`mlkem.NewDecapsulationKey768(seed)\`. ML-DSA \`PrivateKey.Bytes()\` / \`mldsa.NewPrivateKey(params, seed)\` work the same way with a 32-byte seed.
- **Context strings** must match between \`Sign\` and \`Verify\`.
- **Hybrid.** Plain ML-KEM is standard-compliant, but for new protocols during the transition a hybrid (X25519 + ML-KEM, e.g. via \`crypto/hpke\`) is the conservative choice.
- **FIPS module versions.** \`crypto/mldsa\` is unavailable when Go is pinned to the FIPS 140-3 Go Cryptographic Module v1.0.0; it works with module v1.26.0 or later.
- **Sizes** (ML-KEM-768 ciphertext 1,088 B; ML-DSA-65 signature 3,309 B) affect wire formats and storage.
- **Older Go?** \`github.com/cloudflare/circl\` provides ML-KEM and ML-DSA for toolchains before 1.24/1.27.

## Verify

\`\`\`go
if !bytes.Equal(sharedKey, recovered) { log.Fatal("ML-KEM mismatch") }
fmt.Println(len(ciphertext), len(sig)) // 1088 3309
\`\`\`
`,
  },
];
