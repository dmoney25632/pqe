// OWNER: knowledge agent. Contract: see ../../types.ts
// Migration guide bodies are Markdown in template literals (escape backticks as \`).

import type { MigrationGuide } from "../../types";

export const JAVA_GUIDES: MigrationGuide[] = [
  {
    id: "java-jdk-mlkem-mldsa",
    from: ["rsa", "rsa-1024", "ecdh", "dh", "ecies", "ecdsa", "dsa", "ed25519"],
    to: ["ml-kem-768", "ml-dsa-65"],
    language: "java",
    library: "JDK (java.security / javax.crypto), JDK 24+",
    title: "Java: ML-KEM and ML-DSA in the JDK (JEP 496 / JEP 497, JDK 24+, LTS in JDK 25)",
    maturity: "ready",
    body: `## Why

Since **JDK 24**, the JDK's built-in providers implement ML-KEM (JEP 496, FIPS 203) through the \`javax.crypto.KEM\` API and ML-DSA (JEP 497, FIPS 204) through the familiar \`KeyPairGenerator\` / \`Signature\` APIs. **JDK 25** is the first long-term-support release that includes them, so most teams can adopt them without third-party libraries.

## Steps

1. Run on JDK 25 (LTS) or later. On JDK 21 or older, use Bouncy Castle (see that guide).
2. Replace RSA-OAEP key wrapping / ECDH with ML-KEM-768 via \`KEM\`.
3. Replace \`SHA256withECDSA\` / \`Ed25519\` / \`SHA256withRSA\` signatures with \`ML-DSA\` where verifiers can be upgraded. Keep an algorithm identifier next to stored signatures.

## Before

\`\`\`java
KeyPairGenerator kpg = KeyPairGenerator.getInstance("RSA");
kpg.initialize(2048);
KeyPair kp = kpg.generateKeyPair();
Cipher oaep = Cipher.getInstance("RSA/ECB/OAEPWithSHA-256AndMGF1Padding");
oaep.init(Cipher.WRAP_MODE, kp.getPublic());
byte[] wrapped = oaep.wrap(dataKey);

Signature s = Signature.getInstance("SHA256withECDSA");
\`\`\`

## After: ML-KEM-768

\`\`\`java
import java.security.*;
import java.security.spec.NamedParameterSpec;
import javax.crypto.KEM;
import javax.crypto.SecretKey;

KeyPairGenerator g = KeyPairGenerator.getInstance("ML-KEM");
g.initialize(NamedParameterSpec.ML_KEM_768);
KeyPair kp = g.generateKeyPair();               // or KeyPairGenerator.getInstance("ML-KEM-768")

KEM kem = KEM.getInstance("ML-KEM");

// Sender
KEM.Encapsulator enc = kem.newEncapsulator(kp.getPublic());
KEM.Encapsulated e = enc.encapsulate();
SecretKey senderKey = e.key();                   // 32-byte shared secret
byte[] ciphertext = e.encapsulation();           // 1088 bytes, send to the receiver

// Receiver
KEM.Decapsulator dec = kem.newDecapsulator(kp.getPrivate());
SecretKey receiverKey = dec.decapsulate(ciphertext);
// Derive an AES-256-GCM key from the secret (for example with HKDF; JDK 25 adds javax.crypto.KDF).
\`\`\`

## After: ML-DSA-65

\`\`\`java
KeyPairGenerator g = KeyPairGenerator.getInstance("ML-DSA-65");
KeyPair kp = g.generateKeyPair();

Signature signer = Signature.getInstance("ML-DSA");
signer.initSign(kp.getPrivate());
signer.update(message);
byte[] sig = signer.sign();                      // 3309 bytes

Signature verifier = Signature.getInstance("ML-DSA");
verifier.initVerify(kp.getPublic());
verifier.update(message);
boolean ok = verifier.verify(sig);
\`\`\`

## Gotchas

- **TLS is separate.** These APIs do not change JSSE. Hybrid post-quantum TLS arrived in JDK 27 (JEP 527); see the Java TLS guide.
- **Keystores and HSMs.** PKCS#12 keystores can hold the keys, but PKCS#11 HSMs need vendor support for ML-KEM/ML-DSA mechanisms. Check before moving production signing keys.
- **Sizes.** ML-KEM-768 ciphertext 1,088 B, public key 1,184 B; ML-DSA-65 signature 3,309 B, public key 1,952 B. Check \`VARBINARY\` columns and message formats.
- **Encoded keys.** \`getEncoded()\` returns X.509 SubjectPublicKeyInfo / PKCS#8 encodings using the NIST OIDs; check interoperability with other stacks (OpenSSL 3.5+, Go, .NET).
- **Do not confuse with pre-standard Kyber/Dilithium** classes from older Bouncy Castle versions.

## Verify

\`\`\`java
assert java.util.Arrays.equals(senderKey.getEncoded(), receiverKey.getEncoded());
assert ciphertext.length == 1088 && sig.length == 3309;
\`\`\`
`,
  },
  {
    id: "java-tls-hybrid-kex",
    from: ["ecdh", "x25519", "dh", "tls-legacy"],
    to: ["x25519mlkem768", "secp256r1mlkem768"],
    language: "java",
    library: "JSSE (SunJSSE), JDK 27+",
    title: "Java: hybrid post-quantum TLS in JSSE (JEP 527, JDK 27+)",
    maturity: "ready",
    body: `## Why

JEP 527 added the hybrid TLS 1.3 groups **X25519MLKEM768**, **SecP256r1MLKEM768** and **SecP384r1MLKEM1024** to the SunJSSE provider in **JDK 27** (released September 2026). X25519MLKEM768 is placed first in the default named-groups list, and clients send two key shares by default (X25519MLKEM768 and x25519). Applications using \`javax.net.ssl\` (HttpClient, HttpsURLConnection, Tomcat/Jetty/Netty on JSSE) get it without code changes.

JDK 21 and JDK 25 (the current LTS releases) do not include these groups in SunJSSE; OpenJDK maintainers said new features like this go into a feature release first, so check your vendor's release notes rather than assuming a backport.

## Steps

1. Pick a route:
   - **Upgrade** the services that terminate or originate TLS to JDK 27+, or wait for an LTS release that includes JEP 527.
   - **Terminate TLS in front of Java** (nginx/Envoy/cloud load balancer with OpenSSL 3.5+, BoringSSL or AWS-LC) and keep the JVM on an LTS.
   - **Use a different TLS provider** that supports the hybrids (for example a native OpenSSL-based engine such as netty-tcnative built against a PQ-capable library). Check that provider's documentation for current support.
2. Remove any \`jdk.tls.namedGroups\` setting that lists only classical groups, or add the hybrid first.
3. Make sure TLS 1.3 is enabled (\`jdk.tls.client.protocols\`, \`SSLParameters.setProtocols\`).

## Before

\`\`\`bash
# Classical-only list: disables post-quantum even on JDK 27+
java -Djdk.tls.namedGroups="secp256r1,x25519" -jar app.jar
\`\`\`

## After

\`\`\`bash
# JDK 27+: simplest is to remove the property and use the defaults.
java -jar app.jar

# Or list the hybrid explicitly, first:
java -Djdk.tls.namedGroups="X25519MLKEM768,x25519,secp256r1,secp384r1" -jar app.jar
\`\`\`

Per connection, \`SSLParameters.setNamedGroups(...)\` (JDK 20+) can set the same list programmatically.

## Gotchas

- **ClientHello size** grows by about 1.2 KB; middleboxes that mishandle multi-packet ClientHellos may break. Test through the real path.
- **FIPS deployments** usually prefer \`SecP256r1MLKEM768\`.
- **Third-party providers** (Bouncy Castle JSSE, Conscrypt, Amazon Corretto Crypto Provider) have their own support timelines; verify, don't assume.
- **Certificates** keep working: this only changes key exchange.

## Verify

\`\`\`bash
echo | openssl s_client -connect your-java-service:443 2>/dev/null | grep "Negotiated TLS1.3 group"
# Negotiated TLS1.3 group: X25519MLKEM768
# JSSE debug logging also shows the negotiated group:
java -Djavax.net.debug=ssl:handshake -jar app.jar
\`\`\`
`,
  },
  {
    id: "java-bouncy-castle-pqc",
    from: ["rsa", "rsa-1024", "ecdh", "ecdsa", "dsa", "ed25519"],
    to: ["ml-kem-768", "ml-dsa-65", "slh-dsa"],
    language: "java",
    library: "Bouncy Castle (bcprov)",
    title: "Java on older JDKs: ML-KEM, ML-DSA and SLH-DSA with Bouncy Castle (1.79+)",
    maturity: "ready",
    body: `## Why

If you are on JDK 21 or older, the JDK has no ML-KEM/ML-DSA. Bouncy Castle added the final FIPS 203/204/205 algorithms (ML-KEM, ML-DSA, SLH-DSA, including pre-hash variants) in **1.79** (October 2024) and has continued to add encodings, CMS and certificate support since. It plugs into the standard JCA APIs, so the code looks like the JDK 24+ code.

## Steps

1. Add \`org.bouncycastle:bcprov-jdk18on\` (and \`bcpkix-jdk18on\` for certificates/CMS) at a current version, at least 1.79.
2. Register the provider once at startup.
3. Use the same \`KeyPairGenerator\`, \`KEM\`/\`KeyGenerator\` and \`Signature\` patterns as the JDK guide, naming the \`BC\` provider.

## Before

\`\`\`java
Signature s = Signature.getInstance("SHA256withECDSA");
\`\`\`

## After

\`\`\`java
import java.security.*;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import org.bouncycastle.jcajce.spec.MLDSAParameterSpec;

Security.addProvider(new BouncyCastleProvider());

KeyPairGenerator kpg = KeyPairGenerator.getInstance("ML-DSA", "BC");
kpg.initialize(MLDSAParameterSpec.ml_dsa_65, new SecureRandom());
KeyPair kp = kpg.generateKeyPair();

Signature sig = Signature.getInstance("ML-DSA", "BC");
sig.initSign(kp.getPrivate());
sig.update(message);
byte[] signature = sig.sign();
\`\`\`

For ML-KEM, use \`KeyPairGenerator.getInstance("ML-KEM", "BC")\` with \`MLKEMParameterSpec.ml_kem_768\`, then wrap or derive keys via Bouncy Castle's KEM support (\`KeyGenerator\` with \`KEMGenerateSpec\`/\`KEMExtractSpec\`) or, on JDK 21+, the \`javax.crypto.KEM\` API if your BC version provides a \`KEM\` SPI. Check the BC documentation for the version you install, as these APIs have evolved.

## Gotchas

- **Old class names.** Pre-1.79 BC exposed \`Kyber\`/\`Dilithium\` (round 3), which are **not** compatible with ML-KEM/ML-DSA. Search for \`KyberParameterSpec\`, \`DilithiumParameterSpec\` and migrate.
- **FIPS.** The general BC provider is not FIPS-validated; the separate BC-FJA (FIPS) distribution has its own release schedule for PQC.
- **Sizes** are the same as everywhere else (ML-DSA-65 signature 3,309 B).
- **Keep provider choice in configuration** so you can move to the JDK's built-in implementation when you upgrade to JDK 25+.

## Verify

\`\`\`java
Signature v = Signature.getInstance("ML-DSA", "BC");
v.initVerify(kp.getPublic());
v.update(message);
System.out.println(v.verify(signature) + " " + signature.length); // true 3309
\`\`\`
`,
  },
];
