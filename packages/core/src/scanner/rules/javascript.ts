import type { Language } from "../../types";
import { cipherPick, groupListPicks, hashPick, hmacPick, int, numberArg, rsaPick, rule, type MatchCtx, type Pick, type Rule } from "./types";

const JS: Language[] = ["javascript", "typescript"];
/** The file imports Node's crypto module (not just the WebCrypto global). */
const NODE_CRYPTO = /(?:require\(\s*['"](?:node:)?crypto['"]\s*\)|from\s+['"](?:node:)?crypto['"])/;

/** A Node crypto call: `crypto.fn(` / `nodeCrypto.fn(`, or a bare `fn(` in a file that imports node:crypto. */
function nodeCryptoCall(ctx: MatchCtx): boolean {
  const before = ctx.text.slice(Math.max(0, ctx.m.index - 40), ctx.m.index);
  if (/\.\s*$/.test(before)) return ctx.fileHas(NODE_CRYPTO) || /\bcrypto\s*\.\s*$/.test(before);
  return ctx.fileHas(NODE_CRYPTO);
}

/** `import { sign, verify } from "node:crypto"` / `const { verify } = require("crypto")`. */
const NODE_ONESHOT_IMPORT = /(?:import\s*\{[^}]{0,400}\b(?:sign|verify)\b[^}]{0,400}\}\s*from\s*['"](?:node:)?crypto['"]|\{[^}]{0,400}\b(?:sign|verify)\b[^}]{0,400}\}\s*=\s*require\(\s*['"](?:node:)?crypto['"]\s*\))/;
const FILE_EC = /generateKeyPair(?:Sync)?\(\s*['"`]ec['"`]|namedCurve|prime256v1|secp(?:256|384|521)[rk]1|\bP-(?:256|384|521)\b|\bES(?:256|384|512)\b|dsaEncoding|ieee-p1363/;
const FILE_RSA = /generateKeyPair(?:Sync)?\(\s*['"`]rsa|modulusLength|RSA_PKCS1|RSA_PSS|\bRS(?:256|384|512)\b|\bPS(?:256|384|512)\b|BEGIN RSA/;
const FILE_ED = /ed25519|Ed25519|ed448|Ed448|EdDSA/;

/** Node's one-shot `crypto.sign(alg, data, key)` / `crypto.verify(alg, data, key, sig)`: the key type decides the algorithm. */
function oneShotPick(ctx: MatchCtx): Pick | null {
  const fn = ctx.m[1]!;
  const args = splitArgs(ctx.args());
  if (args.length < 3) return null;
  const first = args[0]!.trim();
  const op = fn === "verify" ? "signature verification" : "signature";
  // null / undefined algorithm: Ed25519 or Ed448 keys.
  if (/^(?:null|undefined)$/.test(first)) return { algorithmId: /ed448/i.test(ctx.text) && !/ed25519/i.test(ctx.text) ? "ed448" : "ed25519", op };
  const hashName = first.match(/^['"`]([\w-]+)['"`]$/)?.[1];
  if (!hashName && !/^[A-Za-z_$][\w$.]*$/.test(first)) return null;
  if (hashName && !hashPick(hashName.replace(/^rsa-/i, ""))) return null;
  const keyArg = args.slice(2).join(",");
  let pick: Pick;
  if (/RSA_PKCS1|RSA_PSS|saltLength/.test(keyArg)) pick = { algorithmId: "rsa", primitive: "signature", op };
  else if (/dsaEncoding/.test(keyArg)) pick = { algorithmId: "ecdsa", op };
  else if (ctx.fileHas(FILE_EC) && !ctx.fileHas(FILE_RSA)) pick = { algorithmId: "ecdsa", op, confidence: "medium" };
  else if (ctx.fileHas(FILE_RSA) && !ctx.fileHas(FILE_EC)) pick = { algorithmId: "rsa", primitive: "signature", op, confidence: "medium" };
  else if (ctx.fileHas(FILE_ED) && !ctx.fileHas(FILE_EC) && !ctx.fileHas(FILE_RSA)) pick = { algorithmId: "ed25519", op, confidence: "medium" };
  else pick = { algorithmId: "rsa", primitive: "signature", op, confidence: "low", detail: "key type not visible: RSA, ECDSA or EdDSA" };
  return pick;
}

function strArg(ctx: MatchCtx, s: string | undefined): string | undefined {
  if (!s) return undefined;
  const q = s.match(/^\s*['"`]([^'"`]+)['"`]\s*$/);
  if (q) return q[1];
  const id = s.trim();
  if (/^[A-Za-z_$][\w$]*$/.test(id)) return ctx.resolve(id);
  return undefined;
}

function firstArg(ctx: MatchCtx): string | undefined {
  return splitArgs(ctx.args())[0];
}

export function splitArgs(s: string): string[] {
  const out: string[] = [];
  let depth = 0, cur = "", q = "";
  for (const ch of s) {
    if (q) { cur += ch; if (ch === q) q = ""; continue; }
    if (ch === "'" || ch === '"' || ch === "`") { q = ch; cur += ch; continue; }
    if ("([{".includes(ch)) depth++;
    if (")]}".includes(ch)) depth--;
    if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function keyTypePick(type: string, ctx: MatchCtx): Pick | null {
  const t = type.toLowerCase();
  const args = ctx.args();
  if (t === "rsa" || t === "rsa-pss") {
    const ml = args.match(/modulusLength\s*:\s*([\w$.]+)/);
    return rsaPick(numberArg(ctx, ml?.[1]), { op: "key generation", keygen: true, primitive: t === "rsa-pss" ? "signature" : undefined });
  }
  if (t === "ec") {
    const curve = args.match(/namedCurve\s*:\s*['"`]([^'"`]+)['"`]/)?.[1];
    return { algorithmId: "ecdsa", op: "key generation", keygen: true, detail: curve ? `curve ${curve}` : undefined };
  }
  if (t === "dsa") return { algorithmId: "dsa", op: "key generation", keygen: true };
  if (t === "dh") return { algorithmId: "dh", op: "key generation" };
  if (t === "ed25519") return { algorithmId: "ed25519", op: "key generation" };
  if (t === "ed448") return { algorithmId: "ed448", op: "key generation" };
  if (t === "x25519") return { algorithmId: "x25519", op: "key generation" };
  if (t === "x448") return { algorithmId: "x448", op: "key generation" };
  const pq = t.match(/^ml-kem-(512|768|1024)$/);
  if (pq) return { algorithmId: `ml-kem-${pq[1]}`, op: "key generation" };
  const pqs = t.match(/^ml-dsa-(44|65|87)$/);
  if (pqs) return { algorithmId: `ml-dsa-${pqs[1]}`, op: "key generation" };
  if (/^slh-dsa/.test(t)) return { algorithmId: "slh-dsa", op: "key generation" };
  return null;
}

const SUBTLE: Record<string, Pick> = {
  "RSA-OAEP": { algorithmId: "rsa", primitive: "public-key-encryption", op: "encryption (RSA-OAEP)" },
  "RSASSA-PKCS1-v1_5": { algorithmId: "rsa", primitive: "signature", op: "signature (RSASSA-PKCS1-v1_5)" },
  "RSA-PSS": { algorithmId: "rsa", primitive: "signature", op: "signature (RSA-PSS)" },
  ECDSA: { algorithmId: "ecdsa", op: "signature" },
  ECDH: { algorithmId: "ecdh", op: "key agreement" },
  X25519: { algorithmId: "x25519", op: "key agreement" },
  X448: { algorithmId: "x448", op: "key agreement" },
  Ed25519: { algorithmId: "ed25519", op: "signature" },
  Ed448: { algorithmId: "ed448", op: "signature" },
};

export const javascriptRules: Rule[] = [
  rule({
    id: "js.crypto.generateKeyPair",
    languages: JS,
    hints: ["generateKeyPair"],
    pattern: /\bgenerateKeyPair(?:Sync)?\s*\(\s*(['"`])([\w-]+)\1/g,
    fileExcludes: /from\s+['"]jose['"]|require\(\s*['"]jose['"]\s*\)/,
    resolve: (ctx) => keyTypePick(ctx.m[2]!, ctx),
  }),
  rule({
    id: "js.crypto.generateKeyPair.var",
    languages: JS,
    hints: ["generateKeyPair"],
    pattern: /\bgenerateKeyPair(?:Sync)?\s*\(\s*([A-Za-z_$][\w$]*)\s*,/g,
    fileRequires: NODE_CRYPTO,
    resolve: (ctx) => {
      const v = ctx.resolve(ctx.m[1]!);
      return v ? keyTypePick(v, ctx) : null;
    },
  }),
  rule({
    id: "js.crypto.createECDH",
    languages: JS,
    hints: ["createECDH"],
    pattern: /\bcreateECDH\s*\(\s*(?:['"`]([\w-]+)['"`])?/g,
    resolve: (ctx) => (nodeCryptoCall(ctx) || ctx.m[1] ? { algorithmId: "ecdh", op: "key agreement", detail: ctx.m[1] ? `curve ${ctx.m[1]}` : undefined } : null),
  }),
  rule({
    id: "js.crypto.diffieHellman",
    languages: JS,
    hints: ["DiffieHellman"],
    pattern: /\b(?:createDiffieHellman(?:Group)?|getDiffieHellman)\s*\(\s*([^,)]{0,200})/g,
    resolve: (ctx) => (nodeCryptoCall(ctx) ? { algorithmId: "dh", op: "key agreement", keyBits: int(ctx.m[1]) } : null),
  }),
  rule({
    id: "js.crypto.diffieHellman.x25519",
    languages: JS,
    hints: ["diffieHellman"],
    pattern: /\bcrypto\.diffieHellman\s*\(/g,
    algorithm: "ecdh",
    op: "key agreement",
    confidence: "medium",
  }),
  rule({
    id: "js.crypto.publicEncrypt",
    languages: JS,
    hints: ["publicEncrypt", "privateDecrypt"],
    pattern: /\b(?:publicEncrypt|privateDecrypt)\s*\(/g,
    resolve: (ctx) => (nodeCryptoCall(ctx) ? { algorithmId: "rsa", primitive: "public-key-encryption", op: "encryption" } : null),
  }),
  rule({
    id: "js.crypto.privateEncrypt",
    languages: JS,
    hints: ["privateEncrypt", "publicDecrypt"],
    pattern: /\b(?:privateEncrypt|publicDecrypt)\s*\(/g,
    resolve: (ctx) => (nodeCryptoCall(ctx) ? { algorithmId: "rsa", primitive: "signature", op: "raw signature (privateEncrypt)" } : null),
  }),
  rule({
    id: "js.crypto.createSign",
    languages: JS,
    hints: ["createSign", "createVerify"],
    pattern: /\bcreate(?:Sign|Verify)\s*\(\s*(['"`])([\w-]+)\1/g,
    resolve: (ctx) => {
      const a = ctx.m[2]!.toLowerCase();
      const out: Pick[] = [];
      const isEc = /ecdsa/.test(a) || (!/rsa/.test(a) && ctx.fileHas(/generateKeyPair(?:Sync)?\(\s*['"]ec['"]|namedCurve/) && !ctx.fileHas(/generateKeyPair(?:Sync)?\(\s*['"]rsa/));
      out.push(isEc ? { algorithmId: "ecdsa", op: "signature" } : { algorithmId: "rsa", primitive: "signature", op: "signature", confidence: /rsa/.test(a) ? "high" : "medium" });
      const h = hashPick(a.replace(/^(rsa-|ecdsa-with-)/, ""));
      if (h && (h.algorithmId === "md5" || h.algorithmId === "sha1")) out.push({ ...h, op: "hash in signature" });
      return out;
    },
  }),
  rule({
    id: "js.crypto.sign.oneshot",
    languages: JS,
    hints: ["sign", "verify"],
    pattern: /\b(sign|verify)\s*\(/g,
    resolve: (ctx) => {
      const before = ctx.text.slice(Math.max(0, ctx.m.index - 40), ctx.m.index);
      const qualified = /\.\s*$/.test(before);
      // `crypto.sign(` (or `nodeCrypto.verify(`) in a file using node:crypto, or a bare `sign(` imported from node:crypto.
      if (qualified ? !(/crypto\s*\.\s*$/i.test(before) && ctx.fileHas(NODE_CRYPTO)) : !ctx.fileHas(NODE_ONESHOT_IMPORT)) return null;
      return oneShotPick(ctx);
    },
  }),
  rule({
    id: "js.crypto.createCipheriv",
    languages: JS,
    hints: ["createCipher", "createDecipher"],
    pattern: /\bcreate(?:Cipher|Decipher)(?:iv)?\s*\(\s*([^,)]{1,200})/g,
    resolve: (ctx) => {
      const name = strArg(ctx, ctx.m[1]);
      if (!name) return null;
      const p = cipherPick(name);
      return p ? { ...p, op: "encryption" } : null;
    },
  }),
  rule({
    id: "js.crypto.createHash",
    languages: JS,
    hints: ["createHash"],
    pattern: /\bcreateHash\s*\(\s*([^,)]{1,200})/g,
    hashContext: true,
    resolve: (ctx) => {
      const name = strArg(ctx, ctx.m[1]);
      return name ? hashPick(name) : null;
    },
  }),
  rule({
    id: "js.crypto.hash",
    languages: JS,
    hints: ["crypto.hash"],
    pattern: /\bcrypto\.hash\s*\(\s*(['"`])([\w-]+)\1/g,
    hashContext: true,
    resolve: (ctx) => hashPick(ctx.m[2]!),
  }),
  rule({
    id: "js.crypto.createHmac",
    languages: JS,
    hints: ["createHmac"],
    pattern: /\bcreateHmac\s*\(\s*([^,)]{1,200})/g,
    resolve: (ctx) => {
      const name = strArg(ctx, ctx.m[1]);
      return name ? hmacPick(name) : null;
    },
  }),
  rule({
    id: "js.crypto.kdf",
    languages: JS,
    hints: ["pbkdf2", "scrypt", "hkdf"],
    pattern: /\b(pbkdf2|scrypt|hkdf)(?:Sync)?\s*\(/g,
    resolve: (ctx) => (nodeCryptoCall(ctx) ? { algorithmId: ctx.m[1]!, op: "key derivation" } : null),
  }),
  rule({
    id: "js.webcrypto.algorithm",
    languages: JS,
    hints: ["subtle"],
    pattern: /\bname\s*:\s*(['"`])(RSA-OAEP|RSASSA-PKCS1-v1_5|RSA-PSS|ECDSA|ECDH|X25519|X448|Ed25519|Ed448)\1/g,
    fileRequires: /\bsubtle\b/,
    resolve: (ctx) => {
      const base = SUBTLE[ctx.m[2]!];
      if (!base) return null;
      const near = ctx.after(300, /\bname\s*:/);
      // Require WebCrypto context: an algorithm parameter (namedCurve, modulusLength, hash, public) next to the
      // name, or a subtle.* call just before it. A plain data object like { name: "ECDSA", family: ... } is not a use.
      const objTail = near.slice(0, Math.max(0, near.indexOf("}")) || 200);
      const before = ctx.text.slice(Math.max(0, ctx.m.index - 120), ctx.m.index);
      // X25519/Ed25519/X448/Ed448 take no parameters: a WebCrypto algorithm object is exactly `{ name: 'X25519' }`.
      const bareCurve = /^(X25519|X448|Ed25519|Ed448)$/.test(ctx.m[2]!)
        && /\{\s*$/.test(before) && /^\s*,?\s*\}/.test(ctx.text.slice(ctx.m.index + ctx.m[0].length, ctx.m.index + ctx.m[0].length + 20));
      if (!bareCurve && !/\b(namedCurve|modulusLength|publicExponent|hash|public|saltLength|label)\s*:/.test(objTail) && !/\b(?:subtle\s*\.\s*)?(?:generateKey|importKey|deriveKey|deriveBits|sign|verify|encrypt|decrypt|wrapKey|unwrapKey)\s*\(\s*(?:['"`]\w+['"`]\s*,\s*[^,]*,\s*)?\{?\s*$/.test(before)) return null;
      if (base.algorithmId === "rsa") {
        const ml = near.match(/modulusLength\s*:\s*([\w$.]+)/);
        const bits = numberArg(ctx, ml?.[1]);
        return { ...rsaPick(bits), primitive: base.primitive, op: base.op };
      }
      const curve = near.match(/namedCurve\s*:\s*['"`]([^'"`]+)['"`]/)?.[1];
      return { ...base, detail: curve ? `curve ${curve}` : undefined };
    },
  }),
  rule({
    id: "js.webcrypto.aes",
    languages: JS,
    hints: ["subtle"],
    pattern: /\bname\s*:\s*(['"`])(AES-(?:GCM|CBC|CTR|KW))\1/g,
    fileRequires: /\bsubtle\b/,
    resolve: (ctx) => {
      const len = int(ctx.after(200, /\bname\s*:/).match(/\blength\s*:\s*(\d+)/)?.[1]);
      if (len === 128) return { algorithmId: "aes-128", keyBits: 128, detail: ctx.m[2] };
      if (len === 256) return { algorithmId: "aes-256", keyBits: 256, detail: ctx.m[2] };
      if (len === 192) return { algorithmId: "aes-192", keyBits: 192, detail: ctx.m[2] };
      return null;
    },
  }),
  // node-forge
  rule({
    id: "js.forge.rsa.generateKeyPair",
    languages: JS,
    hints: ["rsa.generateKeyPair"],
    pattern: /\brsa\.generateKeyPair\s*\(/g,
    fileRequires: /node-forge|\bforge\b/,
    resolve: (ctx) => {
      const a = ctx.args();
      const bits = numberArg(ctx, a.match(/bits\s*:\s*([\w$.]+)/)?.[1] ?? splitArgs(a)[0]);
      return rsaPick(bits, { op: "key generation", keygen: true });
    },
  }),
  rule({
    id: "js.forge.pki.rsa",
    languages: JS,
    hints: ["publicKeyFromPem", "privateKeyFromPem", "setRsaPublicKey"],
    pattern: /\bpki\.(?:publicKeyFromPem|privateKeyFromPem|setRsaPublicKey)\s*\(/g,
    fileRequires: /node-forge|\bforge\b/,
    algorithm: "rsa",
    op: "key loading",
    keygen: true,
    confidence: "medium",
  }),
  rule({
    id: "js.forge.createCertificate",
    languages: JS,
    hints: ["createCertificate"],
    pattern: /\bpki\.createCertificate\s*\(/g,
    fileRequires: /node-forge|\bforge\b/,
    algorithm: "x509-rsa-cert",
    op: "certificate creation",
  }),
  rule({
    id: "js.forge.md",
    languages: JS,
    hints: ["md."],
    pattern: /\bmd\.(md5|sha1|sha256|sha384|sha512)\.create\s*\(/g,
    fileRequires: /node-forge|\bforge\b/,
    hashContext: true,
    resolve: (ctx) => hashPick(ctx.m[1]!),
  }),
  rule({
    id: "js.forge.cipher",
    languages: JS,
    hints: ["createCipher", "createDecipher"],
    pattern: /\bcipher\.create(?:De)?[cC]ipher\s*\(\s*(['"`])([\w-]+)\1/g,
    fileRequires: /node-forge|\bforge\b/,
    resolve: (ctx) => {
      const n = ctx.m[2]!.toUpperCase();
      if (n.startsWith("AES-")) {
        if (n === "AES-ECB") return { algorithmId: "aes-ecb" };
        return null; // key size comes from the key, not the name
      }
      if (n.startsWith("3DES")) return { algorithmId: "3des" };
      if (n.startsWith("DES")) return { algorithmId: "des" };
      if (n.startsWith("RC2")) return null;
      return null;
    },
  }),
  // elliptic
  rule({
    id: "js.elliptic.ec",
    languages: JS,
    hints: ["elliptic", "EC(", "ec("],
    pattern: /\bnew\s+(?:elliptic\.)?(ec|EC|eddsa|EdDSA)\s*\(\s*(['"`])([\w-]+)\2/g,
    fileRequires: /['"]elliptic['"]/,
    resolve: (ctx) => {
      const kind = ctx.m[1]!.toLowerCase();
      const curve = ctx.m[3]!;
      if (kind === "eddsa" || curve === "ed25519") return { algorithmId: "ed25519", op: "signature" };
      if (curve === "curve25519") return { algorithmId: "x25519", op: "key agreement" };
      return { algorithmId: "ecdsa", op: "elliptic-curve keys", keygen: true, detail: `curve ${curve}` };
    },
  }),
  // tweetnacl / libsodium wrappers
  rule({
    id: "js.nacl.box",
    languages: JS,
    hints: ["box", "scalarMult", "crypto_box", "crypto_kx"],
    pattern: /\b(?:nacl\.box(?:\.keyPair|\.before)?|nacl\.scalarMult|sodium\.crypto_(?:box|kx)_\w+)\s*\(/g,
    fileRequires: /tweetnacl|libsodium|\bnacl\b|\bsodium\b/,
    algorithm: "x25519",
    op: "key agreement",
  }),
  rule({
    id: "js.nacl.sign",
    languages: JS,
    hints: ["sign"],
    pattern: /\b(?:nacl\.sign(?:\.keyPair|\.detached)?(?:\.fromSeed|\.fromSecretKey)?|sodium\.crypto_sign_\w+)\s*\(/g,
    fileRequires: /tweetnacl|libsodium|\bnacl\b|\bsodium\b/,
    algorithm: "ed25519",
    op: "signature",
  }),
  // @noble/curves and friends
  rule({
    id: "js.noble.curves",
    languages: JS,
    hints: ["@noble/"],
    pattern: /\b(ed25519|ed448|x25519|x448|secp256k1|p256|p384|p521|secp256r1|secp384r1)\.(sign|verify|getSharedSecret|getPublicKey|keygen|utils\.randomPrivateKey|utils\.randomSecretKey)\s*\(/g,
    fileRequires: /['"]@noble\/(?:curves|ed25519|secp256k1)/,
    resolve: (ctx) => {
      const c = ctx.m[1]!;
      const fn = ctx.m[2]!;
      if (c === "ed25519") return { algorithmId: "ed25519", op: fn === "sign" || fn === "verify" ? "signature" : "key generation" };
      if (c === "ed448") return { algorithmId: "ed448", op: "signature" };
      if (c === "x25519") return { algorithmId: "x25519", op: "key agreement" };
      if (c === "x448") return { algorithmId: "x448", op: "key agreement" };
      if (fn === "getSharedSecret") return { algorithmId: "ecdh", op: "key agreement", detail: `curve ${c}` };
      return { algorithmId: "ecdsa", op: fn === "sign" || fn === "verify" ? "signature" : "key generation", detail: `curve ${c}`, keygen: !(fn === "sign" || fn === "verify") };
    },
  }),
  // @noble/post-quantum (positive)
  rule({
    id: "js.noble.post-quantum",
    languages: JS,
    hints: ["ml_kem", "ml_dsa", "slh_dsa", "ML_KEM", "XWing", "x25519kyber", "_mlkem"],
    pattern: /\b(ml_kem(512|768|1024)|ml_dsa(44|65|87)|slh_dsa_\w+|XWing|ml_kem768_x25519|x25519kyber768|KitchenSink_\w+)\.(keygen|encapsulate|decapsulate|sign|verify|getPublicKey)\s*\(/g,
    fileRequires: /@noble\/post-quantum|post-quantum/,
    resolve: (ctx) => {
      const n = ctx.m[1]!;
      if (ctx.m[2]) return { algorithmId: `ml-kem-${ctx.m[2]}`, op: "key encapsulation" };
      if (ctx.m[3]) return { algorithmId: `ml-dsa-${ctx.m[3]}`, op: "signature" };
      if (n.startsWith("slh_dsa")) return { algorithmId: "slh-dsa", op: "signature" };
      if (n === "XWing") return { algorithmId: "xwing", op: "key encapsulation" };
      return { algorithmId: "x25519mlkem768", op: "hybrid key encapsulation" };
    },
  }),
  // crypto-js
  rule({
    id: "js.cryptojs",
    languages: JS,
    hints: ["CryptoJS"],
    pattern: /\bCryptoJS\.(MD5|SHA1|SHA224|SHA256|SHA384|SHA512|SHA3|DES|TripleDES|RC4|RC4Drop|Rabbit|HmacMD5|HmacSHA1|HmacSHA256|HmacSHA512|PBKDF2|AES)\b(?:\.(encrypt|decrypt))?/g,
    hashContext: true,
    resolve: (ctx) => {
      const a = ctx.m[1]!;
      if (a === "AES") {
        if (!ctx.m[2]) return null;
        if (/mode\s*:\s*CryptoJS\.mode\.ECB/.test(ctx.args())) return { algorithmId: "aes-ecb", op: "encryption" };
        return null; // key size depends on the key; passphrase mode uses AES-256
      }
      if (a === "DES") return { algorithmId: "des", op: "encryption" };
      if (a === "TripleDES") return { algorithmId: "3des", op: "encryption" };
      if (a.startsWith("RC4")) return { algorithmId: "rc4", op: "encryption" };
      if (a === "Rabbit") return null;
      if (a === "PBKDF2") return { algorithmId: "pbkdf2", op: "key derivation" };
      if (a.startsWith("Hmac")) return hmacPick(a.slice(4));
      return hashPick(a);
    },
  }),
  rule({
    id: "js.cryptojs.ecb",
    languages: JS,
    hints: ["mode.ECB"],
    pattern: /\bCryptoJS\.mode\.ECB\b/g,
    algorithm: "aes-ecb",
    op: "encryption",
    priority: -1,
  }),
  // bcrypt
  rule({
    id: "js.bcrypt",
    languages: JS,
    hints: ["bcrypt"],
    pattern: /\bbcrypt\.(hash|hashSync|genSalt|genSaltSync)\s*\(/g,
    algorithm: "bcrypt",
    op: "password hashing",
  }),
  rule({
    id: "js.argon2",
    languages: JS,
    hints: ["argon2"],
    pattern: /\bargon2\.hash\s*\(/g,
    algorithm: "argon2",
    op: "password hashing",
  }),
  // node-rsa
  rule({
    id: "js.node-rsa",
    languages: JS,
    hints: ["NodeRSA"],
    pattern: /\bnew\s+NodeRSA\s*\(/g,
    resolve: (ctx) => {
      const bits = numberArg(ctx, ctx.args().match(/\bb\s*:\s*([\w$.]+)/)?.[1]);
      return rsaPick(bits, { op: "key generation", keygen: true });
    },
  }),
  // TLS options
  rule({
    id: "js.tls.minVersion",
    languages: JS,
    hints: ["minVersion", "secureProtocol"],
    pattern: /\b(?:minVersion\s*:\s*(['"`])(TLSv1|TLSv1\.1|SSLv3)\1|secureProtocol\s*:\s*(['"`])(TLSv1_method|TLSv1_1_method|SSLv3_method|TLSv1_client_method|TLSv1_server_method)\3)/g,
    algorithm: "tls-legacy",
    op: "configuration",
  }),
  rule({
    id: "js.tls.ecdhCurve",
    languages: JS,
    hints: ["ecdhCurve"],
    pattern: /\becdhCurve\s*:\s*(['"`])([^'"`\n]{1,300})\1/g,
    resolve: (ctx) => groupListPicks(ctx.m[2]!),
  }),
  // Insecure randomness used for secrets
  rule({
    id: "js.math.random.secret",
    languages: JS,
    hints: ["Math.random"],
    pattern: /\bMath\.random\s*\(\s*\)/g,
    resolve: (ctx) => (secretContext(ctx) ? { algorithmId: "insecure-random", op: "used for a secret value" } : null),
  }),
];


export const SECRET_WORDS = /(token|secret|passw(or)?d|passwd|nonce|\bsalt|\botp\b|session_?id|sessionid|csrf|api_?key|private_?key|encryption_?key|signing_?key|secret_?key|\biv\b|\bauth(?!or)|credential|reset_?code|verification_?code|\bpin\b|\bkey\s*=)/i;

/** True when Math.random / random.* is used near a name that suggests a security value. */
export function secretContext(ctx: MatchCtx): boolean {
  const idx = ctx.m.index;
  const lineStart = ctx.text.lastIndexOf("\n", idx) + 1;
  // the current line plus the two before it (covers `function makeToken() {\n return Math.random()...`)
  let start = lineStart;
  for (let k = 0; k < 2 && start > 0; k++) start = ctx.text.lastIndexOf("\n", start - 2) + 1;
  const end = ctx.text.indexOf("\n", idx);
  const window = ctx.text.slice(start, end < 0 ? undefined : end);
  return SECRET_WORDS.test(window);
}
