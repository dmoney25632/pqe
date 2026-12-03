import type { Language } from "../../types";
import { secretContext } from "./javascript";
import { pqNamePick } from "./python";
import { hashPick, hmacPick, int, javaCipherPick, numberArg, rsaPick, rule, type MatchCtx, type Pick, type Rule } from "./types";

const JVM: Language[] = ["java", "kotlin"];

function kpgPick(alg: string, ctx: MatchCtx): Pick | null {
  const a = alg.toUpperCase();
  const after = ctx.after(400, /getInstance\s*\(/);
  const init = after.match(/\.initialize\s*\(\s*([\w.]+)/)?.[1];
  const curve = after.match(/ECGenParameterSpec\s*\(\s*"([^"]+)"/)?.[1] ?? after.match(/NamedParameterSpec\.(\w+)/)?.[1];
  if (a === "RSA" || a === "RSASSA-PSS") return rsaPick(numberArg(ctx, init), { op: "key generation", keygen: true, primitive: a === "RSASSA-PSS" ? "signature" : undefined });
  if (a === "EC" || a === "ECDSA") return { algorithmId: "ecdsa", op: "key generation", keygen: true, detail: curve ? `curve ${curve}` : undefined };
  if (a === "DSA") return { algorithmId: "dsa", op: "key generation" };
  if (a === "DH" || a === "DIFFIEHELLMAN") return { algorithmId: "dh", op: "key generation", keyBits: int(init) };
  if (a === "X25519" || a === "XDH") return { algorithmId: "x25519", op: "key generation" };
  if (a === "X448") return { algorithmId: "x448", op: "key generation" };
  if (a === "ED25519" || a === "EDDSA") return { algorithmId: "ed25519", op: "key generation" };
  if (a === "ED448") return { algorithmId: "ed448", op: "key generation" };
  if (a === "ECIES") return { algorithmId: "ecies", op: "key generation" };
  const pq = pqNamePick(alg);
  if (pq) return { ...pq, op: "key generation" };
  return null;
}

function signaturePicks(alg: string): Pick[] {
  const a = alg.toUpperCase();
  const out: Pick[] = [];
  const idx = a.indexOf("WITH");
  const hash = idx > 0 ? a.slice(0, idx) : undefined;
  const kind = idx > 0 ? a.slice(idx + 4) : a;
  const k = kind.replace(/ANDMGF1|\/PSS|INP1363FORMAT|\//g, "");
  if (/^RSA|RSASSA/.test(k)) out.push({ algorithmId: "rsa", primitive: "signature", op: "signature", detail: alg });
  else if (/^ECDSA|^EC$/.test(k)) out.push({ algorithmId: "ecdsa", op: "signature", detail: alg });
  else if (/^DSA/.test(k)) out.push({ algorithmId: "dsa", op: "signature", detail: alg });
  else if (/^ED25519|^EDDSA/.test(k)) out.push({ algorithmId: "ed25519", op: "signature" });
  else if (/^ED448/.test(k)) out.push({ algorithmId: "ed448", op: "signature" });
  else {
    const pq = pqNamePick(alg, true);
    if (pq) out.push(pq);
  }
  if (hash) {
    const h = hashPick(hash);
    if (h && (h.algorithmId === "md5" || h.algorithmId === "sha1")) out.push({ ...h, op: "hash in signature", detail: alg });
  }
  return out;
}

/** The algorithm argument of a JCA getInstance call: a string literal (group 1) or a constant resolved in the file (group 2). */
function jcaName(ctx: MatchCtx): string | undefined {
  if (ctx.m[1] !== undefined) return ctx.m[1];
  const id = ctx.m[2];
  if (!id) return undefined;
  return ctx.resolve(id.split(".").pop()!);
}

/** JCA transformation / signature names that are unambiguous on their own: "RSA/ECB/PKCS1Padding", "SHA256withECDSA", "RSASSA-PSS". */
const JCA_CONSTANT = /^(?:RSA\/[\w-]+\/[\w-]+|(?:SHA-?\d+|SHA3-\d+|MD5|SHA1)with(?:RSA|ECDSA|DSA|RSA\/PSS|RSAandMGF1)|RSASSA-PSS)$/i;

export const jvmRules: Rule[] = [
  rule({
    id: "java.KeyPairGenerator",
    languages: JVM,
    hints: ["KeyPairGenerator"],
    pattern: /\bKeyPairGenerator\.getInstance\s*\(\s*(?:"([\w-]+)"|([A-Za-z_][\w.]*)\s*[,)])/g,
    resolve: (ctx) => {
      const a = jcaName(ctx);
      return a ? kpgPick(a, ctx) : null;
    },
  }),
  rule({
    id: "java.KeyAgreement",
    languages: JVM,
    hints: ["KeyAgreement"],
    pattern: /\bKeyAgreement\.getInstance\s*\(\s*(?:"([\w-]+)"|([A-Za-z_][\w.]*)\s*[,)])/g,
    resolve: (ctx) => {
      const a = jcaName(ctx)?.toUpperCase();
      if (!a) return null;
      if (a === "X25519" || a === "XDH") return { algorithmId: "x25519", op: "key agreement" };
      if (a === "X448") return { algorithmId: "x448", op: "key agreement" };
      if (a === "DH" || a === "DIFFIEHELLMAN") return { algorithmId: "dh", op: "key agreement" };
      if (a.startsWith("ECDH") || a === "ECMQV") return { algorithmId: "ecdh", op: "key agreement" };
      return null;
    },
  }),
  rule({
    id: "java.Cipher",
    languages: JVM,
    hints: ["Cipher.getInstance"],
    pattern: /\bCipher\.getInstance\s*\(\s*(?:"([^"\n]{1,100})"|([A-Za-z_][\w.]*)\s*[,)])/g,
    resolve: (ctx) => {
      const a = jcaName(ctx);
      const p = a ? javaCipherPick(a) : null;
      return p ? { op: "encryption", ...p } : null;
    },
  }),
  rule({
    id: "java.Signature",
    languages: JVM,
    hints: ["Signature.getInstance"],
    pattern: /\bSignature\.getInstance\s*\(\s*(?:"([^"\n]{1,100})"|([A-Za-z_][\w.]*)\s*[,)])/g,
    resolve: (ctx) => {
      const a = jcaName(ctx);
      return a ? signaturePicks(a) : null;
    },
  }),
  rule({
    id: "java.MessageDigest",
    languages: JVM,
    hints: ["MessageDigest.getInstance", "DigestUtils"],
    pattern: /\b(?:MessageDigest\.getInstance\s*\(\s*"([\w-]+)"|DigestUtils\.(md5|sha1|sha256|sha512)(?:Hex)?\s*\()/g,
    hashContext: true,
    resolve: (ctx) => hashPick(ctx.m[1] ?? ctx.m[2]!),
  }),
  rule({
    id: "java.Mac",
    languages: JVM,
    hints: ["Mac.getInstance"],
    pattern: /\bMac\.getInstance\s*\(\s*"Hmac(\w+)"/gi,
    resolve: (ctx) => hmacPick(ctx.m[1]!),
  }),
  rule({
    id: "java.KeyGenerator.aes",
    languages: JVM,
    hints: ["KeyGenerator"],
    pattern: /\bKeyGenerator\.getInstance\s*\(\s*"(AES|DES|DESede|Blowfish|RC4|ARCFOUR)"/g,
    resolve: (ctx) => {
      const a = ctx.m[1]!.toUpperCase();
      if (a === "AES") {
        const bits = numberArg(ctx, ctx.after(300, /getInstance\s*\(/).match(/\.init\s*\(\s*([\w.]+)/)?.[1]);
        if (bits === 128) return { algorithmId: "aes-128", keyBits: 128, op: "key generation" };
        if (bits === 256) return { algorithmId: "aes-256", keyBits: 256, op: "key generation" };
        if (bits === 192) return { algorithmId: "aes-192", keyBits: 192, op: "key generation" };
        return null;
      }
      return javaCipherPick(ctx.m[1]!);
    },
  }),
  rule({
    id: "java.SecretKeySpec.aes",
    languages: JVM,
    hints: ["SecretKeySpec"],
    pattern: /\bnew\s+SecretKeySpec\s*\([^;]{0,300}?"(DES|DESede|RC4|ARCFOUR|Blowfish)"/g,
    resolve: (ctx) => javaCipherPick(ctx.m[1]!),
    priority: -1,
  }),
  rule({
    id: "java.SSLContext",
    languages: JVM,
    hints: ["SSLContext.getInstance", "setEnabledProtocols", "TLSv1"],
    pattern: /\b(?:SSLContext\.getInstance\s*\(\s*"(?:SSL|SSLv3|TLSv1|TLSv1\.1)"|setEnabledProtocols\s*\([^;]{0,300}?"(?:SSLv3|TLSv1|TLSv1\.1)")/g,
    algorithm: "tls-legacy",
    op: "configuration",
  }),
  rule({
    id: "java.secure.random",
    languages: JVM,
    hints: ["Random("],
    pattern: /\bnew\s+(?:java\.util\.)?Random\s*\(/g,
    resolve: (ctx) => (secretContext(ctx) ? { algorithmId: "insecure-random", op: "used for a secret value" } : null),
  }),
  // BouncyCastle lightweight API
  rule({
    id: "java.bc.rsa",
    languages: JVM,
    hints: ["RSAKeyGenerationParameters", "RSAKeyPairGenerator"],
    pattern: /\bnew\s+RSAKeyGenerationParameters\s*\(/g,
    resolve: (ctx) => {
      const parts = ctx.args().split(",");
      return rsaPick(numberArg(ctx, parts[2]?.trim()), { op: "key generation", keygen: true });
    },
  }),
  rule({
    id: "java.bc.engines",
    languages: JVM,
    hints: ["Engine", "Agreement", "Signer", "Generator"],
    pattern: /\bnew\s+(RSAEngine|OAEPEncoding|ECDHBasicAgreement|ECDHCBasicAgreement|X25519Agreement|X448Agreement|DHBasicAgreement|ECDSASigner|DSASigner|Ed25519Signer|Ed448Signer|RSADigestSigner|PSSSigner|ECKeyPairGenerator|DESEngine|DESedeEngine|RC4Engine|BlowfishEngine|MD5Digest|SHA1Digest)\s*\(/g,
    hashContext: true,
    resolve: (ctx) => {
      const map: Record<string, Pick> = {
        RSAEngine: { algorithmId: "rsa", primitive: "public-key-encryption", op: "encryption" },
        OAEPEncoding: { algorithmId: "rsa", primitive: "public-key-encryption", op: "encryption (OAEP)" },
        ECDHBasicAgreement: { algorithmId: "ecdh", op: "key agreement" },
        ECDHCBasicAgreement: { algorithmId: "ecdh", op: "key agreement" },
        X25519Agreement: { algorithmId: "x25519", op: "key agreement" },
        X448Agreement: { algorithmId: "x448", op: "key agreement" },
        DHBasicAgreement: { algorithmId: "dh", op: "key agreement" },
        ECDSASigner: { algorithmId: "ecdsa", op: "signature" },
        DSASigner: { algorithmId: "dsa", op: "signature" },
        Ed25519Signer: { algorithmId: "ed25519", op: "signature" },
        Ed448Signer: { algorithmId: "ed448", op: "signature" },
        RSADigestSigner: { algorithmId: "rsa", primitive: "signature", op: "signature" },
        PSSSigner: { algorithmId: "rsa", primitive: "signature", op: "signature (PSS)" },
        ECKeyPairGenerator: { algorithmId: "ecdsa", op: "key generation", keygen: true },
        DESEngine: { algorithmId: "des", op: "encryption" },
        DESedeEngine: { algorithmId: "3des", op: "encryption" },
        RC4Engine: { algorithmId: "rc4", op: "encryption" },
        BlowfishEngine: { algorithmId: "blowfish", op: "encryption" },
        MD5Digest: { algorithmId: "md5" },
        SHA1Digest: { algorithmId: "sha1" },
      };
      return map[ctx.m[1]!] ?? null;
    },
  }),
  // BouncyCastle / JDK post-quantum (positive)
  rule({
    id: "java.pq",
    languages: JVM,
    hints: ["Kyber", "MLKEM", "ML-KEM", "Dilithium", "MLDSA", "ML-DSA", "SPHINCS", "SLHDSA", "Falcon"],
    pattern: /\b(?:(?:Kyber|MLKEM|MLDSA|Dilithium|SPHINCSPlus|SLHDSA|Falcon)ParameterSpec\.(\w+)|(?:Kyber|MLKEM|MLDSA|Dilithium|SLHDSA|SPHINCSPlus|Falcon)(?:KeyPairGenerator|Signer|KEMGenerator|KEMExtractor)\s*\(|NamedParameterSpec\.(ML_KEM_\d+|ML_DSA_\d+))/g,
    resolve: (ctx) => {
      const name = ctx.m[1] ?? ctx.m[2] ?? ctx.m[0];
      return pqNamePick(name.replace(/_/g, "-")) ?? pqNamePick(ctx.m[0].replace(/_/g, "-"));
    },
  }),
  rule({
    // `static final String RSA1_5 = "RSA/ECB/PKCS1Padding";` handed to a helper that calls getInstance elsewhere (jjwt, Nimbus).
    id: "java.jca.constant",
    languages: JVM,
    hints: ["final"],
    pattern: /\bfinal\s+String\s+([A-Za-z_]\w*)\s*=\s*"([^"\n]{3,60})"/g,
    confidence: "medium",
    resolve: (ctx) => {
      const name = ctx.m[2]!;
      if (!JCA_CONSTANT.test(name)) return null;
      // Already reported at the getInstance(CONSTANT) call in this file.
      if (ctx.fileHas(new RegExp(`getInstance\\s*\\(\\s*(?:\\w+\\.)?${ctx.m[1]}\\s*[,)]`))) return null;
      if (/^RSA\//i.test(name)) {
        const p = javaCipherPick(name);
        return p ? { op: "encryption", ...p } : null;
      }
      return signaturePicks(name);
    },
  }),
  rule({
    // Nimbus JOSE+JWT key objects and Spring Security's RSA helpers.
    id: "java.nimbus.keys",
    languages: JVM,
    hints: ["RSAKey", "ECKey", "KeyGenerator", "withPublicKey", "RsaKeyConverters"],
    pattern: /\b(?:new\s+(RSAKey|ECKey)\.Builder\s*\(|new\s+(RSAKeyGenerator|ECKeyGenerator)\s*\(|NimbusJwt(?:Decoder|Encoder)\.(withPublicKey)\s*\(|(RsaKeyConverters)\.(?:pkcs8|x509)\s*\()/g,
    fileRequires: /\b(?:com\.nimbusds|org\.springframework\.security)\b/,
    resolve: (ctx): Pick | null => {
      const m = ctx.m;
      const enc = /KeyUse\.ENCRYPTION/.test(ctx.after(300, /;/));
      if (m[1] === "RSAKey") return { algorithmId: "rsa", op: "JWK", ...(enc ? { primitive: "public-key-encryption" as const } : { keygen: true }) };
      if (m[1] === "ECKey") return enc ? { algorithmId: "ecdh", op: "JWK" } : { algorithmId: "ecdsa", op: "JWK", keygen: true };
      if (m[2] === "RSAKeyGenerator") return rsaPick(numberArg(ctx, ctx.args().split(",")[0]?.trim()), { op: "key generation (Nimbus)", keygen: true });
      if (m[2] === "ECKeyGenerator") return { algorithmId: "ecdsa", op: "key generation (Nimbus)", keygen: true };
      if (m[3]) return { algorithmId: "rsa", primitive: "signature", op: "JWT signature verification key" };
      return { algorithmId: "rsa", op: "key loading", keygen: true };
    },
  }),
];
