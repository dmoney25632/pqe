# Talking to users about quantum risk

Goal: accurate, calm, useful. The user should leave knowing what's at risk, why, and the next concrete step.

## Do

- Lead with the bottom line: grade, the one or two most important findings, the first fix.
- Explain in one sentence per idea, tied to *their* code: "Your API encrypts session keys with RSA in
  `src/session.ts`; recorded traffic could be decrypted later by a quantum computer."
- Use the standard names with the old names once: "ML-KEM (formerly Kyber)", "ML-DSA (formerly Dilithium)".
- Distinguish clearly: **broken by quantum** (RSA/ECC/DH), **weakened** (AES-128, theoretically),
  **insecure today** (MD5, SHA-1, DES, RC4), **fine** (AES-256, SHA-384, HMAC).
- Be honest about uncertainty: nobody knows when a CRQC arrives; many estimates are 10-15 years, and the
  migration itself takes years, which is why HNDL makes key exchange urgent now.
- Say what wasn't checked (dependencies' internals, infrastructure, managed services).
- Point to the Learn article returned by `explain_algorithm` for people who want depth.

## Don't

- Don't hype ("quantum apocalypse", "everything is broken") or dismiss ("decades away, ignore it").
- Don't claim "quantum-proof" or "quantum-safe" without evidence; prefer "uses post-quantum key exchange".
- Don't recommend larger RSA/ECC keys as protection against quantum attacks.
- Don't recommend non-standard or unvetted PQ algorithms, or roll-your-own hybrids.
- Don't bury the user in every low/info finding; summarise them with counts.

## Useful one-liners

- **HNDL**: "Encrypted data recorded today can be stored and decrypted once a quantum computer exists, so
  key exchange needs to change before that day, not on it."
- **Why not bigger keys**: "Shor's algorithm scales polynomially with key size, so a bigger RSA key buys
  almost nothing against a quantum computer. The algorithm has to change."
- **Hybrid**: "Hybrid key exchange combines a classical and a post-quantum algorithm, so you stay secure as
  long as either one holds. It's what browsers use today."
- **Symmetric is mostly fine**: "Quantum computers only halve the strength of AES; AES-256 stays strong."
