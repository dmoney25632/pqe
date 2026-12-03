import type { Language } from "../../types";
import { splitArgs } from "./javascript";
import { groupListPicks, hashPick, numberArg, rsaPick, rule, type Pick, type Rule } from "./types";

const RS: Language[] = ["rust"];

export const rustRules: Rule[] = [
  rule({
    id: "rust.rsa.new",
    languages: RS,
    hints: ["RsaPrivateKey::new"],
    pattern: /\bRsaPrivateKey::new\s*\(/g,
    resolve: (ctx) => {
      const a = splitArgs(ctx.args());
      return rsaPick(numberArg(ctx, a[1]), { op: "key generation", keygen: true });
    },
  }),
  rule({
    id: "rust.openssl.rsa.generate",
    languages: RS,
    hints: ["Rsa::generate"],
    pattern: /\bRsa::generate\s*\(\s*([\w.]+)/g,
    resolve: (ctx) => rsaPick(numberArg(ctx, ctx.m[1]), { op: "key generation", keygen: true }),
  }),
  rule({
    id: "rust.rsa.encrypt",
    languages: RS,
    hints: ["Oaep", "Pkcs1v15Encrypt"],
    pattern: /\b(?:Oaep::new(?:::<\w+>)?\s*\(|Pkcs1v15Encrypt\b)/g,
    algorithm: "rsa",
    primitive: "public-key-encryption",
    op: "encryption",
  }),
  rule({
    id: "rust.rsa.sign",
    languages: RS,
    hints: ["Pkcs1v15Sign", "RsaKeyPair", "RSA_PKCS1", "RSA_PSS"],
    pattern: /\b(?:Pkcs1v15Sign::new|RsaKeyPair::from_(?:pkcs8|der)|signature::(?:RSA_PKCS1_\w+|RSA_PSS_\w+))/g,
    algorithm: "rsa",
    primitive: "signature",
    op: "signature",
  }),
  rule({
    id: "rust.ring.ecdsa",
    languages: RS,
    hints: ["ECDSA_P"],
    pattern: /\b(?:signature::)?ECDSA_P(256|384)_SHA\d+_\w+/g,
    resolve: (ctx) => ({ algorithmId: "ecdsa", op: "signature", detail: `curve P-${ctx.m[1]}` }),
  }),
  rule({
    id: "rust.ring.ed25519",
    languages: RS,
    hints: ["Ed25519KeyPair", "signature::ED25519"],
    pattern: /\b(?:Ed25519KeyPair::(?:generate_pkcs8|from_pkcs8\w*|from_seed\w*)|signature::ED25519\b)/g,
    algorithm: "ed25519",
    op: "signature",
  }),
  rule({
    id: "rust.ring.agreement",
    languages: RS,
    hints: ["agreement::"],
    pattern: /\bagreement::(X25519|ECDH_P256|ECDH_P384)\b/g,
    resolve: (ctx) => ({ algorithmId: ctx.m[1] === "X25519" ? "x25519" : "ecdh", op: "key agreement" }),
  }),
  rule({
    id: "rust.rustcrypto.ec",
    languages: RS,
    hints: ["p256::", "p384::", "p521::", "k256::"],
    pattern: /\b(p256|p384|p521|k256)::(ecdsa|ecdh)\b/g,
    confidence: "medium",
    resolve: (ctx): Pick => ({ algorithmId: ctx.m[2] === "ecdh" ? "ecdh" : "ecdsa", op: ctx.m[2] === "ecdh" ? "key agreement" : "signature", detail: `curve ${ctx.m[1]}` }),
  }),
  rule({
    id: "rust.dalek",
    languages: RS,
    hints: ["dalek"],
    pattern: /\b(ed25519_dalek|x25519_dalek)::/g,
    resolve: (ctx): Pick => (ctx.m[1] === "ed25519_dalek" ? { algorithmId: "ed25519", op: "import" } : { algorithmId: "x25519", op: "import" }),
    kind: "import",
    priority: -10,
  }),
  rule({
    id: "rust.dalek.call",
    languages: RS,
    hints: ["SigningKey::generate", "EphemeralSecret::", "StaticSecret::"],
    pattern: /\b(SigningKey::generate|EphemeralSecret::(?:random_from_rng|random|new)|StaticSecret::(?:random_from_rng|random|new))\s*\(/g,
    fileRequires: /ed25519_dalek|x25519_dalek/,
    priority: 1,
    resolve: (ctx): Pick => (ctx.m[1]!.startsWith("SigningKey") ? { algorithmId: "ed25519", op: "key generation" } : { algorithmId: "x25519", op: "key agreement" }),
  }),
  rule({
    id: "rust.hash",
    languages: RS,
    hints: ["md5::", "Md5", "Sha1", "sha1"],
    pattern: /\b(?:md5::compute\s*\(|(Md5|Sha1)::(?:new|digest)\s*\()/g,
    hashContext: true,
    resolve: (ctx) => hashPick(ctx.m[1] ?? "md5"),
  }),
  rule({
    id: "rust.rustls.kx",
    languages: RS,
    hints: ["kx_group::"],
    pattern: /\bkx_group::(X25519MLKEM768|SECP256R1MLKEM768|MLKEM768|X25519|SECP256R1|SECP384R1)\b/g,
    resolve: (ctx) => groupListPicks(ctx.m[1]!),
  }),
  rule({
    id: "rust.pq",
    languages: RS,
    hints: ["MlKem", "MlDsa", "kyber", "dilithium", "mlkem", "mldsa", "sphincs", "slh_dsa"],
    pattern: /\b(?:MlKem(512|768|1024)|MlDsa(44|65|87)|pqcrypto_(?:kyber|mlkem)::(?:kyber|mlkem)(512|768|1024)|pqcrypto_(?:dilithium|mldsa)::(?:dilithium|mldsa)(\d+)|pqcrypto_sphincsplus|slh_dsa::)/g,
    resolve: (ctx): Pick | null => {
      const kem = ctx.m[1] ?? ctx.m[3];
      if (kem) return { algorithmId: `ml-kem-${kem}`, op: "key encapsulation" };
      const d = ctx.m[2] ?? ctx.m[4];
      if (d) {
        const map: Record<string, string> = { "2": "44", "3": "65", "5": "87", "44": "44", "65": "65", "87": "87" };
        return { algorithmId: `ml-dsa-${map[d] ?? "65"}`, op: "signature" };
      }
      return { algorithmId: "slh-dsa", op: "signature" };
    },
  }),
];
