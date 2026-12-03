/** Server, infrastructure and tooling configuration: nginx, Apache, OpenSSL, sshd, Terraform/CloudFormation, Kubernetes, Dockerfiles and shell. */
import type { Language } from "../../types";
import { cipherPick, groupListPicks, hashPick, int, rsaPick, rule, type MatchCtx, type Pick, type Rule } from "./types";

const CFG: Language[] = ["config"];

/** Legacy protocol tokens in a protocol list, honouring Apache's "-TLSv1" exclusions. */
function legacyProtocols(list: string): string[] {
  const tokens = list.split(/[\s,:;"']+/).filter(Boolean);
  const excluded = new Set(tokens.filter((t) => t.startsWith("-") || t.startsWith("!")).map((t) => t.slice(1).toLowerCase()));
  const out: string[] = [];
  for (const raw of tokens) {
    if (raw.startsWith("-") || raw.startsWith("!")) continue;
    const t = raw.replace(/^\+/, "");
    const l = t.toLowerCase();
    if (/^(sslv2|sslv3|tlsv1|tlsv1\.0|tlsv1\.1|tlsv1_0|tlsv1_1|tls1|tls1\.0|tls1\.1|tls1_0|tls1_1)$/.test(l) && !excluded.has(l)) out.push(t);
    if (l === "all" && !(excluded.has("tlsv1") && excluded.has("tlsv1.1"))) out.push("all (includes TLSv1/TLSv1.1)");
  }
  return out;
}

function cipherTokens(list: string): Pick[] {
  const tokens = list.split(/[\s:,"']+/).filter((t) => t && !t.startsWith("!") && !t.startsWith("-"));
  const out = new Map<string, Pick>();
  for (const t of tokens) {
    const u = t.toUpperCase();
    if (/(^|[-_])RC4([-_]|$)/.test(u)) out.set("rc4", { algorithmId: "rc4", detail: `cipher ${t} enabled`, op: "cipher suite" });
    else if (/DES-CBC3|3DES|DES-EDE|TRIPLEDES/.test(u)) out.set("3des", { algorithmId: "3des", detail: `cipher ${t} enabled`, op: "cipher suite" });
    else if (/(^|[-_])DES([-_]|$)/.test(u)) out.set("des", { algorithmId: "des", detail: `cipher ${t} enabled`, op: "cipher suite" });
  }
  return [...out.values()];
}

/** SSH algorithm lists (HostKeyAlgorithms, PubkeyAcceptedAlgorithms) => one pick per key family. */
function sshKeyAlgos(list: string): Pick[] {
  const out = new Map<string, Pick>();
  for (const raw of list.split(/[\s,]+/).filter(Boolean)) {
    const a = raw.replace(/^[+\-^]/, "").toLowerCase();
    if (raw.startsWith("-")) continue;
    if (/^(ssh-rsa|rsa-sha2-|ssh-rsa-cert)/.test(a)) out.set("ssh-rsa", { algorithmId: "ssh-rsa", op: "SSH key algorithm", detail: raw });
    else if (/^(ecdsa-sha2|sk-ecdsa)/.test(a)) out.set("ssh-ecdsa", { algorithmId: "ssh-ecdsa", op: "SSH key algorithm", detail: raw });
    else if (/^(ssh-ed25519|sk-ssh-ed25519)/.test(a)) out.set("ssh-ed25519", { algorithmId: "ssh-ed25519", op: "SSH key algorithm", detail: raw });
    else if (/^ssh-dss/.test(a)) out.set("dsa", { algorithmId: "dsa", op: "SSH key algorithm", detail: raw });
  }
  return [...out.values()];
}

function sshKex(list: string): Pick[] {
  const algos = list.split(/[\s,]+/).filter((a) => a && !a.startsWith("-")).map((a) => a.replace(/^[+^]/, ""));
  const pq = algos.find((a) => /mlkem|sntrup/i.test(a));
  if (pq) return [{ algorithmId: sshPqKexId(pq), op: "SSH key exchange", detail: `${pq} enabled` }];
  if (algos.length === 0) return [];
  const id = algos.some((a) => /curve25519/.test(a)) ? "x25519" : algos.some((a) => /^ecdh/.test(a)) ? "ecdh" : "dh";
  const out: Pick[] = [{ algorithmId: id, op: "SSH key exchange", detail: `classical-only KexAlgorithms ${algos.join(",")}` }];
  if (algos.some((a) => /-sha1$/.test(a))) out.push({ algorithmId: "sha1", op: "SSH key exchange hash", detail: algos.filter((a) => /-sha1$/.test(a)).join(",") });
  return out;
}

/** OpenSSH post-quantum key exchange names: mlkem768x25519-sha256 (OpenSSH 9.9+), sntrup761x25519-sha512. */
export function sshPqKexId(name: string): string {
  if (/sntrup/i.test(name)) return "sntrup761x25519";
  if (/mlkem768x25519/i.test(name)) return "ssh-mlkem768x25519";
  if (/mlkem1024/i.test(name)) return "ml-kem-1024";
  return "ml-kem-768";
}

/** Look around the match (same resource/block) for a key usage. */
function kmsUsage(ctx: MatchCtx): "encrypt" | "sign" | "agree" | undefined {
  const near = ctx.around(500);
  if (/ENCRYPT_DECRYPT/.test(near)) return "encrypt";
  if (/SIGN_VERIFY/.test(near)) return "sign";
  if (/KEY_AGREEMENT/.test(near)) return "agree";
  return undefined;
}

export const configRules: Rule[] = [
  // --- TLS protocol versions ---
  rule({
    id: "cfg.tls.protocols",
    languages: CFG,
    hints: ["ssl_protocols", "SSLProtocol", "ssl-protocols", "ssl_min_ver", "ssl-min-ver", "tls_minimum_protocol_version", "MinProtocol", "sslProtocols", "TLSProtocol", "ssl_protocol"],
    pattern: /^[ \t-]*(?:ssl_protocols|SSLProtocol|SSLProxyProtocol|["']?nginx\.ingress\.kubernetes\.io\/ssl-protocols["']?\s*:|ssl-protocols\s*:|ssl-min-ver|ssl_min_ver|tls_minimum_protocol_version\s*:|MinProtocol\s*=|sslProtocols\s*[:=]|ssl_protocol\s*=)[ \t]*(.+)$/gim,
    resolve: (ctx) => {
      const legacy = legacyProtocols(ctx.m[1]!.replace(/;.*$/, ""));
      return legacy.length ? { algorithmId: "tls-legacy", op: "configuration", detail: `allows ${legacy.join(", ")}` } : null;
    },
  }),
  rule({
    id: "cfg.cloud.tls.min",
    languages: CFG,
    hints: ["ssl_policy", "SslPolicy", "minimum_protocol_version", "MinimumProtocolVersion", "min_tls_version", "minimum_tls_version", "MinimumTlsVersion", "tls_version"],
    pattern: /\b(?:ssl_policy|SslPolicy|minimum_protocol_version|MinimumProtocolVersion|min_tls_version|minimum_tls_version|MinimumTlsVersion|tls_version)["']?\s*[:=]\s*["']?([\w.-]+)/g,
    resolve: (ctx): Pick | null => {
      const v = ctx.m[1]!;
      if (/-PQ-/i.test(v)) return { algorithmId: "x25519mlkem768", op: "TLS policy", detail: `${v} enables post-quantum key exchange` };
      if (/^ELBSecurityPolicy-(2015-05|2016-08|TLS-1-0-2015-04|TLS-1-1-2017-01|2015-02|2014-10|2015-03)$/.test(v) || /^ELBSecurityPolicy-TLS13-1-[01]-/.test(v)
        || /^(TLSv1|TLSv1_2016|TLSv1\.1_2016|SSLv3|TLS1_0|TLS1_1|TLS10|TLS11|1\.0|1\.1|TLSv1_0|TLSv1_1)$/i.test(v)) {
        return { algorithmId: "tls-legacy", op: "TLS policy", detail: `${v} allows TLS < 1.2` };
      }
      return null;
    },
  }),
  // --- Key exchange groups ---
  rule({
    id: "cfg.tls.groups",
    languages: CFG,
    hints: ["ssl_ecdh_curve", "Curves", "Groups", "ECDHParameters", "curves", "groups", "ecdh_curves", "ecdh-curve"],
    pattern: /^[ \t-]*(?:ssl_ecdh_curve|SSLOpenSSLConfCmd\s+(?:Curves|Groups|ECDHParameters)|(?:Curves|Groups)\s*=|ssl-default-(?:bind|server)-curves|ecdh_curves\s*:|ecdh-curve\s*:|curves\s*:|ssl_curves\s*=)[ \t]*(.+)$/gim,
    resolve: (ctx) => groupListPicks(ctx.m[1]!.replace(/;\s*$/, "")),
  }),
  // --- Cipher suites ---
  rule({
    id: "cfg.tls.ciphers",
    languages: CFG,
    hints: ["ssl_ciphers", "SSLCipherSuite", "CipherString", "ciphers", "Ciphers"],
    pattern: /^[ \t-]*(?:ssl_ciphers|SSLCipherSuite|SSLProxyCipherSuite|CipherString\s*=|ssl-default-(?:bind|server)-ciphers|ssl-ciphers\s*:|cipher_suites\s*:)[ \t]*(.+)$/gim,
    resolve: (ctx) => cipherTokens(ctx.m[1]!),
  }),
  // --- OpenSSL config ---
  rule({
    id: "cfg.openssl.default_bits",
    languages: CFG,
    hints: ["default_bits"],
    pattern: /^[ \t]*default_bits\s*=\s*(\d+)/gm,
    resolve: (ctx) => rsaPick(int(ctx.m[1]), { op: "default certificate key size", keygen: true }),
  }),
  rule({
    id: "cfg.openssl.default_md",
    languages: CFG,
    hints: ["default_md"],
    pattern: /^[ \t]*default_md\s*=\s*(md5|sha1)\b/gm,
    resolve: (ctx) => ({ ...hashPick(ctx.m[1]!)!, op: "certificate signature hash" }),
  }),
  // --- SSH ---
  rule({
    id: "cfg.ssh.keyalgos",
    languages: CFG,
    hints: ["HostKeyAlgorithms", "PubkeyAcceptedAlgorithms", "PubkeyAcceptedKeyTypes", "CASignatureAlgorithms"],
    pattern: /^[ \t]*(?:HostKeyAlgorithms|PubkeyAcceptedAlgorithms|PubkeyAcceptedKeyTypes|HostbasedAcceptedAlgorithms|CASignatureAlgorithms)[ \t]*=?[ \t]*(.+)$/gim,
    resolve: (ctx) => sshKeyAlgos(ctx.m[1]!),
  }),
  rule({
    id: "cfg.ssh.hostkey",
    languages: CFG,
    hints: ["HostKey"],
    pattern: /^[ \t]*HostKey\s+\S*ssh_host_(rsa|dsa|ecdsa|ed25519)_key\b/gim,
    resolve: (ctx): Pick => ({ algorithmId: { rsa: "ssh-rsa", dsa: "dsa", ecdsa: "ssh-ecdsa", ed25519: "ssh-ed25519" }[ctx.m[1]!.toLowerCase()]!, op: "SSH host key" }),
  }),
  rule({
    id: "cfg.ssh.kex",
    languages: CFG,
    hints: ["KexAlgorithms"],
    pattern: /^[ \t]*KexAlgorithms[ \t]*=?[ \t]*(.+)$/gim,
    resolve: (ctx) => sshKex(ctx.m[1]!),
  }),
  rule({
    id: "cfg.ssh.ciphers",
    languages: CFG,
    hints: ["Ciphers", "MACs"],
    pattern: /^[ \t]*(Ciphers|MACs)[ \t]*=?[ \t]*(.+)$/gim,
    resolve: (ctx) => {
      const list = ctx.m[2]!.split(/[\s,]+/).filter((a) => a && !a.startsWith("-"));
      const out: Pick[] = [];
      if (list.some((a) => /3des/.test(a))) out.push({ algorithmId: "3des", op: "SSH cipher" });
      if (list.some((a) => /arcfour/.test(a))) out.push({ algorithmId: "rc4", op: "SSH cipher" });
      if (list.some((a) => /blowfish/.test(a))) out.push({ algorithmId: "blowfish", op: "SSH cipher" });
      if (list.some((a) => /^hmac-md5/.test(a))) out.push({ algorithmId: "hmac-md5", op: "SSH MAC" });
      return out;
    },
  }),
  // --- Key generation in shell / Dockerfile / CI ---
  rule({
    id: "cfg.ssh-keygen",
    languages: CFG,
    hints: ["ssh-keygen"],
    pattern: /\bssh-keygen\b[^\n]{0,300}?-t[ \t]+['"]?(rsa|dsa|ecdsa|ed25519)\b([^\n]{0,300})/g,
    resolve: (ctx): Pick => {
      const t = ctx.m[1]!;
      const bits = int(ctx.m[2]!.match(/-b\s+(\d+)/)?.[1] ?? ctx.m[0].match(/-b\s+(\d+)/)?.[1]);
      if (t === "rsa") return bits !== undefined && bits < 2048 ? { algorithmId: "rsa-1024", keyBits: bits, primitive: "signature", op: "SSH key generation" } : { algorithmId: "ssh-rsa", keyBits: bits, op: "key generation" };
      if (t === "dsa") return { algorithmId: "dsa", op: "SSH key generation" };
      if (t === "ecdsa") return { algorithmId: "ssh-ecdsa", keyBits: bits, op: "key generation" };
      return { algorithmId: "ssh-ed25519", op: "key generation" };
    },
  }),
  rule({
    id: "cfg.openssl.cli",
    languages: CFG,
    hints: ["openssl"],
    // Bounded runs ({0,300}) keep this linear on hostile input: a command line is never longer.
    pattern: /\bopenssl[ \t]+(?:genrsa\b([^\n|;&]{0,300})|req\b[^\n|;&]{0,300}?-newkey[ \t]+(rsa|ec|ed25519|ed448|ml-dsa-\d+|mldsa\d+)(?::(\d+))?|genpkey\b[^\n|;&]{0,300}?-algorithm[ \t]+([^\s|;&]{1,40})([^\n|;&]{0,300})|ecparam\b[^\n|;&]{0,300}?-genkey|dhparam\b[^\n|;&]{0,300}?(\d{3,5}))/gi,
    resolve: (ctx): Pick | null => {
      const m = ctx.m;
      if (m[1] !== undefined) {
        const bits = int(m[1].match(/(?:^|\s)(\d{3,5})(?:\s|$)/)?.[1]) ?? 2048;
        return rsaPick(bits, { op: "key generation (openssl genrsa)", keygen: true });
      }
      if (m[2]) {
        const t = m[2].toLowerCase();
        if (t === "rsa") return rsaPick(int(m[3]), { op: "key generation (openssl req)", keygen: true });
        if (t === "ec") return { algorithmId: "ecdsa", op: "key generation (openssl req)", keygen: true };
        if (t.startsWith("ed")) return { algorithmId: t, op: "key generation (openssl req)" };
        const d = t.match(/(\d+)$/)?.[1];
        return { algorithmId: `ml-dsa-${d}`, op: "key generation (openssl req)" };
      }
      if (m[4]) {
        const a = m[4].toUpperCase().replace(/['"]/g, "");
        if (a === "RSA" || a === "RSA-PSS") return rsaPick(int(m[5]?.match(/rsa_keygen_bits:(\d+)/)?.[1]), { op: "key generation (openssl genpkey)", keygen: true });
        if (a === "EC") return { algorithmId: "ecdsa", op: "key generation (openssl genpkey)", keygen: true };
        if (["ED25519", "ED448", "X25519", "X448"].includes(a)) return { algorithmId: a.toLowerCase(), op: "key generation (openssl genpkey)" };
        if (a === "DH" || a === "DHX") return { algorithmId: "dh", op: "key generation (openssl genpkey)" };
        const kem = a.match(/^ML-?KEM-?(512|768|1024)$/);
        if (kem) return { algorithmId: `ml-kem-${kem[1]}`, op: "key generation (openssl genpkey)" };
        const dsa = a.match(/^ML-?DSA-?(44|65|87)$/);
        if (dsa) return { algorithmId: `ml-dsa-${dsa[1]}`, op: "key generation (openssl genpkey)" };
        if (/^SLH-?DSA/.test(a)) return { algorithmId: "slh-dsa", op: "key generation (openssl genpkey)" };
        return null;
      }
      if (m[6]) return { algorithmId: "dh", keyBits: int(m[6]), op: "parameters (openssl dhparam)" };
      return { algorithmId: "ecdsa", op: "key generation (openssl ecparam)", keygen: true };
    },
  }),
  rule({
    id: "cfg.go.tlsmlkem.off",
    languages: [...CFG, "dependency"],
    hints: ["tlsmlkem"],
    pattern: /\btlsmlkem\s*=\s*0\b/g,
    resolve: () => ({ algorithmId: "x25519", op: "key exchange", detail: "GODEBUG tlsmlkem=0 turns off Go's default X25519MLKEM768 key exchange" }),
  }),
  // --- Cloud KMS / key vaults ---
  rule({
    id: "cfg.kms.aws",
    languages: CFG,
    hints: ["key_spec", "KeySpec", "customer_master_key_spec", "CustomerMasterKeySpec"],
    pattern: /\b(?:key_spec|customer_master_key_spec|KeySpec|CustomerMasterKeySpec)["']?\s*[:=]\s*["']?(RSA_(2048|3072|4096)|ECC_NIST_P(256|384|521)|ECC_SECG_P256K1|ML_DSA_(44|65|87)|SM2)\b/g,
    resolve: (ctx): Pick | null => {
      const spec = ctx.m[1]!;
      const usage = kmsUsage(ctx);
      if (ctx.m[2]) {
        const prim = usage === "encrypt" ? "public-key-encryption" : usage === "sign" ? "signature" : undefined;
        return rsaPick(int(ctx.m[2]), { op: `KMS key (${spec}${usage ? `, ${usage}` : ""})`, primitive: prim, keygen: !prim });
      }
      if (ctx.m[3] || spec === "ECC_SECG_P256K1") return usage === "agree" ? { algorithmId: "ecdh", op: `KMS key (${spec})` } : { algorithmId: "ecdsa", op: `KMS key (${spec})` };
      if (ctx.m[4]) return { algorithmId: `ml-dsa-${ctx.m[4]}`, op: `KMS key (${spec})` };
      return { algorithmId: "ecdsa", op: `KMS key (${spec})` };
    },
  }),
  rule({
    id: "cfg.kms.gcp",
    languages: CFG,
    hints: ["RSA_SIGN", "RSA_DECRYPT", "EC_SIGN", "PQ_SIGN", "ML_KEM"],
    pattern: /\b(RSA_SIGN_(?:PKCS1|PSS|RAW_PKCS1)_(\d{4})\w*|RSA_DECRYPT_OAEP_(\d{4})\w*|EC_SIGN_(?:P256|P384|SECP256K1)\w*|PQ_SIGN_ML_DSA_(44|65|87)|PQ_SIGN_SLH_DSA\w*|ML_KEM_(768|1024))\b/g,
    resolve: (ctx): Pick => {
      const m = ctx.m;
      if (m[2]) return rsaPick(int(m[2]), { primitive: "signature", op: `KMS key (${m[1]})` });
      if (m[3]) return rsaPick(int(m[3]), { primitive: "public-key-encryption", op: `KMS key (${m[1]})` });
      if (m[4]) return { algorithmId: `ml-dsa-${m[4]}`, op: `KMS key (${m[1]})` };
      if (m[5]) return { algorithmId: `ml-kem-${m[5]}`, op: `KMS key (${m[1]})` };
      if (/SLH/.test(m[1]!)) return { algorithmId: "slh-dsa", op: `KMS key (${m[1]})` };
      return { algorithmId: "ecdsa", op: `KMS key (${m[1]})` };
    },
  }),
  rule({
    id: "cfg.keyvault.azure",
    languages: CFG,
    hints: ["key_type"],
    pattern: /\bkey_type\s*=\s*"(RSA|RSA-HSM|EC|EC-HSM)"/g,
    fileRequires: /azurerm_key_vault_key/,
    resolve: (ctx): Pick => {
      if (ctx.m[1]!.startsWith("RSA")) return rsaPick(int(ctx.around(300).match(/key_size\s*=\s*(\d+)/)?.[1]), { op: "Key Vault key", keygen: true });
      return { algorithmId: "ecdsa", op: "Key Vault key", keygen: true };
    },
  }),
  rule({
    id: "cfg.terraform.tls_private_key",
    languages: CFG,
    hints: ["tls_private_key"],
    pattern: /\balgorithm\s*=\s*"(RSA|ECDSA|ED25519)"/g,
    fileRequires: /resource\s+"tls_private_key"/,
    resolve: (ctx): Pick => {
      const a = ctx.m[1]!;
      if (a === "RSA") return rsaPick(int(ctx.around(300).match(/rsa_bits\s*=\s*(\d+)/)?.[1]) ?? 2048, { op: "key generation (tls_private_key)", keygen: true });
      if (a === "ECDSA") return { algorithmId: "ecdsa", op: "key generation (tls_private_key)", keygen: true };
      return { algorithmId: "ed25519", op: "key generation (tls_private_key)" };
    },
  }),
  rule({
    id: "cfg.k8s.cert-manager",
    languages: CFG,
    hints: ["algorithm"],
    pattern: /^[ \t]*algorithm\s*:\s*["']?(RSA|ECDSA|Ed25519)["']?\s*$/gim,
    fileRequires: /cert-manager\.io|kind:\s*Certificate\b/,
    resolve: (ctx): Pick => {
      const a = ctx.m[1]!.toUpperCase();
      const size = int(ctx.around(200).match(/\bsize\s*:\s*(\d+)/)?.[1]);
      if (a === "RSA") return { ...rsaPick(size ?? 2048), algorithmId: size !== undefined && size < 2048 ? "rsa-1024" : "x509-rsa-cert", op: "certificate key" };
      if (a === "ECDSA") return { algorithmId: "x509-ec-cert", keyBits: size, op: "certificate key" };
      return { algorithmId: "x509-ed25519-cert", op: "certificate key" };
    },
  }),
  rule({
    id: "cfg.openssl.cipher.name",
    languages: CFG,
    hints: ["-ecb", "des-", "rc4"],
    pattern: /\bopenssl\s+(?:enc\s+)?-?(aes-\d{3}-ecb|des-ede3-cbc|des-cbc|des3|rc4|bf-cbc)\b/gi,
    resolve: (ctx) => cipherPick(ctx.m[1]!),
  }),
];
