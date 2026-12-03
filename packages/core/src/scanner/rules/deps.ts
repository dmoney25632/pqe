/**
 * Dependency manifests: an inventory of crypto libraries (info / low) and credit for post-quantum ones.
 * Real usage is reported at call sites; these findings never go above "low".
 */
import type { Pick } from "./types";

export interface DepHit {
  ruleId: string;
  pick: Pick;
  index: number;
}

type Lib = [name: string, algorithmId: string, note?: string];

const LIB = "crypto-library";
const PQ = "pq-library";

const NPM: Lib[] = [
  ["@noble/post-quantum", PQ], ["crystals-kyber", PQ], ["crystals-kyber-js", PQ], ["mlkem", PQ], ["pqc-kyber", PQ], ["liboqs-node", PQ], ["@openforge-sh/liboqs", PQ], ["@dashlane/pqc-kem-kyber512-node", PQ],
  ["node-rsa", "rsa"], ["elliptic", "ecdsa"], ["secp256k1", "ecdsa"], ["@noble/secp256k1", "ecdsa"], ["@noble/ed25519", "ed25519"], ["ed25519", "ed25519"], ["eccrypto", "ecies"], ["eciesjs", "ecies"],
  ["md5", "md5"], ["sha1", "sha1"], ["js-md5", "md5"], ["blueimp-md5", "md5"],
  ["node-forge", LIB], ["jsonwebtoken", LIB], ["jose", LIB], ["node-jose", LIB], ["jws", LIB], ["jsrsasign", LIB], ["crypto-js", LIB], ["tweetnacl", LIB], ["libsodium-wrappers", LIB], ["sodium-native", LIB],
  ["sshpk", LIB], ["ssh2", LIB], ["openpgp", LIB], ["@noble/curves", LIB], ["@noble/hashes", LIB], ["@peculiar/webcrypto", LIB], ["@peculiar/x509", LIB], ["selfsigned", LIB], ["pem", LIB],
  ["bcrypt", "bcrypt"], ["bcryptjs", "bcrypt"], ["argon2", "argon2"], ["@node-rs/argon2", "argon2"], ["@node-rs/bcrypt", "bcrypt"],
];
const PYPI: Lib[] = [
  ["liboqs-python", PQ], ["oqs", PQ], ["pqcrypto", PQ], ["kyber-py", PQ], ["dilithium-py", PQ], ["pqc", PQ], ["mlkem", PQ], ["quantcrypt", PQ],
  ["rsa", "rsa"], ["ecdsa", "ecdsa"], ["ed25519", "ed25519"],
  ["pycrypto", LIB, "PyCrypto is unmaintained since 2013; switch to pycryptodome or cryptography"],
  ["cryptography", LIB], ["pycryptodome", LIB], ["pycryptodomex", LIB], ["pyjwt", LIB], ["python-jose", LIB], ["jwcrypto", LIB], ["authlib", LIB], ["paramiko", LIB], ["pynacl", LIB], ["pyopenssl", LIB], ["m2crypto", LIB], ["passlib", LIB],
  ["bcrypt", "bcrypt"], ["argon2-cffi", "argon2"],
];
const GO: Lib[] = [
  ["github.com/cloudflare/circl", PQ], ["github.com/open-quantum-safe/liboqs-go", PQ], ["filippo.io/mlkem768", PQ],
  ["golang.org/x/crypto", LIB], ["github.com/golang-jwt/jwt", LIB], ["github.com/go-jose/go-jose", LIB], ["gopkg.in/square/go-jose.v2", LIB], ["github.com/lestrrat-go/jwx", LIB], ["github.com/dgrijalva/jwt-go", LIB, "dgrijalva/jwt-go is unmaintained; use github.com/golang-jwt/jwt"],
];
const CARGO: Lib[] = [
  ["ml-kem", PQ], ["ml-dsa", PQ], ["slh-dsa", PQ], ["pqcrypto", PQ], ["pqcrypto-kyber", PQ], ["pqcrypto-mlkem", PQ], ["pqcrypto-dilithium", PQ], ["pqcrypto-mldsa", PQ], ["pqcrypto-sphincsplus", PQ], ["oqs", PQ], ["libcrux-ml-kem", PQ], ["libcrux-ml-dsa", PQ], ["pqc_kyber", PQ], ["fips203", PQ], ["fips204", PQ], ["fips205", PQ],
  ["rsa", "rsa"], ["p256", "ecdsa"], ["p384", "ecdsa"], ["p521", "ecdsa"], ["k256", "ecdsa"], ["ed25519-dalek", "ed25519"], ["x25519-dalek", "x25519"], ["md5", "md5"], ["md-5", "md5"], ["sha1", "sha1"],
  ["ring", LIB], ["rustls", LIB], ["openssl", LIB], ["aws-lc-rs", LIB], ["jsonwebtoken", LIB], ["rcgen", LIB], ["ssh-key", LIB], ["russh", LIB], ["sequoia-openpgp", LIB],
];
const MAVEN: Lib[] = [
  ["bcpqc-jdk18on", PQ], ["bcpqc-jdk15on", PQ], ["liboqs-java", PQ],
  ["bcprov-jdk18on", LIB, "Bouncy Castle 1.79+ also ships ML-KEM / ML-DSA / SLH-DSA"], ["bcprov-jdk15on", LIB, "bcprov-jdk15on is end-of-life; move to bcprov-jdk18on, which also ships ML-KEM / ML-DSA"], ["bcpkix-jdk18on", LIB],
  ["jjwt", LIB], ["jjwt-api", LIB], ["java-jwt", LIB], ["nimbus-jose-jwt", LIB], ["tink", LIB], ["jsch", LIB], ["sshj", LIB],
];
const NUGET: Lib[] = [["BouncyCastle.Cryptography", LIB, "BouncyCastle.Cryptography 2.x includes ML-KEM / ML-DSA"], ["Portable.BouncyCastle", LIB], ["System.IdentityModel.Tokens.Jwt", LIB], ["jose-jwt", LIB], ["SSH.NET", LIB]];
const GEM: Lib[] = [["jwt", LIB], ["rbnacl", LIB], ["ed25519", "ed25519"], ["bcrypt", "bcrypt"], ["net-ssh", LIB], ["openssl", LIB]];
const COMPOSER: Lib[] = [["firebase/php-jwt", LIB], ["phpseclib/phpseclib", LIB], ["lcobucci/jwt", LIB], ["defuse/php-encryption", LIB], ["paragonie/halite", LIB], ["web-token/jwt-framework", LIB]];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

function finder(flavor: string, name: string): RegExp | undefined {
  const n = esc(name);
  switch (flavor) {
    case "package.json":
    case "composer":
      return new RegExp(`"${n}"\\s*:`, "g");
    case "requirements":
      return new RegExp(`^[ \\t]*${n}(?:\\[[^\\]]*\\])?[ \\t]*(?:[=<>~!;@ \\t]|$)`, "gim");
    case "pyproject":
    case "setup.py":
      return new RegExp(`(?:^[ \\t]*|["'])${n}(?:\\[[^\\]]*\\])?[ \\t]*(?:[=<>~!^;,"' \\t]|$)`, "gim");
    case "go.mod":
      return new RegExp(`(?:^|\\s)${n}(?:/[\\w./-]*)?\\s+v\\d`, "gm");
    case "cargo":
      return new RegExp(`^[ \\t]*(?:${n}[ \\t]*=|\\[(?:[\\w.-]*\\.)?dependencies\\.${n}\\])`, "gm");
    case "pom":
      return new RegExp(`<artifactId>\\s*${n}\\s*</artifactId>`, "g");
    case "gradle":
      return new RegExp(`['"][\\w.-]+:${n}(?::|['"])`, "g");
    case "nuget":
      return new RegExp(`(?:Include|id)\\s*=\\s*"${n}"`, "gi");
    case "gemfile":
      return new RegExp(`^\\s*gem\\s+['"]${n}['"]`, "gm");
    default:
      return undefined;
  }
}

function libsFor(flavor: string): Lib[] {
  switch (flavor) {
    case "package.json": return NPM;
    case "requirements": case "pyproject": case "setup.py": return PYPI;
    case "go.mod": return GO;
    case "cargo": return CARGO;
    case "pom": case "gradle": return MAVEN;
    case "nuget": return NUGET;
    case "gemfile": return GEM;
    case "composer": return COMPOSER;
    default: return [];
  }
}

export function detectDependencies(text: string, flavor: string): DepHit[] {
  const out: DepHit[] = [];
  for (const [name, algorithmId, note] of libsFor(flavor)) {
    const re = finder(flavor, name);
    if (!re) continue;
    re.lastIndex = 0;
    const m = re.exec(text);
    if (!m) continue;
    const pos = m[0].toLowerCase().indexOf(name.toLowerCase());
    const at = m.index + Math.max(0, pos);
    const pq = algorithmId === PQ;
    out.push({
      ruleId: pq ? "dep.pq-library" : algorithmId === LIB ? "dep.crypto-library" : `dep.${algorithmId}`,
      pick: { algorithmId, op: pq ? "dependency (post-quantum library)" : "dependency", detail: note ? `${name}: ${note}` : name },
      index: at,
    });
  }
  if (flavor === "go.mod") {
    const go = text.match(/^go\s+1\.(\d+)/m);
    const tc = text.match(/^toolchain\s+go1\.(\d+)/m);
    const minor = Math.max(Number(go?.[1] ?? 0), Number(tc?.[1] ?? 0));
    if (minor >= 24 && !/tlsmlkem\s*=\s*0/.test(text)) {
      const idx = (tc && Number(tc[1]) >= 24 ? tc.index : go?.index) ?? 0;
      out.push({ ruleId: "dep.go.default-pq-tls", pick: { algorithmId: "x25519mlkem768", op: "default TLS key exchange", detail: `Go 1.${minor} crypto/tls negotiates X25519MLKEM768 by default`, confidence: "medium" }, index: idx });
    }
  }
  return out;
}
