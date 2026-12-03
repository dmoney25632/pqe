// OWNER: knowledge agent. Contract: see ../../types.ts
// Migration guide bodies are Markdown in template literals (escape backticks as \`).

import type { MigrationGuide } from "../../types";

export const DOTNET_GUIDES: MigrationGuide[] = [
  {
    id: "dotnet-mlkem-mldsa",
    from: ["rsa", "rsa-1024", "ecdh", "ecdsa", "dsa", "ecies"],
    to: ["ml-kem-768", "ml-dsa-65", "slh-dsa"],
    language: "csharp",
    library: ".NET 10 System.Security.Cryptography",
    title: ".NET: ML-KEM and ML-DSA in .NET 10 (MLKem, MLDsa)",
    maturity: "ready",
    body: `## Why

.NET 10 (LTS, November 2025) added post-quantum types to \`System.Security.Cryptography\`: \`MLKem\` (FIPS 203), \`MLDsa\` (FIPS 204), \`SlhDsa\` (FIPS 205) and \`CompositeMLDsa\` (IETF draft). They are thin wrappers over the operating system's cryptography: Windows CNG on recent Windows 11 / Windows Server builds, and OpenSSL 3.5 or newer on Linux. The \`Microsoft.Bcl.Cryptography\` package brings the same API surface to older target frameworks.

Status in .NET 10: \`MLKem\` and \`MLDsa\` are supported at the class level (a few members, such as some PKCS#8/SPKI import-export helpers and ML-DSA pre-hash signing, are still marked \`[Experimental]\`), while \`SlhDsa\` and \`CompositeMLDsa\` are \`[Experimental]\` (diagnostic SYSLIB5006).

## Steps

1. Target \`net10.0\` (or reference \`Microsoft.Bcl.Cryptography\` for older targets).
2. Check \`MLKem.IsSupported\` / \`MLDsa.IsSupported\` at startup and log the result: support depends on the OS and its crypto library.
3. Replace RSA-OAEP/ECDH key wrapping with \`MLKem\`, and RSA/ECDSA signatures with \`MLDsa\`, keeping algorithm identifiers next to stored data.

## Before

\`\`\`csharp
using var rsa = RSA.Create(2048);
byte[] wrapped = rsa.Encrypt(dataKey, RSAEncryptionPadding.OaepSHA256);

using var ecdsa = ECDsa.Create(ECCurve.NamedCurves.nistP256);
byte[] sig = ecdsa.SignData(data, HashAlgorithmName.SHA256);
\`\`\`

## After

\`\`\`csharp
using System.Security.Cryptography;

if (!MLKem.IsSupported || !MLDsa.IsSupported)
    throw new PlatformNotSupportedException("Needs Windows with PQC support or Linux with OpenSSL 3.5+");

// ML-KEM-768
using MLKem receiver = MLKem.GenerateKey(MLKemAlgorithm.MLKem768);
byte[] encapsulationKey = receiver.ExportEncapsulationKey();          // 1184 bytes, publish this

using MLKem sender = MLKem.ImportEncapsulationKey(MLKemAlgorithm.MLKem768, encapsulationKey);
sender.Encapsulate(out byte[] ciphertext, out byte[] senderSecret);     // 1088-byte ciphertext, 32-byte secret
byte[] receiverSecret = receiver.Decapsulate(ciphertext);
// Derive the AES-256-GCM key: HKDF.DeriveKey(HashAlgorithmName.SHA256, receiverSecret, 32, info: "myapp/seal/v1"u8.ToArray())

// ML-DSA-65
using MLDsa signer = MLDsa.GenerateKey(MLDsaAlgorithm.MLDsa65);
byte[] signature = signer.SignData(data);                              // 3309 bytes
bool ok = signer.VerifyData(data, signature);
byte[] publicKey = signer.ExportMLDsaPublicKey();                      // 1952 bytes
\`\`\`

## Gotchas

- **Platform support varies.** macOS is not supported in .NET 10; Linux needs OpenSSL 3.5+ (older LTS distributions ship 3.0); Windows needs a build with PQC in CNG. Always branch on \`IsSupported\`.
- **TLS is separate.** \`SslStream\` uses the OS TLS stack (SChannel on Windows, OpenSSL on Linux), so hybrid key exchange follows the OS and its configuration, not these classes. ML-DSA certificates in TLS need TLS 1.3 and support on both ends.
- **Experimental members** raise SYSLIB5006 warnings; avoid depending on them in production code until they are stable.
- **Dispose keys** (\`using\`) so native handles and key material are released.
- **Sizes**: plan storage and message limits for 3.3 KB signatures and ~1.1 KB ciphertexts.

## Verify

\`\`\`csharp
Console.WriteLine(senderSecret.AsSpan().SequenceEqual(receiverSecret)); // True
Console.WriteLine($"{ciphertext.Length} {signature.Length}");          // 1088 3309
\`\`\`
`,
  },
];
