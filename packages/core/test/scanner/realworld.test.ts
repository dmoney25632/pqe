/**
 * Regressions from an accuracy pass over real repositories (pyjwt, paramiko, panva/jose, jjwt,
 * spring-security-samples, rustls, h5bp server configs). Each snippet is a trimmed copy of a line
 * pqe missed or misreported.
 */
import { describe, expect, it } from "vitest";
import { scanFiles } from "../../src/scanner";
import { isTestOrVendor } from "../../src/scanner/paths";
import type { Finding } from "../../src/types";

const run = (path: string, content: string) => scanFiles([{ path, content }]).findings;
const at = (fs: Finding[], line: number) => fs.filter((f) => f.line === line).map((f) => `${f.algorithmId}@${f.severity}`).sort();

describe("Python (pyca/cryptography, PyNaCl, hand-rolled DH)", () => {
  it("reports padding.PKCS1v15() as an RSA signature, or encryption when passed to encrypt()", () => {
    const py = [
      "from cryptography.hazmat.primitives.asymmetric import padding",
      "def sign(key, msg, h):",
      "    return key.sign(msg, padding.PKCS1v15(), h)",
      "def sign2(self, data):",
      "    return self.key.sign(",
      "        data=data,",
      "        padding=padding.PKCS1v15(),",
      "    )",
      "def enc(pub, m):",
      "    return pub.encrypt(m, padding.PKCS1v15())",
    ].join("\n");
    const fs = run("jwt/algorithms.py", py);
    expect(at(fs, 3)).toEqual(["rsa@high"]);
    expect(at(fs, 7)).toEqual(["rsa@high"]);
    expect(at(fs, 10)).toEqual(["rsa@critical"]);
  });

  it("reports ECDSA()/ECDH() imported by name from the ec module", () => {
    const py = [
      "from cryptography.hazmat.primitives.asymmetric.ec import (",
      "    ECDSA,",
      "    ECDH,",
      ")",
      "der_sig = key.sign(msg, ECDSA(self.hash_alg()))",
      "k = priv.exchange(ECDH(), peer)",
    ].join("\n");
    const fs = run("jwt/algorithms.py", py);
    expect(at(fs, 5)).toEqual(["ecdsa@high"]);
    expect(at(fs, 6)).toEqual(["ecdh@critical"]);
  });

  it("does not report a local ECDSA() that is not the cryptography class", () => {
    expect(run("a.py", "from cryptography.hazmat.primitives.asymmetric.ec import SECP256R1\nclass ECDSA: pass\nx = ECDSA()\n")).toEqual([]);
  });

  it("reports hand-rolled Diffie-Hellman (3-argument pow with a prime modulus)", () => {
    const py = "class KexGroup14:\n    def start(self):\n        self.e = pow(self.G, self.x, self.P)\n        K = pow(self.f, self.x, self.P)\n";
    const fs = run("paramiko/kex_group14.py", py);
    expect(at(fs, 3)).toEqual(["dh@critical"]);
    expect(at(fs, 4)).toEqual(["dh@critical"]);
    expect(run("m.py", "y = pow(a, b, n)\nz = pow(2, 29)\n")).toEqual([]);
  });

  it("reports PyNaCl signing and Box keys", () => {
    const py = "import nacl.signing\nsk = nacl.signing.SigningKey(seed)\nvk = nacl.signing.VerifyKey(raw)\n";
    const fs = run("ed25519key.py", py);
    expect(at(fs, 2)).toEqual(["ed25519@high"]);
    expect(at(fs, 3)).toEqual(["ed25519@high"]);
    const box = run("box.py", "from nacl.public import PrivateKey, Box\nsk = PrivateKey.generate()\nb = Box(sk, pk)\n");
    expect(at(box, 2).length + at(box, 3).length).toBe(2);
    expect(box.every((f) => f.algorithmId === "x25519")).toBe(true);
    // The ecdsa package also has SigningKey: not PyNaCl.
    expect(run("e.py", "from ecdsa import VerifyKey\nvk = VerifyKey(raw)\n")).toEqual([]);
  });

  it("does not call the X25519 half of a hybrid ML-KEM exchange classical", () => {
    const py = "from cryptography.hazmat.primitives.asymmetric import mlkem\nfrom cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey\nk = X25519PrivateKey.generate()\nm = mlkem.MLKEM768PrivateKey.generate()\n";
    const fs = run("paramiko/kex_mlkem.py", py);
    expect(fs.filter((f) => f.severity === "critical")).toEqual([]);
    // A file that also drives the classical curve25519 exchange keeps the X25519 finding.
    expect(at(run("tests/test_kex.py", "from paramiko.kex_curve25519 import KexCurve25519\nfrom paramiko.kex_mlkem import KexMLKEM768X25519\nk = X25519PrivateKey.from_private_bytes(b)\n"), 3)).toEqual(["x25519@high"]);
    // Without ML-KEM in the file it stays a critical classical key exchange.
    expect(at(run("kex_curve25519.py", "from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey\nk = X25519PrivateKey.generate()\n"), 2)).toEqual(["x25519@critical"]);
  });
});

describe("JavaScript WebCrypto", () => {
  it("reports parameterless { name: 'X25519' } / { name: 'Ed25519' } algorithm objects", () => {
    const ts = "export function alg(crv) {\n  if (crv === 'X25519') {\n    return { name: 'X25519' }\n  }\n  return crypto.subtle.deriveBits(x, k, 256)\n}\nconst s = { name: 'Ed25519' }\n";
    const fs = run("src/lib/jwe_algorithms.ts", ts);
    expect(at(fs, 3)).toEqual(["x25519@critical"]);
    expect(at(fs, 7)).toEqual(["ed25519@high"]);
  });

  it("still ignores data objects that only carry a name", () => {
    expect(run("a.ts", "crypto.subtle;\nconst algs = [{ name: 'Ed25519', kty: 'OKP', family: 'okp' }]\n").filter((f) => f.algorithmId === "ed25519")).toEqual([]);
  });
});

describe("JVM", () => {
  it("resolves getInstance(CONSTANT) and reports JCA name constants passed to helpers", () => {
    const java = [
      "class StandardKeyAlgorithms {",
      '  private static final String RSA1_5_TRANSFORMATION = "RSA/ECB/PKCS1Padding";',
      '  private static final String PSS_JCA_NAME = "RSASSA-PSS";',
      '  private static final String KPG = "EC";',
      "  void f() throws Exception {",
      "    register(new DefaultRsaKeyAlgorithm(RSA1_5_TRANSFORMATION));",
      "    KeyPairGenerator g = KeyPairGenerator.getInstance(KPG);",
      "  }",
      "}",
    ].join("\n");
    const fs = run("impl/src/main/java/StandardKeyAlgorithms.java", java);
    expect(at(fs, 2)).toEqual(["rsa@critical"]);
    expect(at(fs, 3)).toEqual(["rsa@high"]);
    expect(at(fs, 7)).toEqual(["ecdsa@high"]);
    expect(at(fs, 4)).toEqual([]); // reported at the getInstance call instead
  });

  it("ignores ordinary string constants", () => {
    expect(run("A.java", 'class A { static final String NAME = "RSA"; static final String T = "application/json"; }')).toEqual([]);
  });

  it("reports Nimbus JWK builders and Spring's RSA JWT decoder", () => {
    const java = [
      "import com.nimbusds.jose.jwk.RSAKey;",
      "class C {",
      "  JWK jwk = new RSAKey.Builder(this.key).privateKey(this.priv).build();",
      "  JwtDecoder d = NimbusJwtDecoder.withPublicKey(this.key).build();",
      "  RSAKey enc = new RSAKey.Builder(n, e).privateKey(k).keyUse(KeyUse.ENCRYPTION).build();",
      "}",
    ].join("\n");
    const fs = run("src/main/java/com/acme/RestConfig.java", java);
    expect(at(fs, 3)).toEqual(["rsa@high"]);
    expect(at(fs, 4)).toEqual(["rsa@high"]);
    expect(at(fs, 5)).toEqual(["rsa@critical"]);
  });
});

describe("server configuration", () => {
  it("reports Apache SSLOpenSSLConfCmd ECDHParameters", () => {
    const conf = "<IfModule mod_ssl.c>\n    SSLOpenSSLConfCmd ECDHParameters X25519\n    SSLOpenSSLConfCmd ECDHParameters Automatic\n</IfModule>\n";
    const fs = run("h5bp/tls/policy_strict.conf", conf);
    expect(at(fs, 2)).toEqual(["x25519@critical"]);
    expect(at(fs, 3)).toEqual([]);
  });
});

describe("test / example path classification", () => {
  it.each([
    "rustls-aws-lc-rs/benches/benchmarks.rs",
    "test-ca/rsa-2048/end.key",
    "rustls-test/src/lib.rs",
    "test-d/api.ts",
    "src/integTest/java/example/X509Tests.java",
    "cookbook/jwe.mjs",
    "fuzz/fuzz_targets/client.rs",
    "pkg/testutil/keys.go",
    "integration-tests/tls.py",
  ])("%s is test/example code", (p) => {
    expect(isTestOrVendor(p)).toBe(true);
  });

  it.each(["src/latest/rsa.ts", "contest/main.go", "attestation/sign.py", "src/testimony.ts"])("%s is production code", (p) => {
    expect(isTestOrVendor(p)).toBe(false);
  });
});
