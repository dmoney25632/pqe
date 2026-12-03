import type { Language } from "../../types";
import { int, numberArg, rsaPick, rule, type Pick, type Rule } from "./types";

const CS: Language[] = ["csharp"];

export const dotnetRules: Rule[] = [
  rule({
    id: "cs.rsa.create",
    languages: CS,
    hints: ["RSA"],
    pattern: /\b(?:RSA\.Create|new\s+RSACryptoServiceProvider|new\s+RSACng|new\s+RSAOpenSsl)\s*\(\s*([\w.]*)\s*\)/g,
    resolve: (ctx) => {
      let bits = numberArg(ctx, ctx.m[1] || undefined);
      if (bits === undefined) bits = int(ctx.after(300, /RSA\.Create|new\s+RSA/).match(/\.KeySize\s*=\s*(\d+)/)?.[1]);
      return rsaPick(bits, { op: "key generation", keygen: true });
    },
  }),
  rule({
    id: "cs.rsa.encrypt",
    languages: CS,
    hints: ["RSAEncryptionPadding", "RSAPKCS1KeyExchange", "RSAOAEPKeyExchange"],
    pattern: /\b(?:RSAEncryptionPadding\.\w+|new\s+RSA(?:PKCS1|OAEP)KeyExchange(?:Formatter|Deformatter))/g,
    algorithm: "rsa",
    primitive: "public-key-encryption",
    op: "encryption",
  }),
  rule({
    id: "cs.rsa.sign",
    languages: CS,
    hints: ["RSASignaturePadding"],
    pattern: /\bRSASignaturePadding\.\w+/g,
    algorithm: "rsa",
    primitive: "signature",
    op: "signature",
  }),
  rule({
    id: "cs.ecdsa",
    languages: CS,
    hints: ["ECDsa"],
    pattern: /\b(?:ECDsa\.Create|new\s+ECDsaCng|new\s+ECDsaOpenSsl)\s*\(\s*(?:ECCurve\.NamedCurves\.(\w+))?/g,
    resolve: (ctx) => ({ algorithmId: "ecdsa", op: /^new/.test(ctx.m[0]) && !ctx.m[1] ? "signing key" : "key generation", detail: ctx.m[1] ? `curve ${ctx.m[1]}` : undefined }),
  }),
  rule({
    id: "cs.cng",
    languages: CS,
    hints: ["CngAlgorithm."],
    pattern: /\bCngAlgorithm\.(ECDsaP(?:256|384|521)|ECDsa|ECDiffieHellmanP(?:256|384|521)|ECDiffieHellman|Rsa)\b/g,
    resolve: (ctx): Pick => {
      const a = ctx.m[1]!;
      if (a.startsWith("ECDsa")) return { algorithmId: "ecdsa", op: "CNG key", detail: a.length > 5 ? `curve ${a.slice(5)}` : undefined };
      if (a.startsWith("ECDiffieHellman")) return { algorithmId: "ecdh", op: "CNG key", detail: a.length > 15 ? `curve ${a.slice(15)}` : undefined };
      return { algorithmId: "rsa", op: "CNG key", keygen: true };
    },
  }),
  rule({
    id: "cs.ecdh",
    languages: CS,
    hints: ["ECDiffieHellman"],
    pattern: /\b(?:ECDiffieHellman\.Create|new\s+ECDiffieHellmanCng|new\s+ECDiffieHellmanOpenSsl)\s*\(/g,
    algorithm: "ecdh",
    op: "key agreement",
  }),
  rule({
    id: "cs.dsa",
    languages: CS,
    hints: ["DSA"],
    pattern: /\b(?:DSA\.Create|new\s+DSACryptoServiceProvider|new\s+DSACng)\s*\(/g,
    algorithm: "dsa",
    op: "signature",
  }),
  rule({
    id: "cs.hash",
    languages: CS,
    hints: ["MD5", "SHA1", "SHA256", "SHA384", "SHA512"],
    pattern: /\b(?:(MD5|SHA1|SHA256|SHA384|SHA512)\.(?:Create|HashData|HashDataAsync)\s*\(|new\s+(MD5|SHA1|SHA256|SHA512)(?:CryptoServiceProvider|Managed|Cng)\s*\()/g,
    hashContext: true,
    resolve: (ctx): Pick | null => {
      const h = (ctx.m[1] ?? ctx.m[2]!).toLowerCase();
      return { md5: { algorithmId: "md5" }, sha1: { algorithmId: "sha1" }, sha256: { algorithmId: "sha-256" }, sha384: { algorithmId: "sha-384" }, sha512: { algorithmId: "sha-512" } }[h] ?? null;
    },
  }),
  rule({
    id: "cs.hmac",
    languages: CS,
    hints: ["HMAC"],
    pattern: /\b(?:new\s+)?HMAC(MD5|SHA1|SHA256|SHA384|SHA512)\b(?:\s*\(|\.HashData)/g,
    resolve: (ctx) => ({ algorithmId: { MD5: "hmac-md5", SHA1: "hmac-sha1", SHA256: "hmac-sha256", SHA384: "hmac-sha512", SHA512: "hmac-sha512" }[ctx.m[1]!]!, op: "MAC" }),
  }),
  rule({
    id: "cs.cipher.legacy",
    languages: CS,
    hints: ["DES", "RC2"],
    pattern: /\b(?:(TripleDES|DES)\.Create\s*\(|new\s+(TripleDES|DES)CryptoServiceProvider\s*\()/g,
    resolve: (ctx) => ({ algorithmId: (ctx.m[1] ?? ctx.m[2]) === "DES" ? "des" : "3des", op: "encryption" }),
  }),
  rule({
    id: "cs.cipher.ecb",
    languages: CS,
    hints: ["CipherMode.ECB", "EncryptEcb", "DecryptEcb"],
    pattern: /\b(?:CipherMode\.ECB\b|\.(?:Encrypt|Decrypt)Ecb\s*\()/g,
    algorithm: "aes-ecb",
    op: "encryption",
  }),
  rule({
    id: "cs.aes.keysize",
    languages: CS,
    hints: ["KeySize"],
    pattern: /\bAes\.Create\s*\(\s*\)/g,
    resolve: (ctx) => {
      const ks = int(ctx.after(300, /Aes\.Create/).match(/\.KeySize\s*=\s*(\d+)/)?.[1]);
      if (ks === 128) return { algorithmId: "aes-128", keyBits: 128, op: "encryption" };
      if (ks === 256) return { algorithmId: "aes-256", keyBits: 256, op: "encryption" };
      return null;
    },
  }),
  rule({
    id: "cs.tls.legacy",
    languages: CS,
    hints: ["SslProtocols", "SecurityProtocolType"],
    pattern: /\b(?:SslProtocols\.(?:Tls|Tls11|Ssl2|Ssl3)|SecurityProtocolType\.(?:Tls|Tls11|Ssl3))\b/g,
    algorithm: "tls-legacy",
    op: "configuration",
  }),
  rule({
    id: "cs.kdf",
    languages: CS,
    hints: ["Rfc2898DeriveBytes", "HKDF"],
    pattern: /\b(?:new\s+Rfc2898DeriveBytes|Rfc2898DeriveBytes\.Pbkdf2|(HKDF)\.DeriveKey)\s*\(/g,
    resolve: (ctx) => ({ algorithmId: ctx.m[1] ? "hkdf" : "pbkdf2", op: "key derivation" }),
  }),
  rule({
    id: "cs.pq",
    languages: CS,
    hints: ["MLKem", "MLDsa", "SlhDsa"],
    pattern: /\b(?:MLKemAlgorithm\.MLKem(512|768|1024)|MLDsaAlgorithm\.MLDsa(44|65|87)|SlhDsaAlgorithm\.\w+)/g,
    resolve: (ctx): Pick => {
      if (ctx.m[1]) return { algorithmId: `ml-kem-${ctx.m[1]}`, op: "key encapsulation" };
      if (ctx.m[2]) return { algorithmId: `ml-dsa-${ctx.m[2]}`, op: "signature" };
      return { algorithmId: "slh-dsa", op: "signature" };
    },
  }),
];
