/** PHP, Ruby and Swift rules. */
import type { Language } from "../../types";
import { secretContext, splitArgs } from "./javascript";
import { cipherPick, hashPick, hmacPick, int, numberArg, rsaPick, rule, type Pick, type Rule } from "./types";

const PHP: Language[] = ["php"];
const RB: Language[] = ["ruby"];
const SWIFT: Language[] = ["swift"];

export const phpRules: Rule[] = [
  rule({
    id: "php.openssl_pkey_new",
    languages: PHP,
    hints: ["openssl_pkey_new"],
    pattern: /\bopenssl_pkey_new\s*\(/g,
    resolve: (ctx): Pick => {
      const a = ctx.args();
      const type = a.match(/private_key_type['"]?\s*=>\s*OPENSSL_KEYTYPE_(RSA|EC|DSA|DH)/)?.[1] ?? "RSA";
      if (type === "EC") return { algorithmId: "ecdsa", op: "key generation", keygen: true, detail: a.match(/curve_name['"]?\s*=>\s*['"]([\w-]+)['"]/)?.[1] };
      if (type === "DSA") return { algorithmId: "dsa", op: "key generation" };
      if (type === "DH") return { algorithmId: "dh", op: "key generation" };
      return rsaPick(numberArg(ctx, a.match(/private_key_bits['"]?\s*=>\s*([\w$.]+)/)?.[1]?.replace(/^\$/, "")), { op: "key generation", keygen: true });
    },
  }),
  rule({
    id: "php.openssl_encrypt.rsa",
    languages: PHP,
    hints: ["openssl_public_encrypt", "openssl_private_decrypt", "openssl_seal"],
    pattern: /\bopenssl_(?:public_encrypt|private_decrypt|seal|open)\s*\(/g,
    algorithm: "rsa",
    primitive: "public-key-encryption",
    op: "encryption",
  }),
  rule({
    id: "php.openssl_sign",
    languages: PHP,
    hints: ["openssl_sign", "openssl_verify"],
    pattern: /\bopenssl_(?:sign|verify)\s*\(/g,
    resolve: (ctx) => {
      const out: Pick[] = [{ algorithmId: "rsa", primitive: "signature", op: "signature", confidence: "medium" }];
      const alg = ctx.args().match(/OPENSSL_ALGO_(MD5|SHA1)\b/)?.[1];
      if (alg) out.push({ ...hashPick(alg)!, op: "hash in signature" });
      return out;
    },
  }),
  rule({
    id: "php.openssl_encrypt",
    languages: PHP,
    hints: ["openssl_encrypt", "openssl_decrypt"],
    pattern: /\bopenssl_(?:en|de)crypt\s*\(/g,
    resolve: (ctx) => {
      const a = splitArgs(ctx.args());
      const m = a[1]?.match(/^['"]([\w-]+)['"]$/);
      const name = m?.[1] ?? (a[1]?.startsWith("$") ? ctx.resolve(a[1].slice(1)) : undefined);
      return name ? cipherPick(name) : null;
    },
  }),
  rule({
    id: "php.hash",
    languages: PHP,
    hints: ["md5", "sha1", "hash("],
    pattern: /(?<![\w>$:])(?:(md5|sha1)(?:_file)?\s*\(|hash(?:_file)?\s*\(\s*['"](md5|sha1|sha256|sha512)['"])/g,
    hashContext: true,
    resolve: (ctx) => hashPick(ctx.m[1] ?? ctx.m[2]!),
  }),
  rule({
    id: "php.hash_hmac",
    languages: PHP,
    hints: ["hash_hmac"],
    pattern: /\bhash_hmac\s*\(\s*['"](md5|sha1|sha256|sha512)['"]/g,
    resolve: (ctx) => hmacPick(ctx.m[1]!),
  }),
  rule({
    id: "php.password_hash",
    languages: PHP,
    hints: ["password_hash"],
    pattern: /\bpassword_hash\s*\(/g,
    resolve: (ctx) => ({ algorithmId: /PASSWORD_ARGON2/.test(ctx.args()) ? "argon2" : "bcrypt", op: "password hashing" }),
  }),
  rule({
    id: "php.sodium",
    languages: PHP,
    hints: ["sodium_crypto_"],
    pattern: /\bsodium_crypto_(box_keypair|kx_keypair|scalarmult|sign_keypair|sign_detached|box_seal)\s*\(/g,
    resolve: (ctx): Pick => (ctx.m[1]!.startsWith("sign") ? { algorithmId: "ed25519", op: "signature" } : { algorithmId: "x25519", op: "key agreement" }),
  }),
  rule({
    id: "php.mcrypt",
    languages: PHP,
    hints: ["MCRYPT_"],
    pattern: /\bMCRYPT_(DES|TRIPLEDES|3DES|BLOWFISH|ARCFOUR|RC4|MODE_ECB)\b/g,
    resolve: (ctx) => {
      const n = ctx.m[1]!;
      if (n === "MODE_ECB") return { algorithmId: "aes-ecb", op: "encryption" };
      return cipherPick(n === "TRIPLEDES" ? "3des" : n === "ARCFOUR" ? "rc4" : n);
    },
  }),
  rule({
    id: "php.rand.secret",
    languages: PHP,
    hints: ["rand("],
    pattern: /(?<![\w>$:])(?:mt_rand|rand|uniqid|lcg_value)\s*\(/g,
    resolve: (ctx) => (secretContext(ctx) ? { algorithmId: "insecure-random", op: "used for a secret value" } : null),
  }),
];

export const rubyRules: Rule[] = [
  rule({
    id: "rb.pkey.rsa",
    languages: RB,
    hints: ["PKey::RSA"],
    pattern: /\bOpenSSL::PKey::RSA\.(new|generate)\s*(?:\(\s*([\w.]+)|\s+([\w.]+))?/g,
    resolve: (ctx) => {
      const arg = ctx.m[2] ?? ctx.m[3];
      const bits = /^\d+$/.test(arg ?? "") || /^[A-Z_]+$/.test(arg ?? "") ? numberArg(ctx, arg) : undefined;
      return rsaPick(bits, { op: ctx.m[1] === "generate" || bits ? "key generation" : "key", keygen: true });
    },
  }),
  rule({
    id: "rb.pkey.ec",
    languages: RB,
    hints: ["PKey::EC"],
    pattern: /\bOpenSSL::PKey::EC\.(?:new|generate)\s*\(?\s*['"]?([\w-]*)/g,
    resolve: (ctx) => ({ algorithmId: "ecdsa", op: "key generation", keygen: true, detail: ctx.m[1] ? `curve ${ctx.m[1]}` : undefined }),
  }),
  rule({
    id: "rb.pkey.other",
    languages: RB,
    hints: ["PKey::"],
    pattern: /\bOpenSSL::PKey::(DH|DSA)\.(?:new|generate)\b/g,
    resolve: (ctx) => ({ algorithmId: ctx.m[1] === "DH" ? "dh" : "dsa", op: "key generation" }),
  }),
  rule({
    id: "rb.pkey.generate_key",
    languages: RB,
    hints: ["generate_key"],
    pattern: /\bOpenSSL::PKey\.generate_key\s*\(\s*['"]([\w-]+)['"]/g,
    resolve: (ctx): Pick | null => {
      const t = ctx.m[1]!.toUpperCase();
      if (t === "ED25519" || t === "X25519" || t === "ED448" || t === "X448") return { algorithmId: t.toLowerCase(), op: "key generation" };
      if (t === "RSA") return rsaPick(undefined, { op: "key generation", keygen: true });
      if (t === "EC") return { algorithmId: "ecdsa", op: "key generation", keygen: true };
      return null;
    },
  }),
  rule({
    id: "rb.public_encrypt",
    languages: RB,
    hints: ["public_encrypt", "private_decrypt"],
    pattern: /\.(?:public_encrypt|private_decrypt)\s*\(/g,
    fileRequires: /OpenSSL::PKey/,
    algorithm: "rsa",
    primitive: "public-key-encryption",
    op: "encryption",
  }),
  rule({
    id: "rb.cipher",
    languages: RB,
    hints: ["Cipher"],
    pattern: /\bOpenSSL::Cipher(?:\.new\s*\(\s*['"]([\w-]+)['"]|::(AES|AES128|AES192|AES256|DES|BF|RC4)\.new\s*\(\s*(\d*)\s*,?\s*:?(\w*))/g,
    resolve: (ctx) => {
      if (ctx.m[1]) return cipherPick(ctx.m[1]);
      const cls = ctx.m[2]!;
      const mode = (ctx.m[4] ?? "").toLowerCase();
      if (cls === "DES") return { algorithmId: "des" };
      if (cls === "BF") return { algorithmId: "blowfish" };
      if (cls === "RC4") return { algorithmId: "rc4" };
      const bits = int(cls.slice(3)) ?? int(ctx.m[3]);
      if (mode === "ecb") return { algorithmId: "aes-ecb", keyBits: bits };
      return bits ? cipherPick(`aes-${bits}`) : null;
    },
  }),
  rule({
    id: "rb.digest",
    languages: RB,
    hints: ["Digest"],
    pattern: /\b(?:OpenSSL::)?Digest::(MD5|SHA1|SHA256|SHA384|SHA512)\b|\bOpenSSL::Digest\.new\s*\(\s*['"]([\w-]+)['"]/g,
    hashContext: true,
    resolve: (ctx) => hashPick(ctx.m[1] ?? ctx.m[2]!),
  }),
  rule({
    id: "rb.tls.legacy",
    languages: RB,
    hints: ["ssl_version", "min_version"],
    pattern: /\b(?:ssl_version\s*=\s*:(?:TLSv1|TLSv1_1|SSLv3|SSLv23)\b|min_version\s*=\s*(?:OpenSSL::SSL::)?(?:TLS1_VERSION|TLS1_1_VERSION|SSL3_VERSION|:TLS1|:TLS1_1)\b)/g,
    algorithm: "tls-legacy",
    op: "configuration",
  }),
  rule({
    id: "rb.rand.secret",
    languages: RB,
    hints: ["rand"],
    pattern: /(?<![\w.:])(?:rand|Random\.rand|Random\.new\.rand)\s*\(/g,
    resolve: (ctx) => (secretContext(ctx) ? { algorithmId: "insecure-random", op: "used for a secret value" } : null),
  }),
];

export const swiftRules: Rule[] = [
  rule({
    id: "swift.cryptokit.ec",
    languages: SWIFT,
    hints: ["P256.", "P384.", "P521.", "Curve25519."],
    pattern: /\b(P256|P384|P521|Curve25519)\.(Signing|KeyAgreement)\.(?:PrivateKey|PublicKey)\b/g,
    resolve: (ctx): Pick => {
      const curve = ctx.m[1]!;
      const ka = ctx.m[2] === "KeyAgreement";
      if (curve === "Curve25519") return ka ? { algorithmId: "x25519", op: "key agreement" } : { algorithmId: "ed25519", op: "signature" };
      return ka ? { algorithmId: "ecdh", op: "key agreement", detail: `curve ${curve}` } : { algorithmId: "ecdsa", op: "signature", detail: `curve ${curve}` };
    },
  }),
  rule({
    id: "swift.seckey.type",
    languages: SWIFT,
    hints: ["kSecAttrKeyType"],
    pattern: /\bkSecAttrKeyType(RSA|ECSECPrimeRandom|EC)\b/g,
    resolve: (ctx) => {
      const near = ctx.around(400);
      const bits = int(near.match(/kSecAttrKeySizeInBits[^,\]\n]*?(\d{3,4})/)?.[1]);
      if (ctx.m[1] === "RSA") return rsaPick(bits, { op: "key", keygen: true });
      return { algorithmId: "ecdsa", op: "key", keygen: true, keyBits: bits };
    },
  }),
  rule({
    id: "swift.seckey.rsa.encrypt",
    languages: SWIFT,
    hints: ["rsaEncryption"],
    pattern: /\.rsaEncryption(?:OAEP\w*|PKCS1|Raw)\b/g,
    algorithm: "rsa",
    primitive: "public-key-encryption",
    op: "encryption",
  }),
  rule({
    id: "swift.seckey.rsa.sign",
    languages: SWIFT,
    hints: ["rsaSignature"],
    pattern: /\.rsaSignature\w+\b/g,
    algorithm: "rsa",
    primitive: "signature",
    op: "signature",
  }),
  rule({
    id: "swift.insecure",
    languages: SWIFT,
    hints: ["Insecure."],
    pattern: /\bInsecure\.(MD5|SHA1)\b/g,
    hashContext: true,
    resolve: (ctx) => hashPick(ctx.m[1]!),
  }),
  rule({
    id: "swift.commoncrypto",
    languages: SWIFT,
    hints: ["CC_MD5", "CC_SHA1", "kCCAlgorithmDES", "kCCAlgorithm3DES", "kCCOptionECBMode", "kCCAlgorithmRC4"],
    pattern: /\b(CC_MD5|CC_SHA1|kCCAlgorithmDES|kCCAlgorithm3DES|kCCAlgorithmRC4|kCCOptionECBMode)\b/g,
    hashContext: true,
    resolve: (ctx): Pick => ({ CC_MD5: { algorithmId: "md5" }, CC_SHA1: { algorithmId: "sha1" }, kCCAlgorithmDES: { algorithmId: "des" }, kCCAlgorithm3DES: { algorithmId: "3des" }, kCCAlgorithmRC4: { algorithmId: "rc4" }, kCCOptionECBMode: { algorithmId: "aes-ecb" } } as Record<string, Pick>)[ctx.m[1]!]!,
  }),
  rule({
    id: "swift.symmetrickey",
    languages: SWIFT,
    hints: ["SymmetricKey"],
    pattern: /\bSymmetricKey\s*\(\s*size\s*:\s*\.bits(128|192|256)\s*\)/g,
    resolve: (ctx) => cipherPick(`aes-${ctx.m[1]}-gcm`),
  }),
  rule({
    id: "swift.pq",
    languages: SWIFT,
    hints: ["MLKEM", "MLDSA", "XWing"],
    pattern: /\b(?:MLKEM(768|1024)|MLDSA(65|87)|(XWingMLKEM768X25519))\.(?:PrivateKey|PublicKey)\b/g,
    resolve: (ctx): Pick => {
      if (ctx.m[1]) return { algorithmId: `ml-kem-${ctx.m[1]}`, op: "key encapsulation" };
      if (ctx.m[2]) return { algorithmId: `ml-dsa-${ctx.m[2]}`, op: "signature" };
      return { algorithmId: "xwing", op: "hybrid key encapsulation" };
    },
  }),
];
