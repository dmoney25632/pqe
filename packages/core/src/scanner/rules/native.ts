import type { Language } from "../../types";
import { splitArgs } from "./javascript";
import { pqNamePick } from "./python";
import { groupListPicks, hashPick, numberArg, rsaPick, rule, type Pick, type Rule } from "./types";

const C: Language[] = ["c", "cpp"];
const OPENSSL = /#\s*include\s*[<"]openssl\//;

export const nativeRules: Rule[] = [
  rule({
    id: "c.openssl.RSA_generate_key",
    languages: C,
    hints: ["RSA_generate_key"],
    pattern: /\bRSA_generate_key(_ex)?\s*\(/g,
    resolve: (ctx) => {
      const a = splitArgs(ctx.args());
      const bits = numberArg(ctx, ctx.m[1] ? a[1] : a[0]);
      return rsaPick(bits, { op: "key generation", keygen: true });
    },
  }),
  rule({
    id: "c.openssl.rsa_keygen_bits",
    languages: C,
    hints: ["rsa_keygen_bits", "EVP_RSA_gen"],
    pattern: /\b(?:EVP_PKEY_CTX_set_rsa_keygen_bits\s*\([^,]{1,200},\s*([\w.]+)|EVP_RSA_gen\s*\(\s*([\w.]+))/g,
    resolve: (ctx) => rsaPick(numberArg(ctx, ctx.m[1] ?? ctx.m[2]), { op: "key generation", keygen: true }),
    priority: 1,
  }),
  rule({
    id: "c.openssl.rsa.encrypt",
    languages: C,
    hints: ["RSA_public_encrypt", "RSA_private_decrypt", "RSA_PKCS1_OAEP"],
    pattern: /\b(?:RSA_public_encrypt|RSA_private_decrypt|EVP_PKEY_CTX_set_rsa_padding\s*\([^,]{1,200},\s*RSA_PKCS1_OAEP_PADDING)/g,
    algorithm: "rsa",
    primitive: "public-key-encryption",
    op: "encryption",
  }),
  rule({
    id: "c.openssl.rsa.sign",
    languages: C,
    hints: ["RSA_sign", "RSA_verify"],
    pattern: /\bRSA_(?:sign|verify)\s*\(/g,
    algorithm: "rsa",
    primitive: "signature",
    op: "signature",
  }),
  rule({
    id: "c.openssl.pkey",
    languages: C,
    hints: ["EVP_PKEY_"],
    pattern: /\bEVP_PKEY_(RSA|RSA_PSS|EC|X25519|X448|ED25519|ED448|DH|DSA)\b/g,
    fileRequires: OPENSSL,
    resolve: (ctx): Pick | null => {
      const k = ctx.m[1]!;
      if (k === "RSA" || k === "RSA_PSS") return { algorithmId: "rsa", op: "key", keygen: true, confidence: "medium" };
      if (k === "EC") return { algorithmId: "ecdsa", op: "key", keygen: true, confidence: "medium" };
      if (k === "DH") return { algorithmId: "dh", op: "key agreement" };
      if (k === "DSA") return { algorithmId: "dsa", op: "signature" };
      return { algorithmId: k.toLowerCase(), op: k.startsWith("X") ? "key agreement" : "signature" };
    },
    priority: -1,
  }),
  rule({
    id: "c.openssl.Q_keygen",
    languages: C,
    hints: ["EVP_PKEY_Q_keygen", "EVP_PKEY_CTX_new_from_name"],
    pattern: /\b(?:EVP_PKEY_Q_keygen|EVP_PKEY_CTX_new_from_name)\s*\([^,]{1,200},\s*(?:[^,]{1,200},\s*)?"([\w-]+)"\s*(?:,\s*([\w.]+))?/g,
    resolve: (ctx): Pick | null => {
      const n = ctx.m[1]!.toUpperCase();
      if (n === "RSA") return rsaPick(numberArg(ctx, ctx.m[2]), { op: "key generation", keygen: true });
      if (n === "EC") return { algorithmId: "ecdsa", op: "key generation", keygen: true };
      if (n === "X25519" || n === "X448" || n === "ED25519" || n === "ED448") return { algorithmId: n.toLowerCase(), op: "key generation" };
      if (n === "DH") return { algorithmId: "dh", op: "key generation" };
      return pqNamePick(n);
    },
    priority: 1,
  }),
  rule({
    id: "c.openssl.ec",
    languages: C,
    hints: ["EC_KEY_new_by_curve_name", "ECDH_compute_key", "ECDSA_"],
    pattern: /\b(?:EC_KEY_new_by_curve_name\s*\(\s*NID_(\w+)|(ECDH_compute_key)\s*\(|(ECDSA_(?:do_)?sign)\s*\()/g,
    resolve: (ctx): Pick => {
      if (ctx.m[2]) return { algorithmId: "ecdh", op: "key agreement" };
      if (ctx.m[3]) return { algorithmId: "ecdsa", op: "signature" };
      return { algorithmId: "ecdsa", op: "key generation", keygen: true, detail: `curve ${ctx.m[1]}` };
    },
  }),
  rule({
    id: "c.openssl.dh",
    languages: C,
    hints: ["DH_"],
    pattern: /\b(?:DH_generate_key|DH_generate_parameters(?:_ex)?|DH_compute_key)\s*\(/g,
    algorithm: "dh",
    op: "key agreement",
  }),
  rule({
    id: "c.openssl.dsa",
    languages: C,
    hints: ["DSA_"],
    pattern: /\bDSA_(?:generate_parameters(?:_ex)?|generate_key|sign)\s*\(/g,
    algorithm: "dsa",
    op: "signature",
  }),
  rule({
    id: "c.openssl.md",
    languages: C,
    hints: ["md5", "sha1", "MD5", "SHA1"],
    pattern: /\b(?:EVP_(md5|sha1)\s*\(\s*\)|(MD5|SHA1)(?:_Init)?\s*\()/g,
    fileRequires: OPENSSL,
    hashContext: true,
    resolve: (ctx) => hashPick(ctx.m[1] ?? ctx.m[2]!),
  }),
  rule({
    id: "c.openssl.cipher",
    languages: C,
    hints: ["EVP_"],
    pattern: /\bEVP_(des_ede3_\w+|des_ede3|des_ede_\w+|des_\w+|rc4|rc4_\w+|bf_\w+|aes_(128|192|256)_(\w+)|chacha20_poly1305)\s*\(\s*\)/g,
    resolve: (ctx): Pick | null => {
      const n = ctx.m[1]!;
      if (n.startsWith("des_ede")) return { algorithmId: "3des", op: "encryption" };
      if (n.startsWith("des_")) return { algorithmId: "des", op: "encryption" };
      if (n.startsWith("rc4")) return { algorithmId: "rc4", op: "encryption" };
      if (n.startsWith("bf_")) return { algorithmId: "blowfish", op: "encryption" };
      if (n === "chacha20_poly1305") return { algorithmId: "chacha20-poly1305", op: "encryption" };
      const bits = Number(ctx.m[2]);
      if (ctx.m[3] === "ecb") return { algorithmId: "aes-ecb", keyBits: bits, op: "encryption" };
      return { algorithmId: `aes-${bits}`, keyBits: bits, op: "encryption" };
    },
  }),
  rule({
    id: "c.openssl.tls.legacy",
    languages: C,
    hints: ["_method", "proto_version"],
    pattern: /\b(?:(?:SSLv2|SSLv3|TLSv1|TLSv1_1)_(?:client_|server_)?method\s*\(|SSL_(?:CTX_)?set_min_proto_version\s*\([^,]{1,200},\s*(?:SSL3_VERSION|TLS1_VERSION|TLS1_1_VERSION)\b)/g,
    algorithm: "tls-legacy",
    op: "configuration",
  }),
  rule({
    id: "c.openssl.groups",
    languages: C,
    hints: ["groups_list", "curves_list"],
    pattern: /\bSSL_(?:CTX_)?set1_(?:groups|curves)_list\s*\([^,]{1,200},\s*"([^"\n]{1,300})"/g,
    resolve: (ctx) => groupListPicks(ctx.m[1]!),
  }),
  rule({
    id: "c.liboqs",
    languages: C,
    hints: ["OQS_"],
    pattern: /\bOQS_(?:KEM|SIG)_alg_(\w+)/g,
    resolve: (ctx) => pqNamePick(ctx.m[1]!),
  }),
];
