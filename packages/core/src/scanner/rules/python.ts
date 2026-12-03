import type { Language } from "../../types";
import { secretContext, splitArgs } from "./javascript";
import { groupListPicks, hashPick, hmacPick, int, numberArg, rsaPick, rule, type MatchCtx, type Pick, type Rule } from "./types";

const PY: Language[] = ["python"];
const PY_MLKEM = /\bmlkem|MLKEM\d|ML_KEM|\bkyber/i;
/** The file also drives a classical curve25519 exchange (e.g. a test covering both), so X25519 there is not only the hybrid half. */
const PY_CLASSIC_X25519_KEX = /\bkex_curve25519\b|KexCurve25519|["']curve25519-sha256/;

function kwOrPos(ctx: MatchCtx, kw: string, pos: number): string | undefined {
  const args = splitArgs(ctx.args());
  for (const a of args) {
    const m = a.match(new RegExp(`^${kw}\\s*=\\s*(.+)$`, "s"));
    if (m) return m[1]!.trim();
  }
  const positional = args.filter((a) => !/^\w+\s*=[^=]/.test(a));
  return positional[pos];
}

/** AES key size from `key = get_random_bytes(16)` / `os.urandom(32)` / `secrets.token_bytes(16)`. */
function aesKeyBits(ctx: MatchCtx, keyExpr: string | undefined): number | undefined {
  if (!keyExpr) return undefined;
  const lit = (e: string) => int(e.match(/(?:get_random_bytes|urandom|token_bytes|randbytes)\(\s*(\d+)\s*\)/)?.[1]);
  const direct = lit(keyExpr);
  if (direct) return direct * 8;
  const id = keyExpr.trim();
  if (/^[A-Za-z_]\w*$/.test(id)) {
    const m = ctx.text.match(new RegExp(`(?:^|[^\\w.])${id}\\s*=\\s*([^\\n]+)`));
    if (m) {
      const n = lit(m[1]!);
      if (n) return n * 8;
    }
  }
  return undefined;
}

const PY_ASYM: Record<string, Pick> = {
  rsa: { algorithmId: "rsa" },
  ec: { algorithmId: "ecdsa" },
  dh: { algorithmId: "dh" },
  dsa: { algorithmId: "dsa" },
  ed25519: { algorithmId: "ed25519" },
  ed448: { algorithmId: "ed448" },
  x25519: { algorithmId: "x25519" },
  x448: { algorithmId: "x448" },
};

const PYCRYPTO_PK: Record<string, Pick> = {
  RSA: { algorithmId: "rsa" },
  ECC: { algorithmId: "ecdsa" },
  DSA: { algorithmId: "dsa" },
  ElGamal: { algorithmId: "elgamal" },
};

const PYCRYPTO_CIPHER: Record<string, Pick> = {
  DES: { algorithmId: "des" },
  DES3: { algorithmId: "3des" },
  ARC4: { algorithmId: "rc4" },
  Blowfish: { algorithmId: "blowfish" },
  PKCS1_OAEP: { algorithmId: "rsa", primitive: "public-key-encryption" },
};

export const pythonRules: Rule[] = [
  // --- cryptography (pyca) ---
  rule({
    id: "py.cryptography.rsa.generate",
    languages: PY,
    hints: ["generate_private_key"],
    pattern: /\brsa\.generate_private_key\s*\(/g,
    resolve: (ctx) => rsaPick(numberArg(ctx, kwOrPos(ctx, "key_size", 1)), { op: "key generation", keygen: true }),
  }),
  rule({
    id: "py.cryptography.ec.generate",
    languages: PY,
    hints: ["generate_private_key"],
    pattern: /\bec\.generate_private_key\s*\(\s*(?:curve\s*=\s*)?(?:ec\.)?(\w+)/g,
    resolve: (ctx) => ({ algorithmId: "ecdsa", op: "key generation", keygen: true, detail: `curve ${ctx.m[1]}` }),
  }),
  rule({
    id: "py.cryptography.ec.ecdh",
    languages: PY,
    hints: ["ECDH"],
    pattern: /\bec\.ECDH\s*\(\s*\)/g,
    algorithm: "ecdh",
    op: "key agreement",
  }),
  rule({
    id: "py.cryptography.ec.ecdsa",
    languages: PY,
    hints: ["ECDSA"],
    pattern: /\bec\.ECDSA\s*\(/g,
    algorithm: "ecdsa",
    op: "signature",
  }),
  rule({
    id: "py.cryptography.edx.generate",
    languages: PY,
    hints: ["PrivateKey"],
    pattern: /\b(Ed25519|Ed448|X25519|X448)PrivateKey\.(generate|from_private_bytes)\s*\(/g,
    resolve: (ctx) => {
      const t = ctx.m[1]!.toLowerCase();
      // The X25519 half of a hybrid ML-KEM key exchange (OpenSSH mlkem768x25519, TLS X25519MLKEM768) is not a classical-only exchange.
      if (t === "x25519" && ctx.fileHas(PY_MLKEM) && !ctx.fileHas(PY_CLASSIC_X25519_KEX)) return { algorithmId: "x25519mlkem768", op: "hybrid key exchange", detail: "X25519 combined with ML-KEM in this file" };
      return { algorithmId: t, op: t.startsWith("x") ? "key agreement" : "signature key generation" };
    },
  }),
  rule({
    // `padding.PKCS1v15()` is passed to key.sign/verify (signature) or key.encrypt/decrypt (encryption).
    id: "py.cryptography.pkcs1v15",
    languages: PY,
    hints: ["PKCS1v15"],
    pattern: /(?:\bpadding\.|(?<![\w.]))PKCS1v15\s*\(\s*\)/g,
    fileRequires: /\bcryptography\.hazmat\b/,
    resolve: (ctx) => {
      const before = ctx.text.slice(Math.max(0, ctx.m.index - 300), ctx.m.index);
      const call = [...before.matchAll(/\.(sign|verify|encrypt|decrypt)\s*\(/g)].pop()?.[1];
      if (call === "encrypt" || call === "decrypt") return { algorithmId: "rsa", primitive: "public-key-encryption", op: "encryption (PKCS#1 v1.5)" };
      return { algorithmId: "rsa", primitive: "signature", op: "signature (PKCS#1 v1.5)" };
    },
  }),
  rule({
    // `from cryptography.hazmat.primitives.asymmetric.ec import ECDSA` then `key.sign(msg, ECDSA(h))`.
    id: "py.cryptography.bare",
    languages: PY,
    hints: ["ECDSA", "ECDH", "PSS", "OAEP"],
    pattern: /(?<![\w.])(ECDSA|ECDH|PSS|OAEP)\s*\(/g,
    fileRequires: /\bfrom\s+cryptography\.hazmat\.primitives\.asymmetric\.(?:ec|padding)\s+import\b/,
    resolve: (ctx): Pick | null => {
      const n = ctx.m[1]!;
      const mod = n === "ECDSA" || n === "ECDH" ? "ec" : "padding";
      if (!ctx.fileHas(new RegExp(`\\bfrom\\s+cryptography\\.hazmat\\.primitives\\.asymmetric\\.${mod}\\s+import\\s+(?:\\([^)]*\\b${n}\\b|[\\w \\t,]*\\b${n}\\b)`))) return null;
      if (n === "ECDSA") return { algorithmId: "ecdsa", op: "signature" };
      if (n === "ECDH") return { algorithmId: "ecdh", op: "key agreement" };
      if (n === "PSS") return { algorithmId: "rsa", primitive: "signature", op: "signature (PSS)" };
      return { algorithmId: "rsa", primitive: "public-key-encryption", op: "encryption (OAEP)" };
    },
  }),
  rule({
    // Hand-rolled finite-field Diffie-Hellman: `e = pow(g, x, p)`, `K = pow(self.f, self.x, self.P)` (paramiko kex_group*).
    id: "py.dh.modpow",
    languages: PY,
    hints: ["pow"],
    pattern: /(?<![\w.])pow\s*\(\s*[A-Za-z_][\w.]*\s*,\s*[A-Za-z_][\w.]*\s*,\s*(?:self\.)?(?:p|P|prime|dh_p|DH_P|modulus)\s*\)/g,
    algorithm: "dh",
    op: "key exchange (modular exponentiation)",
    confidence: "medium",
  }),
  rule({
    id: "py.nacl.signing",
    languages: PY,
    hints: ["SigningKey", "VerifyKey"],
    pattern: /\b(?:nacl\.signing\.)?(SigningKey|VerifyKey)(?:\.generate)?\s*\(/g,
    fileRequires: /^\s*(?:import\s+nacl\.signing\b|from\s+nacl\.signing\s+import\b|from\s+nacl\s+import\s+[^\n]*\bsigning\b)/m,
    resolve: (ctx) => ({ algorithmId: "ed25519", op: ctx.m[1] === "VerifyKey" ? "signature verification (PyNaCl)" : "signature key (PyNaCl)" }),
  }),
  rule({
    id: "py.nacl.box",
    languages: PY,
    hints: ["PrivateKey", "Box"],
    pattern: /\b(?:nacl\.public\.)?(PrivateKey\.generate|PrivateKey|SealedBox|Box)\s*\(/g,
    fileRequires: /^\s*(?:import\s+nacl\.public\b|from\s+nacl\.public\s+import\b|from\s+nacl\s+import\s+[^\n]*\bpublic\b)/m,
    resolve: (ctx) => ({ algorithmId: "x25519", op: ctx.m[1] === "SealedBox" || ctx.m[1] === "Box" ? "public-key encryption (PyNaCl Box)" : "key agreement key (PyNaCl)" }),
  }),
  rule({
    id: "py.cryptography.dh",
    languages: PY,
    hints: ["generate_parameters"],
    pattern: /\bdh\.generate_parameters\s*\(/g,
    resolve: (ctx) => ({ algorithmId: "dh", op: "key agreement", keyBits: numberArg(ctx, kwOrPos(ctx, "key_size", 1)) }),
  }),
  rule({
    id: "py.cryptography.dsa",
    languages: PY,
    hints: ["generate_private_key"],
    pattern: /\bdsa\.generate_private_key\s*\(/g,
    algorithm: "dsa",
    op: "key generation",
  }),
  rule({
    id: "py.cryptography.oaep",
    languages: PY,
    hints: ["OAEP"],
    pattern: /\bpadding\.OAEP\s*\(/g,
    algorithm: "rsa",
    primitive: "public-key-encryption",
    op: "encryption (OAEP)",
  }),
  rule({
    id: "py.cryptography.pss",
    languages: PY,
    hints: ["PSS"],
    pattern: /\bpadding\.PSS\s*\(/g,
    algorithm: "rsa",
    primitive: "signature",
    op: "signature (PSS)",
  }),
  rule({
    id: "py.cryptography.load_key",
    languages: PY,
    hints: ["load_pem_private_key", "load_pem_public_key", "load_der_private_key", "load_ssh_"],
    pattern: /\bload_(?:pem|der|ssh)_(?:private|public)_key\s*\(/g,
    fileRequires: /\bfrom\s+cryptography\.hazmat\.primitives\.asymmetric\s+import\b[^\n]*\brsa\b/,
    algorithm: "rsa",
    op: "key loading",
    keygen: true,
    confidence: "medium",
    priority: -1,
  }),
  rule({
    id: "py.cryptography.cipher",
    languages: PY,
    hints: ["algorithms."],
    pattern: /\balgorithms\.(TripleDES|ARC4|Blowfish|CAST5|IDEA|ChaCha20|AES128|AES256|AES)\s*\(\s*([^)]{0,200})\)/g,
    resolve: (ctx) => {
      const a = ctx.m[1]!;
      if (a === "TripleDES") return { algorithmId: "3des", op: "encryption" };
      if (a === "ARC4") return { algorithmId: "rc4", op: "encryption" };
      if (a === "Blowfish") return { algorithmId: "blowfish", op: "encryption" };
      if (a === "ChaCha20") return { algorithmId: "chacha20-poly1305", op: "encryption" };
      if (a === "AES128") return { algorithmId: "aes-128", keyBits: 128, op: "encryption" };
      if (a === "AES256") return { algorithmId: "aes-256", keyBits: 256, op: "encryption" };
      if (a === "AES") {
        const bits = aesKeyBits(ctx, ctx.m[2]);
        if (bits === 128) return { algorithmId: "aes-128", keyBits: 128, op: "encryption" };
        if (bits === 256) return { algorithmId: "aes-256", keyBits: 256, op: "encryption" };
      }
      return null;
    },
  }),
  rule({
    id: "py.cryptography.ecb",
    languages: PY,
    hints: ["ECB"],
    pattern: /\bmodes\.ECB\s*\(/g,
    algorithm: "aes-ecb",
    op: "encryption",
    priority: 5,
  }),
  rule({
    id: "py.cryptography.aead",
    languages: PY,
    hints: ["generate_key", "ChaCha20Poly1305"],
    pattern: /\b(?:(AESGCM|AESCCM|AESOCB3|AESSIV)\.generate_key\s*\(\s*(?:bit_length\s*=\s*)?(\d+)|(ChaCha20Poly1305)\s*\()/g,
    resolve: (ctx) => {
      if (ctx.m[3]) return { algorithmId: "chacha20-poly1305", op: "encryption" };
      const bits = int(ctx.m[2]);
      if (bits === 128) return { algorithmId: "aes-128", keyBits: 128, op: "encryption" };
      if (bits === 256) return { algorithmId: "aes-256", keyBits: 256, op: "encryption" };
      if (bits === 192) return { algorithmId: "aes-192", keyBits: 192, op: "encryption" };
      return null;
    },
  }),
  rule({
    id: "py.cryptography.hashes",
    languages: PY,
    hints: ["hashes."],
    pattern: /\bhashes\.(MD5|SHA1|SHA224|SHA256|SHA384|SHA512|SHA3_256|SHA3_384|SHA3_512)\s*\(/g,
    hashContext: true,
    resolve: (ctx) => hashPick(ctx.m[1]!.replace("SHA3_", "SHA3-")),
  }),
  rule({
    id: "py.cryptography.kdf",
    languages: PY,
    hints: ["PBKDF2HMAC", "Scrypt", "HKDF", "Argon2"],
    pattern: /\b(PBKDF2HMAC|Scrypt|HKDF|Argon2id)\s*\(/g,
    resolve: (ctx) => ({ algorithmId: { PBKDF2HMAC: "pbkdf2", Scrypt: "scrypt", HKDF: "hkdf", Argon2id: "argon2" }[ctx.m[1]!]!, op: "key derivation" }),
  }),
  rule({
    id: "py.cryptography.import",
    languages: PY,
    hints: ["cryptography.hazmat"],
    pattern: /\bfrom\s+cryptography\.hazmat\.primitives\.asymmetric\s+import\s+\(?([\w ,\n]+)\)?/g,
    kind: "import",
    priority: -10,
    resolve: (ctx) => {
      const names = ctx.m[1]!.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
      const out: Pick[] = [];
      for (const n of names) {
        const p = PY_ASYM[n];
        if (p) out.push({ ...p, op: "import", confidence: "low" });
      }
      return out;
    },
  }),
  // --- PyCryptodome / PyCrypto ---
  rule({
    id: "py.pycryptodome.rsa.generate",
    languages: PY,
    hints: ["RSA.generate"],
    pattern: /\bRSA\.generate\s*\(/g,
    resolve: (ctx) => rsaPick(numberArg(ctx, kwOrPos(ctx, "bits", 0)), { op: "key generation", keygen: true }),
  }),
  rule({
    id: "py.pycryptodome.rsa.import",
    languages: PY,
    hints: ["RSA.import_key", "RSA.importKey", "RSA.construct"],
    pattern: /\bRSA\.(?:import_key|importKey|construct)\s*\(/g,
    fileRequires: /\bfrom\s+Crypto(?:dome)?\.PublicKey\s+import\b/,
    algorithm: "rsa",
    op: "key loading",
    keygen: true,
  }),
  rule({
    id: "py.pycryptodome.ecc.generate",
    languages: PY,
    hints: ["ECC.generate"],
    pattern: /\bECC\.generate\s*\(\s*(?:curve\s*=\s*)?['"]([\w-]+)['"]/g,
    resolve: (ctx) => {
      const c = ctx.m[1]!;
      if (/25519/i.test(c)) return { algorithmId: "ed25519", op: "key generation" };
      if (/448/i.test(c)) return { algorithmId: "ed448", op: "key generation" };
      return { algorithmId: "ecdsa", op: "key generation", keygen: true, detail: `curve ${c}` };
    },
  }),
  rule({
    id: "py.pycryptodome.dsa.generate",
    languages: PY,
    hints: ["DSA.generate", "ElGamal.generate"],
    pattern: /\b(DSA|ElGamal)\.generate\s*\(/g,
    resolve: (ctx) => ({ algorithmId: ctx.m[1] === "DSA" ? "dsa" : "elgamal", op: "key generation" }),
  }),
  rule({
    id: "py.pycryptodome.cipher",
    languages: PY,
    hints: ["DES", "ARC4", "Blowfish", "PKCS1_OAEP"],
    pattern: /\b(DES3|DES|ARC4|Blowfish|PKCS1_OAEP)\.new\s*\(/g,
    resolve: (ctx) => {
      const p = PYCRYPTO_CIPHER[ctx.m[1]!];
      return p ? { ...p, op: "encryption" } : null;
    },
  }),
  rule({
    id: "py.pycryptodome.pkcs1",
    languages: PY,
    hints: ["PKCS1_v1_5", "pkcs1_15"],
    pattern: /\b(PKCS1_v1_5|pkcs1_15|PKCS1_PSS|pss)\.new\s*\(/g,
    fileRequires: /\bfrom\s+Crypto(?:dome)?\.(?:Signature|Cipher)\s+import\b/,
    resolve: (ctx) => {
      const name = ctx.m[1]!;
      const sigImport = new RegExp(`\\bfrom\\s+Crypto(?:dome)?\\.Signature\\s+import\\b[^\\n]*\\b${name}\\b`).test(ctx.text);
      const sig = sigImport || name === "pkcs1_15" || name === "pss" || name === "PKCS1_PSS";
      return { algorithmId: "rsa", primitive: sig ? "signature" : "public-key-encryption", op: sig ? "signature" : "encryption (PKCS#1 v1.5)" };
    },
  }),
  rule({
    id: "py.pycryptodome.dss",
    languages: PY,
    hints: ["DSS.new"],
    pattern: /\bDSS\.new\s*\(/g,
    algorithm: "ecdsa",
    op: "signature",
  }),
  rule({
    id: "py.pycryptodome.aes",
    languages: PY,
    hints: ["AES.new"],
    pattern: /\bAES\.new\s*\(/g,
    resolve: (ctx) => {
      const args = splitArgs(ctx.args());
      const mode = args.find((a) => /MODE_\w+/.test(a))?.match(/MODE_(\w+)/)?.[1];
      if (mode === "ECB") return { algorithmId: "aes-ecb", op: "encryption" };
      const bits = aesKeyBits(ctx, args[0]);
      if (bits === 128) return { algorithmId: "aes-128", keyBits: 128, op: "encryption" };
      if (bits === 256) return { algorithmId: "aes-256", keyBits: 256, op: "encryption" };
      if (bits === 192) return { algorithmId: "aes-192", keyBits: 192, op: "encryption" };
      return null;
    },
  }),
  rule({
    id: "py.pycryptodome.hash",
    languages: PY,
    hints: ["MD5.new", "SHA1.new", "SHA.new"],
    pattern: /\b(MD5|SHA1|SHA)\.new\s*\(/g,
    fileRequires: /\bfrom\s+Crypto(?:dome)?\.Hash\s+import\b/,
    hashContext: true,
    resolve: (ctx) => hashPick(ctx.m[1]!),
  }),
  rule({
    id: "py.pycryptodome.import",
    languages: PY,
    hints: ["Crypto"],
    pattern: /\bfrom\s+Crypto(?:dome)?\.(PublicKey|Cipher)\s+import\s+\(?([\w ,]+)\)?/g,
    kind: "import",
    priority: -10,
    resolve: (ctx) => {
      const names = ctx.m[2]!.split(/[\s,]+/).filter(Boolean);
      const out: Pick[] = [];
      for (const n of names) {
        const p = ctx.m[1] === "PublicKey" ? PYCRYPTO_PK[n] : PYCRYPTO_CIPHER[n];
        if (p) out.push({ ...p, op: "import", confidence: "low" });
      }
      return out;
    },
  }),
  // python-rsa
  rule({
    id: "py.rsa.newkeys",
    languages: PY,
    hints: ["newkeys"],
    pattern: /\brsa\.newkeys\s*\(\s*([\w.]+)/g,
    resolve: (ctx) => rsaPick(numberArg(ctx, ctx.m[1]), { op: "key generation", keygen: true }),
  }),
  rule({
    id: "py.rsa.sign",
    languages: PY,
    hints: ["rsa.sign", "rsa.verify", "rsa.decrypt", "rsa.sign_hash"],
    pattern: /\brsa\.(sign|sign_hash|verify|decrypt)\s*\(/g,
    fileRequires: /^\s*import\s+rsa\b|^\s*from\s+rsa\s+import\b/m,
    resolve: (ctx): Pick[] => {
      const fn = ctx.m[1]!;
      if (fn === "decrypt") return [{ algorithmId: "rsa", primitive: "public-key-encryption", op: "decryption" }];
      const out: Pick[] = [{ algorithmId: "rsa", primitive: "signature", op: fn === "verify" ? "signature verification" : "signature" }];
      const h = ctx.args().match(/['"](MD5|SHA-1)['"]/i)?.[1];
      if (h) out.push({ algorithmId: h.toUpperCase() === "MD5" ? "md5" : "sha1", op: "hash in signature" });
      return out;
    },
  }),
  rule({
    id: "py.rsa.encrypt",
    languages: PY,
    hints: ["rsa.encrypt"],
    pattern: /\brsa\.encrypt\s*\(/g,
    fileRequires: /^\s*import\s+rsa\b/m,
    algorithm: "rsa",
    primitive: "public-key-encryption",
    op: "encryption",
  }),
  // ecdsa package
  rule({
    id: "py.ecdsa.signingkey",
    languages: PY,
    hints: ["SigningKey"],
    pattern: /\bSigningKey\.generate\s*\(/g,
    fileRequires: /\bfrom\s+ecdsa\s+import\b|^\s*import\s+ecdsa\b/m,
    algorithm: "ecdsa",
    op: "key generation",
  }),
  // --- hashlib / hmac ---
  rule({
    id: "py.hashlib",
    languages: PY,
    hints: ["hashlib"],
    pattern: /\bhashlib\.(md5|sha1|sha224|sha256|sha384|sha512|sha3_224|sha3_256|sha3_384|sha3_512)\s*\(/g,
    hashContext: true,
    resolve: (ctx) => {
      const p = hashPick(ctx.m[1]!.replace("_", "-"));
      if (!p) return null;
      if (/usedforsecurity\s*=\s*False/.test(ctx.args())) return { ...p, confidence: "low", detail: "usedforsecurity=False" };
      return p;
    },
  }),
  rule({
    id: "py.hashlib.new",
    languages: PY,
    hints: ["hashlib.new"],
    pattern: /\bhashlib\.new\s*\(\s*['"]([\w-]+)['"]/g,
    hashContext: true,
    resolve: (ctx) => hashPick(ctx.m[1]!),
  }),
  rule({
    id: "py.hmac",
    languages: PY,
    hints: ["hmac."],
    pattern: /\bhmac\.(?:new|digest)\s*\(/g,
    resolve: (ctx) => {
      const a = ctx.args();
      const h = a.match(/(?:hashlib\.|['"])(md5|sha1|sha256|sha384|sha512)\b/)?.[1];
      return h ? { ...hmacPick(h)!, op: "MAC" } : null;
    },
  }),
  rule({
    id: "py.passwords",
    languages: PY,
    hints: ["bcrypt", "argon2", "PasswordHasher"],
    pattern: /\b(?:bcrypt\.(hashpw|gensalt)|(PasswordHasher)\s*\(|argon2\.hash_password)\s*\(?/g,
    resolve: (ctx) => ({ algorithmId: ctx.m[1] ? "bcrypt" : "argon2", op: "password hashing" }),
  }),
  // --- ssl ---
  rule({
    id: "py.ssl.legacy",
    languages: PY,
    hints: ["PROTOCOL_", "TLSVersion"],
    pattern: /\bssl\.(?:PROTOCOL_(?:TLSv1|TLSv1_1|SSLv2|SSLv3)\b|TLSVersion\.(?:TLSv1|TLSv1_1|SSLv3)\b)/g,
    resolve: (ctx) => {
      // Lookup tables and comparisons name the constant without selecting it:
      // `{ssl.PROTOCOL_TLSv1: OpenSSL.SSL.TLSv1_METHOD}`, `_map[ssl.PROTOCOL_SSLv3] = ...`, `if v == ssl.TLSVersion.TLSv1:`.
      const after = ctx.text.slice(ctx.m.index + ctx.m[0].length, ctx.m.index + ctx.m[0].length + 40);
      const before = ctx.text.slice(Math.max(0, ctx.m.index - 40), ctx.m.index);
      if (/^\s*(?::(?!=)|\])/.test(after)) return null;
      if (/(?:==|!=|<=?|>=?|\bis(?:\s+not)?|\bin|\[)\s*$/.test(before)) return null;
      if (/^\s*(?:==|!=|<|>|\bin\b|\bis\b)/.test(after)) return null;
      return { algorithmId: "tls-legacy", op: "configuration" };
    },
  }),
  rule({
    id: "py.ssl.ecdh_curve",
    languages: PY,
    hints: ["set_ecdh_curve"],
    pattern: /\.set_ecdh_curve\s*\(\s*['"]([^'"\n]{1,300})['"]/g,
    resolve: (ctx) => groupListPicks(ctx.m[1]!),
  }),
  // --- paramiko ---
  rule({
    id: "py.paramiko",
    languages: PY,
    hints: ["paramiko", "Key"],
    pattern: /\b(?:paramiko\.)?(RSAKey|ECDSAKey|Ed25519Key|DSSKey)\.(generate|from_private_key_file|from_private_key)\s*\(/g,
    fileRequires: /paramiko/,
    resolve: (ctx) => {
      const k = ctx.m[1]!;
      if (k === "RSAKey") {
        const bits = ctx.m[2] === "generate" ? numberArg(ctx, kwOrPos(ctx, "bits", 0)) : undefined;
        if (bits !== undefined && bits < 2048) return { algorithmId: "rsa-1024", keyBits: bits, op: "SSH key generation", primitive: "signature" };
        return { algorithmId: "ssh-rsa", keyBits: bits, op: ctx.m[2] === "generate" ? "key generation" : "key loading" };
      }
      if (k === "ECDSAKey") return { algorithmId: "ssh-ecdsa", op: "key" };
      if (k === "Ed25519Key") return { algorithmId: "ssh-ed25519", op: "key" };
      return { algorithmId: "dsa", op: "SSH key" };
    },
  }),
  // --- PyJWT positional alg / python-jose handled in crosslang ---
  // --- liboqs-python (positive) ---
  rule({
    id: "py.oqs",
    languages: PY,
    hints: ["oqs"],
    pattern: /\boqs\.(KeyEncapsulation|Signature)\s*\(\s*['"]([\w-]+)['"]/g,
    resolve: (ctx) => pqNamePick(ctx.m[2]!, ctx.m[1] === "Signature"),
  }),
  // --- insecure random ---
  rule({
    id: "py.random.secret",
    languages: PY,
    hints: ["random."],
    pattern: /(?<![\w.])random\.(random|randint|randrange|choice|choices|getrandbits|sample|randbytes)\s*\(/g,
    fileRequires: /^\s*import\s+random\b|^\s*from\s+random\s+import\b/m,
    resolve: (ctx) => (secretContext(ctx) && !timingContext(ctx) ? { algorithmId: "insecure-random", op: "used for a secret value" } : null),
  }),
];

/** `jitter = random.randint(...)`, `delay = random.uniform(...)`: timing/backoff values are not secrets even near credential code. */
function timingContext(ctx: MatchCtx): boolean {
  const lineStart = ctx.text.lastIndexOf("\n", ctx.m.index) + 1;
  const head = ctx.text.slice(lineStart, ctx.m.index);
  return /\b\w*(?:jitter|delay|backoff|sleep|timeout|interval|wait|retry|retries|latency|duration|ttl|period|offset|skew|spread)\w*\s*[+\-*]?=\s*[^=]*$/i.test(head)
    || /\b(?:sleep|wait|after|delay)\s*\(\s*$/.test(head);
}

/** Map a liboqs/PQ algorithm name (ML-KEM-768, Kyber768, ML-DSA-65, Dilithium3, SPHINCS+-...) to a pick. */
export function pqNamePick(name: string, signature?: boolean): Pick | null {
  const n = name.toLowerCase().replace(/_/g, "-");
  let m = n.match(/ml-?kem-?(512|768|1024)|kyber-?(512|768|1024)/);
  if (m) return { algorithmId: `ml-kem-${m[1] ?? m[2]}`, op: "key encapsulation" };
  m = n.match(/ml-?dsa-?(44|65|87)/);
  if (m) return { algorithmId: `ml-dsa-${m[1]}`, op: "signature" };
  m = n.match(/dilithium-?([235])/);
  if (m) return { algorithmId: `ml-dsa-${({ "2": "44", "3": "65", "5": "87" } as Record<string, string>)[m[1]!]}`, op: "signature" };
  if (/slh-?dsa|sphincs/.test(n)) return { algorithmId: "slh-dsa", op: "signature" };
  if (/falcon|fn-?dsa/.test(n)) return { algorithmId: "fn-dsa", op: "signature" };
  if (/kyber|ml-?kem/.test(n)) return { algorithmId: "ml-kem-768", op: "key encapsulation" };
  if (/dilithium|ml-?dsa/.test(n)) return { algorithmId: "ml-dsa-65", op: "signature" };
  void signature;
  return null;
}
