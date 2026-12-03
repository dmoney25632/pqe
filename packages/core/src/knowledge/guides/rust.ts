// OWNER: knowledge agent. Contract: see ../../types.ts
// Migration guide bodies are Markdown in template literals (escape backticks as \`).

import type { MigrationGuide } from "../../types";

export const RUST_GUIDES: MigrationGuide[] = [
  {
    id: "rust-rustls-hybrid-kex",
    from: ["ecdh", "x25519", "dh", "tls-legacy"],
    to: ["x25519mlkem768"],
    language: "rust",
    library: "rustls (aws-lc-rs provider)",
    title: "Rust: hybrid post-quantum TLS with rustls's default aws-lc-rs provider",
    maturity: "ready",
    body: `## Why

rustls supports the hybrid **X25519MLKEM768** key exchange through its \`aws-lc-rs\` crypto provider. In current rustls 0.23.x the crate's **default features** are \`aws_lc_rs\`, \`prefer-post-quantum\`, \`logging\`, \`std\` and \`tls12\`, so a plain \`rustls = "0.23"\` dependency offers and prefers X25519MLKEM768 (Cloudflare's tracker lists it as on by default since 0.23.27). Projects that switched to the \`ring\` provider, disabled default features, or pinned an old 0.23 release usually do not get it.

## Steps

1. Update: \`cargo update -p rustls\` and check \`cargo tree -i rustls -e features\`.
2. Make sure the \`aws_lc_rs\` provider is in use and \`prefer-post-quantum\` is enabled (both are defaults). If you build \`ClientConfig\`/\`ServerConfig\` with an explicit provider, use \`rustls::crypto::aws_lc_rs::default_provider()\`.
3. Check higher-level crates (reqwest, hyper-rustls, tokio-rustls, tonic) for feature flags that choose \`ring\` instead.

## Before

\`\`\`toml
[dependencies]
rustls = { version = "0.23", default-features = false, features = ["ring", "std", "tls12"] }
\`\`\`

## After

\`\`\`toml
[dependencies]
# Default features include aws_lc_rs + prefer-post-quantum
rustls = "0.23"
\`\`\`

\`\`\`rust
use std::sync::Arc;

let provider = Arc::new(rustls::crypto::aws_lc_rs::default_provider());
let config = rustls::ClientConfig::builder_with_provider(provider)
    .with_safe_default_protocol_versions()?
    .with_root_certificates(roots)
    .with_no_client_auth();
\`\`\`

## Gotchas

- **The \`ring\` provider has no ML-KEM.** If you need \`ring\` for build reasons, you cannot get post-quantum TLS from rustls today.
- **aws-lc-rs needs a C toolchain** (and CMake/NASM on some platforms) to build AWS-LC; prebuilt NASM objects are used on Windows by default. Plan CI images accordingly.
- **Pure ML-KEM (MLKEM768) is off by default** "out of conservatism"; the hybrid is what you want.
- **Large ClientHello** (~1.2 KB extra): test through middleboxes.
- **FIPS**: rustls has a \`fips\` feature backed by AWS-LC's FIPS module.

## Verify

\`\`\`rust
// after the handshake completes
if let Some(group) = conn.negotiated_key_exchange_group() {
    println!("{:?}", group.name()); // X25519MLKEM768
}
\`\`\`

Or \`echo | openssl s_client -connect host:443 2>/dev/null | grep "Negotiated TLS1.3 group"\` against a rustls server.
`,
  },
  {
    id: "rust-ml-kem",
    from: ["ecdh", "x25519", "ecies", "rsa", "rsa-1024"],
    to: ["ml-kem-768", "hkdf"],
    language: "rust",
    library: "aws-lc-rs (kem) / RustCrypto ml-kem",
    title: "Rust: application-level ML-KEM-768 with aws-lc-rs or the RustCrypto ml-kem crate",
    maturity: "ready",
    body: `## Why

To replace ECDH- or RSA-based key wrapping in your own protocol, use ML-KEM (FIPS 203). Two common choices:

- **\`aws-lc-rs\`** (\`aws_lc_rs::kem\`): bindings to AWS-LC, which also has a FIPS-validated mode. Recommended for production.
- **\`ml-kem\`** (RustCrypto): pure Rust, \`no_std\`-friendly. Its README warns it **has never been independently audited**; fine for many uses, but weigh that for high-assurance code.

## Steps

1. Add the crate, generate a decapsulation key, publish the encapsulation key bytes (1,184 bytes for ML-KEM-768).
2. Sender encapsulates to get \`(ciphertext, shared_secret)\`; receiver decapsulates.
3. Feed the secret (optionally together with an X25519 secret for a hybrid) into HKDF and encrypt with AES-256-GCM or ChaCha20-Poly1305.

## Before

\`\`\`rust
use x25519_dalek::{EphemeralSecret, PublicKey};
let secret = EphemeralSecret::random();
let shared = secret.diffie_hellman(&peer_public); // quantum-vulnerable
\`\`\`

## After: aws-lc-rs

\`\`\`rust
use aws_lc_rs::kem::{Ciphertext, DecapsulationKey, EncapsulationKey, ML_KEM_768};

// Receiver
let dk = DecapsulationKey::generate(&ML_KEM_768)?;
let ek_bytes = dk.encapsulation_key()?.key_bytes()?; // send ek_bytes.as_ref() (1184 bytes)

// Sender
let ek = EncapsulationKey::new(&ML_KEM_768, ek_bytes.as_ref())?;
let (ciphertext, sender_secret) = ek.encapsulate()?;

// Receiver
let receiver_secret = dk.decapsulate(Ciphertext::from(ciphertext.as_ref()))?;
assert_eq!(sender_secret.as_ref(), receiver_secret.as_ref());
\`\`\`

## After: RustCrypto ml-kem (0.3.x, \`getrandom\` feature enabled)

\`\`\`rust
use ml_kem::{MlKem768, kem::{Decapsulate, Encapsulate, Kem}};

let (dk, ek) = MlKem768::generate_keypair();
let (ct, k_send) = ek.encapsulate();
let k_recv = dk.decapsulate(&ct);
assert_eq!(k_send, k_recv);
\`\`\`

## Gotchas

- **API churn.** The RustCrypto \`ml-kem\` API changed between 0.2 and 0.3; copy examples from the docs of the exact version you depend on.
- **Implicit rejection**: decapsulating a wrong ciphertext returns a pseudo-random secret, not an error. Authenticate the payload with an AEAD.
- **Do not use the raw secret directly as a long-term key**; run it through HKDF with a protocol label.
- **Hybrid** with X25519 is recommended during the transition (combine both secrets in HKDF, binding the ciphertext and public keys).

## Verify

Unit-test a round trip and assert sizes: ciphertext 1,088 bytes, encapsulation key 1,184 bytes, secret 32 bytes.
`,
  },
];
