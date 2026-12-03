---
title: "FAQ and myths"
description: "Straight answers to the questions people actually ask about post-quantum cryptography, and the myths worth retiring, from 'quantum breaks all encryption' to 'just use bigger RSA keys'."
order: 9
level: beginner
---

This page collects the questions that come up most often, with short answers and links to the longer articles. If you only read one page in this series, the myths section is a good one to skim.

## Myths

### Myth: "Quantum computers will break all encryption."

**Reality:** They break **public-key** cryptography: RSA, Diffie-Hellman and elliptic curves (ECDH, X25519, ECDSA, Ed25519). They barely affect **symmetric** encryption and hashing. AES-256, ChaCha20, SHA-256 and above, HMAC and good password hashes stay secure; Grover's algorithm at most halves the effective key length in theory, and is impractical even then. See [What quantum computers change](what-quantum-computers-change).

### Myth: "It's decades away, so it's not my problem."

**Reality:** Nobody knows the date, and two things make "later" risky. First, **harvest now, decrypt later**: traffic recorded today can be decrypted once a quantum computer exists, so data with a long shelf life is already exposed. Second, migrations take years, and governments have set **2030–2035** deadlines regardless. See [Harvest now, decrypt later](harvest-now-decrypt-later).

### Myth: "Bigger RSA keys will protect us."

**Reality:** Shor's algorithm scales polynomially. RSA-4096 needs a larger quantum computer than RSA-2048, but not an impossibly larger one. NIST IR 8547 deprecates quantum-vulnerable algorithms after 2030 and disallows them after 2035 **at every key size**. Bigger keys are only a classical fix.

### Myth: "Elliptic curves are more modern, so they're safer."

**Reality:** Elliptic curves are more efficient classically, but they rest on the discrete logarithm problem, which Shor's algorithm also solves. Estimates suggest breaking a 256-bit curve may need *fewer* qubits than RSA-2048. They're not a quantum refuge.

### Myth: "Post-quantum cryptography needs quantum hardware."

**Reality:** No. ML-KEM, ML-DSA and SLH-DSA are ordinary algorithms that run on ordinary CPUs, phones and servers, often as fast as or faster than RSA. You're probably using one right now: modern browsers already negotiate the hybrid `X25519MLKEM768` with many sites.

### Myth: "Quantum key distribution (QKD) is the real solution."

**Reality:** QKD uses physics (photons) to distribute keys and needs special hardware and dedicated links, usually point-to-point and distance-limited. It doesn't authenticate on its own (you still need signatures), and it can't run over the ordinary internet. The NSA, the UK NCSC, France's ANSSI and Germany's BSI all recommend **post-quantum cryptography**, not QKD, as the primary migration path. QKD may have niche uses; it isn't a replacement for software upgrades.

### Myth: "The new algorithms are untested, so we should wait."

**Reality:** They went through an eight-year public competition with worldwide cryptanalysis, the underlying lattice problems have been studied for decades, and they're deployed at internet scale today. Caution is reasonable, which is exactly what **hybrid** mode is for: you get post-quantum protection while keeping the classical algorithm as a safety net. See [Hybrid cryptography](hybrid-cryptography).

### Myth: "We use TLS 1.3 with forward secrecy, so we're covered."

**Reality:** Forward secrecy protects past sessions if a server's long-term key is stolen. It doesn't help if the attacker can solve the key exchange from the recording, which a quantum computer can. You need a post-quantum (hybrid) key exchange group such as `X25519MLKEM768`.

### Myth: "Our cloud provider handles it."

**Reality:** Partly. CDNs and cloud providers have enabled post-quantum key exchange on many front doors. But your origin servers, service-to-service traffic, application-level encryption, JWT signing, SSH, VPNs and data keys wrapped with RSA are yours to fix. Some managed services need you to opt in, for example by choosing a post-quantum TLS policy on a load balancer.

### Myth: "We'll just flip a switch when the time comes."

**Reality:** Some of it is a switch (TLS key exchange on a modern stack). Much of it isn't: hard-coded algorithms, fixed-size database fields, hardware security modules, embedded devices, partner integrations, certificates and signed firmware all take planning. Previous migrations (SHA-1 to SHA-256, TLS 1.0 retirement) took a decade or more.

## Frequently asked questions

### Is AES-128 still OK?

NIST still considers AES-128 acceptable; its post-quantum security category 1 is defined as "as hard as breaking AES-128". If changing to AES-256 is cheap for you, it gives a comfortable margin, and it's required under the NSA's CNSA 2.0. There's no urgent need to re-encrypt AES-128 data.

### Is SHA-256 still OK? What about HMAC and bcrypt?

Yes. SHA-256, SHA-384, SHA-512 and SHA-3 are fine. HMAC-SHA-256 is fine. Argon2id, scrypt and bcrypt are fine; their strength depends on the password. MD5 and SHA-1 are not fine, but that's a classical problem that pqe flags regardless.

### What should I use instead of RSA and ECDH for key exchange?

**ML-KEM** (FIPS 203), usually in a **hybrid** with X25519: `X25519MLKEM768` for TLS, `mlkem768x25519-sha256` for SSH. For your own encryption, use a vetted construction (HPKE with an ML-KEM suite where supported, X-Wing, or RFC 9980 for OpenPGP) rather than inventing a combiner.

### What should I use instead of RSA, ECDSA and Ed25519 for signatures?

**ML-DSA** (FIPS 204) for general use (ML-DSA-44 or ML-DSA-65; ML-DSA-87 for CNSA 2.0). **SLH-DSA** (FIPS 205), LMS or XMSS for firmware, roots and archives where conservative security matters more than size. **FN-DSA** (Falcon) will offer smaller signatures once NIST publishes FIPS 206; it isn't final yet.

### Can I get a post-quantum TLS certificate for my website?

Not from public CAs yet. Browsers' root programs don't accept ML-DSA certificates today, and Chrome has said it's pursuing Merkle Tree Certificates as a way to avoid sending large post-quantum signatures in every handshake. Post-quantum **key exchange**, which is the urgent part, works with your existing certificate. For private PKI and mTLS, you can issue ML-DSA certificates (RFC 9881) with OpenSSL 3.5+ today.

### How do I check whether my site uses post-quantum key exchange?

Use the pqe website checker, or run `npx -y pqe-cli check example.com`. With OpenSSL 3.5+ you can also run `openssl s_client -connect example.com:443 -groups X25519MLKEM768` and look for `Negotiated TLS1.3 group: X25519MLKEM768`. In Chrome, the Security tab in DevTools shows the key exchange for the current page.

### Which versions of my runtime support it?

A short list (the [migration guides](migration-playbook) have details):

| Runtime | Hybrid TLS by default | Native ML-KEM / ML-DSA APIs |
|---|---|---|
| OpenSSL | 3.5+ | 3.5+ |
| Node.js | 22.20+, 24, 26 (OpenSSL 3.5); **not 20** | 24.7+ (ML-KEM), 24.6+ (ML-DSA) |
| Go | 1.24+ | `crypto/mlkem` 1.24+, `crypto/mldsa` 1.27 |
| Java | JDK 27 default | JDK 24+ (JEP 496/497) |
| Python | via OpenSSL 3.5+ | `cryptography` 48+ (47 with AWS-LC/BoringSSL builds) |
| .NET | via OS TLS stack | .NET 10 (`MLKem`, `MLDsa`) |
| Rust | rustls 0.23 with aws-lc-rs | aws-lc-rs, RustCrypto `ml-kem` |
| OpenSSH | 10.0+ (`mlkem768x25519-sha256`) | — |

### Does post-quantum cryptography slow things down?

Mostly no. ML-KEM is very fast; ML-DSA signing and verification are fast. The cost is **size**: about 2.3 KB extra per TLS handshake for the hybrid key exchange, and ML-DSA signatures of 2.4–4.6 KB instead of 64 bytes. That matters for constrained devices, UDP protocols, headers and certificates, much less for typical web traffic. SLH-DSA is the exception: its signing is slow and its signatures are large.

### What's the difference between Kyber and ML-KEM? Dilithium and ML-DSA?

Kyber and Dilithium were the competition submissions; ML-KEM and ML-DSA are the final NIST standards derived from them, with small changes that make them **not interoperable**. Anything still labelled "Kyber" (like the old `X25519Kyber768Draft00` TLS group) is pre-standard and should be updated.

### What's "hybrid" and do I need it?

Hybrid means combining a classical algorithm with a post-quantum one so an attacker must break both. It's the recommended approach for most deployments during the transition, and it's what browsers and OpenSSH use. Pure post-quantum is the long-term goal and required for US national security systems under CNSA 2.0. See [Hybrid cryptography](hybrid-cryptography).

### What's a CBOM?

A **Cryptography Bill of Materials**: a machine-readable inventory of the cryptographic algorithms, keys, certificates and protocols in a system, defined in CycloneDX. Run `npx -y pqe-cli scan . --cbom -o cbom.json` to produce one for a repository. Auditors, customers and government frameworks increasingly ask for one.

### What deadlines apply to me?

If you work with the US federal government: NIST IR 8547 (deprecate quantum-vulnerable public-key algorithms after 2030, disallow after 2035) and the dated requirements in EO 14412 / OMB M-26-15 for the most sensitive systems (key establishment by end of 2030, signatures by end of 2031). National security systems follow CNSA 2.0 (2030–2033). The EU roadmap targets critical systems by end of 2030; the UK NCSC targets 2028/2031/2035. Even if none apply directly, your customers and vendors will. See [Deadlines and regulations](deadlines-and-regulations).

### Where do I start?

1. Run `npx -y pqe-cli scan .` on a repository to see what cryptography it uses.
2. Check your public hostnames with the pqe website checker or `npx -y pqe-cli check`.
3. Fix anything classically broken (MD5, SHA-1, DES, small RSA keys) and anything blocking hybrid key exchange (old runtimes, pinned curve lists).
4. Follow the [migration playbook](migration-playbook) for the rest.

### Can pqe fix my code automatically?

No. pqe finds and explains: it inventories cryptography, rates the risk, produces CBOMs and SARIF, checks endpoints, and points you to a migration guide with before-and-after code for your language. Cryptographic changes need a human to review interop, data migration and compatibility. pqe also runs as an MCP server (`pqe mcp`), so an AI coding assistant can use the same knowledge while you work.

> **Key takeaways**
>
> - Quantum computers break **public-key** crypto, not AES or SHA-256. Bigger RSA keys and elliptic curves don't help.
> - Post-quantum algorithms are **ordinary software**, already deployed in browsers, CDNs and OpenSSH; no quantum hardware or QKD needed.
> - **Hybrid key exchange** is the urgent, mostly-easy win; signatures and certificates come next and are less mature.
> - "Kyber" and "Dilithium" drafts are not ML-KEM and ML-DSA; update anything pre-standard.
> - Start with an inventory (`npx -y pqe-cli scan .`) and an endpoint check, then follow the playbook.
