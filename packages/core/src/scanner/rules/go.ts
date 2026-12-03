import type { Language } from "../../types";
import { secretContext, splitArgs } from "./javascript";
import { groupListPicks, hashPick, numberArg, rsaPick, rule, type Pick, type Rule } from "./types";

const GO: Language[] = ["go"];
const imp = (pkg: string) => new RegExp(`"${pkg.replace(/[/.]/g, "\\$&")}"`);

const CURVE_ALG: Record<string, string> = { P224: "ecdsa", P256: "ecdsa", P384: "ecdsa", P521: "ecdsa" };

export const goRules: Rule[] = [
  rule({
    id: "go.rsa.GenerateKey",
    languages: GO,
    hints: ["rsa.Generate"],
    pattern: /\brsa\.Generate(?:Multiprime)?Key\s*\(/g,
    fileRequires: imp("crypto/rsa"),
    resolve: (ctx) => {
      const a = splitArgs(ctx.args());
      return rsaPick(numberArg(ctx, a[a.length - 1]), { op: "key generation", keygen: true });
    },
  }),
  rule({
    id: "go.rsa.encrypt",
    languages: GO,
    hints: ["rsa."],
    pattern: /\brsa\.(EncryptOAEP|EncryptPKCS1v15|DecryptOAEP|DecryptPKCS1v15|DecryptPKCS1v15SessionKey)\s*\(/g,
    fileRequires: imp("crypto/rsa"),
    algorithm: "rsa",
    primitive: "public-key-encryption",
    op: "encryption",
  }),
  rule({
    id: "go.rsa.sign",
    languages: GO,
    hints: ["rsa."],
    pattern: /\brsa\.(SignPKCS1v15|SignPSS|VerifyPKCS1v15|VerifyPSS)\s*\(/g,
    fileRequires: imp("crypto/rsa"),
    algorithm: "rsa",
    primitive: "signature",
    op: "signature",
  }),
  rule({
    id: "go.ecdsa",
    languages: GO,
    hints: ["ecdsa."],
    pattern: /\becdsa\.(GenerateKey|Sign|SignASN1|Verify|VerifyASN1)\s*\(\s*(?:elliptic\.(P224|P256|P384|P521)\(\))?/g,
    fileRequires: imp("crypto/ecdsa"),
    resolve: (ctx) => ({
      algorithmId: CURVE_ALG[ctx.m[2] ?? "P256"] ?? "ecdsa",
      op: ctx.m[1] === "GenerateKey" ? "key generation" : "signature",
      detail: ctx.m[2] ? `curve ${ctx.m[2]}` : undefined,
    }),
  }),
  rule({
    id: "go.ecdh",
    languages: GO,
    hints: ["ecdh."],
    pattern: /\becdh\.(P256|P384|P521|X25519)\s*\(\s*\)/g,
    fileRequires: imp("crypto/ecdh"),
    resolve: (ctx) => ({ algorithmId: ctx.m[1] === "X25519" ? "x25519" : "ecdh", op: "key agreement", detail: `curve ${ctx.m[1]}` }),
  }),
  rule({
    id: "go.elliptic.GenerateKey",
    languages: GO,
    hints: ["elliptic.GenerateKey"],
    pattern: /\belliptic\.GenerateKey\s*\(/g,
    algorithm: "ecdh",
    op: "key generation",
    keygen: true,
  }),
  rule({
    id: "go.ed25519",
    languages: GO,
    hints: ["ed25519."],
    pattern: /\bed25519\.(GenerateKey|Sign|NewKeyFromSeed|Verify)\s*\(/g,
    resolve: (ctx) => ({ algorithmId: "ed25519", op: ctx.m[1] === "GenerateKey" || ctx.m[1] === "NewKeyFromSeed" ? "key generation" : "signature" }),
  }),
  rule({
    id: "go.curve25519",
    languages: GO,
    hints: ["curve25519."],
    pattern: /\bcurve25519\.(X25519|ScalarMult|ScalarBaseMult)\s*\(/g,
    algorithm: "x25519",
    op: "key agreement",
  }),
  rule({
    id: "go.dsa",
    languages: GO,
    hints: ["dsa."],
    pattern: /\bdsa\.(GenerateParameters|GenerateKey|Sign)\s*\(/g,
    fileRequires: imp("crypto/dsa"),
    algorithm: "dsa",
    op: "signature",
  }),
  rule({
    id: "go.hash",
    languages: GO,
    hints: ["md5.", "sha1.", "sha256.", "sha512.", "sha3."],
    pattern: /\b(md5|sha1|sha256|sha512|sha3)\.(New|Sum|Sum224|Sum256|Sum384|Sum512|New224|New256|New384|New512)\s*\(/g,
    hashContext: true,
    resolve: (ctx) => {
      const pkg = ctx.m[1]!;
      if (!ctx.fileHas(new RegExp(`"(?:crypto|golang\\.org/x/crypto)/${pkg}"`))) return null;
      if (pkg === "sha512" && /384/.test(ctx.m[2]!)) return { algorithmId: "sha-384" };
      if (pkg === "sha256" && /224/.test(ctx.m[2]!)) return { algorithmId: "sha-224" };
      return hashPick(pkg === "sha3" ? "sha3" : pkg);
    },
  }),
  rule({
    id: "go.hmac",
    languages: GO,
    hints: ["hmac.New"],
    pattern: /\bhmac\.New\s*\(\s*(md5|sha1|sha256|sha512)\.New\b/g,
    resolve: (ctx) => ({ algorithmId: { md5: "hmac-md5", sha1: "hmac-sha1", sha256: "hmac-sha256", sha512: "hmac-sha512" }[ctx.m[1]!]!, op: "MAC" }),
  }),
  rule({
    id: "go.cipher.legacy",
    languages: GO,
    hints: ["des.", "rc4.", "blowfish."],
    pattern: /\b(des\.NewTripleDESCipher|des\.NewCipher|rc4\.NewCipher|blowfish\.NewCipher)\s*\(/g,
    resolve: (ctx) => {
      const f = ctx.m[1]!;
      if (f === "des.NewTripleDESCipher") return { algorithmId: "3des", op: "encryption" };
      if (f === "des.NewCipher") return { algorithmId: "des", op: "encryption" };
      if (f === "rc4.NewCipher") return { algorithmId: "rc4", op: "encryption" };
      return { algorithmId: "blowfish", op: "encryption" };
    },
  }),
  rule({
    id: "go.aes.NewCipher",
    languages: GO,
    hints: ["aes.NewCipher"],
    pattern: /\baes\.NewCipher\s*\(\s*(\w+)/g,
    resolve: (ctx) => {
      // key := make([]byte, 16)  /  key := []byte("16-char-literal..")
      const id = ctx.m[1]!;
      const m = ctx.text.match(new RegExp(`\\b${id}\\s*:?=\\s*make\\(\\[\\]byte,\\s*(\\d+)\\)`));
      const n = m ? Number(m[1]) : undefined;
      if (n === 16) return { algorithmId: "aes-128", keyBits: 128, op: "encryption" };
      if (n === 32) return { algorithmId: "aes-256", keyBits: 256, op: "encryption" };
      if (n === 24) return { algorithmId: "aes-192", keyBits: 192, op: "encryption" };
      return null;
    },
  }),
  rule({
    id: "go.chacha20poly1305",
    languages: GO,
    hints: ["chacha20poly1305.New"],
    pattern: /\bchacha20poly1305\.NewX?\s*\(/g,
    algorithm: "chacha20-poly1305",
    op: "encryption",
  }),
  rule({
    id: "go.tls.MinVersion",
    languages: GO,
    hints: ["MinVersion"],
    pattern: /\bMinVersion\s*[:=]\s*tls\.(VersionTLS10|VersionTLS11|VersionSSL30)\b/g,
    algorithm: "tls-legacy",
    op: "configuration",
  }),
  rule({
    id: "go.tls.CurvePreferences",
    languages: GO,
    hints: ["CurvePreferences"],
    pattern: /\bCurvePreferences\s*[:=]\s*\[\]tls\.CurveID\s*\{([^}]{0,500})\}/g,
    resolve: (ctx) => {
      const picks = groupListPicks(ctx.m[1]!);
      return picks.map((p) => (p.algorithmId === "x25519" || p.algorithmId === "ecdh"
        ? { ...p, detail: `${p.detail}; setting CurvePreferences without tls.X25519MLKEM768 turns off Go's default post-quantum key exchange` }
        : p));
    },
  }),
  rule({
    id: "go.tls.X25519MLKEM768",
    languages: GO,
    hints: ["X25519MLKEM768"],
    pattern: /\btls\.X25519MLKEM768\b/g,
    algorithm: "x25519mlkem768",
    op: "key exchange",
    priority: -1,
  }),
  rule({
    id: "go.mlkem",
    languages: GO,
    hints: ["mlkem", "mldsa", "kyber"],
    pattern: /\b(?:mlkem\.(?:GenerateKey|NewDecapsulationKey|NewEncapsulationKey)(768|1024)|mlkem(512|768|1024)\.(?:GenerateKeyPair|Scheme)|kyber(512|768|1024)\.(?:GenerateKeyPair|Scheme)|mldsa(44|65|87)\.(?:GenerateKey|Scheme|SignTo|Verify))\s*\(/g,
    resolve: (ctx): Pick => {
      const kem = ctx.m[1] ?? ctx.m[2] ?? ctx.m[3];
      if (kem) return { algorithmId: `ml-kem-${kem}`, op: "key encapsulation" };
      return { algorithmId: `ml-dsa-${ctx.m[4]}`, op: "signature" };
    },
  }),
  rule({
    id: "go.ssh.keyalgo",
    languages: GO,
    hints: ["ssh.KeyAlgo"],
    pattern: /\bssh\.KeyAlgo(RSA|RSASHA256|RSASHA512|ECDSA256|ECDSA384|ECDSA521|ED25519|DSA)\b/g,
    resolve: (ctx) => {
      const k = ctx.m[1]!;
      if (k.startsWith("RSA")) return { algorithmId: "ssh-rsa", op: "SSH host/user key" };
      if (k.startsWith("ECDSA")) return { algorithmId: "ssh-ecdsa", op: "SSH host/user key" };
      if (k === "ED25519") return { algorithmId: "ssh-ed25519", op: "SSH host/user key" };
      return { algorithmId: "dsa", op: "SSH host/user key" };
    },
  }),
  rule({
    id: "go.math.rand.secret",
    languages: GO,
    hints: ["rand."],
    pattern: /\brand\.(Read|Int|Intn|Int63|Uint32|Uint64)\s*\(/g,
    fileRequires: /"math\/rand(?:\/v2)?"/,
    fileExcludes: /"crypto\/rand"/,
    resolve: (ctx) => (ctx.m[1] === "Read" || secretContext(ctx) ? { algorithmId: "insecure-random", op: "used for a secret value", confidence: ctx.m[1] === "Read" ? "medium" : "high" } : null),
  }),
];
