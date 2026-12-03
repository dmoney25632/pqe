/**
 * Key material: PEM blocks (private keys, public keys, certificates), OpenSSH and OpenPGP keys.
 * Keys are parsed with node:crypto where possible to report type and size.
 * Nothing from the key body is ever put into a finding: the snippet is the header line only.
 */
import { X509Certificate, createPrivateKey, createPublicKey, type KeyObject } from "node:crypto";
import type { Pick } from "./types";

export interface KeyHit {
  ruleId: string;
  pick: Pick;
  index: number;
  /** The header line to show instead of the source line. */
  snippet: string;
}

const HEADER = /-----BEGIN ([A-Z0-9 ]+)-----/g;
const OID = {
  rsa: "2a864886f70d010101",
  rsaPss: "2a864886f70d01010a",
  ec: "2a8648ce3d0201",
  ed25519: "2b6570",
  ed448: "2b6571",
  x25519: "2b656e",
  x448: "2b656f",
  dsa: "2a8648ce380401",
  mlDsa: "60864801650304031", // 2.16.840.1.101.3.4.3.17-19 (prefix)
  slhDsa: "60864801650304031", // shares the prefix; disambiguated below
  mlKem: "60864801650304040", // 2.16.840.1.101.3.4.4.1-3 (prefix)
  md5WithRsa: "2a864886f70d010104",
  sha1WithRsa: "2a864886f70d010105",
  ecdsaWithSha1: "2a8648ce3d0401",
};

function keyPick(k: KeyObject, isPrivate: boolean, cert: boolean): Pick | null {
  const t: string = k.asymmetricKeyType ?? "";
  const d = (k.asymmetricKeyDetails ?? {}) as { modulusLength?: number; namedCurve?: string };
  const base: Partial<Pick> = { primitive: cert ? "certificate" : "key-material", publicMaterial: !isPrivate, op: cert ? "certificate" : isPrivate ? "private key" : "public key" };
  if (t === "rsa" || t === "rsa-pss") {
    const bits = d.modulusLength;
    if (bits !== undefined && bits < 2048) return { ...base, algorithmId: "rsa-1024", keyBits: bits };
    return { ...base, algorithmId: cert ? "x509-rsa-cert" : "rsa", keyBits: bits };
  }
  if (t === "ec") return { ...base, algorithmId: cert ? "x509-ec-cert" : "ecdsa", detail: d.namedCurve ? `curve ${d.namedCurve}` : undefined };
  if (t === "ed25519") return { ...base, algorithmId: cert ? "x509-ed25519-cert" : "ed25519" };
  if (t === "ed448") return { ...base, algorithmId: "ed448" };
  if (t === "x25519") return { ...base, algorithmId: "x25519" };
  if (t === "x448") return { ...base, algorithmId: "x448" };
  if (t === "dsa") return { ...base, algorithmId: "dsa" };
  if (t === "dh") return { ...base, algorithmId: "dh" };
  const pq = t.match(/^ml-(kem|dsa)-(\d+)$/);
  if (pq) return { ...base, algorithmId: cert ? "x509-pq-cert" : `ml-${pq[1]}-${pq[2]}` };
  if (/^slh-dsa/.test(t)) return { ...base, algorithmId: cert ? "x509-pq-cert" : "slh-dsa" };
  return null;
}

function oidPick(der: Buffer, isPrivate: boolean, cert: boolean): Pick | null {
  const hex = der.toString("hex");
  const base: Partial<Pick> = { primitive: cert ? "certificate" : "key-material", publicMaterial: !isPrivate, op: cert ? "certificate" : isPrivate ? "private key" : "public key", confidence: "medium" };
  const kem = hex.match(/0609608648016503040401?(0[1-3])/);
  if (kem) return { ...base, algorithmId: `ml-kem-${({ "01": "512", "02": "768", "03": "1024" } as Record<string, string>)[kem[1]!]}` };
  const dsa = hex.match(/060960864801650304031([1-3])/);
  if (dsa) return { ...base, algorithmId: cert ? "x509-pq-cert" : `ml-dsa-${({ "1": "44", "2": "65", "3": "87" } as Record<string, string>)[dsa[1]!]}` };
  if (/06096086480165030403(1[4-9a-f]|2[0-9a-f])/.test(hex)) return { ...base, algorithmId: cert ? "x509-pq-cert" : "slh-dsa" };
  if (hex.includes(OID.rsa) || hex.includes(OID.rsaPss)) return { ...base, algorithmId: cert ? "x509-rsa-cert" : "rsa" };
  if (hex.includes(OID.ec)) return { ...base, algorithmId: cert ? "x509-ec-cert" : "ecdsa" };
  if (hex.includes("0603" + OID.ed25519)) return { ...base, algorithmId: cert ? "x509-ed25519-cert" : "ed25519" };
  if (hex.includes("0603" + OID.x25519)) return { ...base, algorithmId: "x25519" };
  if (hex.includes("0603" + OID.ed448)) return { ...base, algorithmId: "ed448" };
  if (hex.includes(OID.dsa)) return { ...base, algorithmId: "dsa" };
  return null;
}

/** Clean a PEM body that may be embedded in source (quotes, "\n" escapes, string concatenation). */
function cleanBody(s: string): string {
  return s
    .replace(/\\r|\\n/g, "\n")
    .split("\n")
    // Strip string-literal punctuation ("...\n" + "...") but never a "+" that belongs to the base64 itself.
    .map((l) => l.replace(/^\s*(?:\+\s*(?=["'`]))?["'`]?/, "").replace(/(?:["'`]\s*[+,;)]*|\s+[+,;)]+)?\s*$/, ""))
    .filter((l) => l && !/^[\w-]+:\s/.test(l))
    .join("");
}

function looksLikeBody(after: string): boolean {
  const sample = after.slice(0, 400).replace(/\\[rn]/g, "").replace(/^[\w-]+:[^\n]*\n/gm, "").replace(/[\s"'`+,]/g, "");
  return /^[A-Za-z0-9+/=]{40,}/.test(sample);
}

export function detectPem(raw: string): KeyHit[] {
  const out: KeyHit[] = [];
  HEADER.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = HEADER.exec(raw))) {
    const label = m[1]!;
    const bodyStart = m.index + m[0].length;
    if (!looksLikeBody(raw.slice(bodyStart))) continue;
    const endIdx = raw.indexOf(`-----END ${label}-----`, bodyStart);
    const body = cleanBody(raw.slice(bodyStart, endIdx < 0 ? Math.min(raw.length, bodyStart + 20000) : endIdx));
    const pem = `-----BEGIN ${label}-----\n${(body.match(/.{1,64}/g) ?? []).join("\n")}\n-----END ${label}-----\n`;
    let der: Buffer | undefined;
    try { der = Buffer.from(body, "base64"); } catch { der = undefined; }
    const snippet = m[0];
    const push = (p: Pick | null, ruleId: string, extra: Pick[] = []) => {
      if (p) out.push({ ruleId, pick: p, index: m!.index, snippet });
      for (const e of extra) out.push({ ruleId, pick: e, index: m!.index, snippet });
    };

    if (label === "CERTIFICATE" || label === "TRUSTED CERTIFICATE" || label === "X509 CERTIFICATE") {
      let pick: Pick | null = null;
      const extra: Pick[] = [];
      try {
        const cert = new X509Certificate(pem);
        pick = keyPick(cert.publicKey, false, true);
        if (pick) {
          const cn = cert.subject.split("\n").find((l) => l.startsWith("CN="));
          pick.detail = [pick.detail, cn, `expires ${new Date(cert.validTo).toISOString().slice(0, 10)}`].filter(Boolean).join(", ");
        }
      } catch {
        pick = null;
      }
      if (!pick && der) pick = oidPick(der, false, true);
      if (der) {
        const hex = der.toString("hex");
        if (hex.includes(OID.sha1WithRsa) || hex.includes(OID.ecdsaWithSha1)) extra.push({ algorithmId: "sha1", op: "certificate signature hash", detail: "certificate signed with SHA-1", primitive: "hash" });
        if (hex.includes(OID.md5WithRsa)) extra.push({ algorithmId: "md5", op: "certificate signature hash", detail: "certificate signed with MD5", primitive: "hash" });
      }
      push(pick ?? { algorithmId: "x509-rsa-cert", primitive: "certificate", publicMaterial: true, op: "certificate", confidence: "low" }, "key.pem.certificate", extra);
      continue;
    }
    if (label === "CERTIFICATE REQUEST" || label === "NEW CERTIFICATE REQUEST") {
      push(der ? oidPick(der, false, false) : null, "key.pem.csr");
      continue;
    }
    if (label === "OPENSSH PRIVATE KEY") {
      push(der ? opensshPick(der) : null, "key.pem.openssh");
      continue;
    }
    if (label === "PGP PRIVATE KEY BLOCK" || label === "PGP PUBLIC KEY BLOCK") {
      const isPrivate = label.includes("PRIVATE");
      const p = der ? pgpPick(der) : null;
      push({ ...(p ?? { algorithmId: "pgp-rsa", confidence: "low" }), primitive: p?.primitive ?? "key-material", publicMaterial: !isPrivate, op: isPrivate ? "OpenPGP private key" : "OpenPGP public key" }, "key.pem.pgp");
      continue;
    }
    if (label === "DH PARAMETERS" || label === "X9.42 DH PARAMETERS") {
      push({ algorithmId: "dh", primitive: "key-exchange", op: "parameters", publicMaterial: true }, "key.pem.dhparams");
      continue;
    }
    const isPrivate = /PRIVATE KEY$/.test(label);
    const isPublic = /PUBLIC KEY$/.test(label);
    if (!isPrivate && !isPublic) continue;
    let pick: Pick | null = null;
    if (!/ENCRYPTED/.test(label)) {
      try {
        const k = isPrivate ? createPrivateKey(pem) : createPublicKey(pem);
        pick = keyPick(k, isPrivate, false);
      } catch { /* fall through */ }
    }
    if (!pick && der && !/ENCRYPTED/.test(label)) pick = oidPick(der, isPrivate, false);
    if (!pick) {
      const prefix = label.split(" ")[0];
      const fromLabel: Record<string, string> = { RSA: "rsa", EC: "ecdsa", DSA: "dsa" };
      const id = fromLabel[prefix!];
      if (id) pick = { algorithmId: id, primitive: "key-material", publicMaterial: !isPrivate, op: isPrivate ? "private key" : "public key", confidence: "medium" };
    }
    if (pick && isPrivate) pick.detail = [pick.detail, "private key committed to the repository"].filter(Boolean).join("; ");
    push(pick, isPrivate ? "key.pem.private" : "key.pem.public");
  }
  return out;
}

function readString(buf: Buffer, off: number): [Buffer, number] {
  const len = buf.readUInt32BE(off);
  return [buf.subarray(off + 4, off + 4 + len), off + 4 + len];
}

function sshTypePick(type: string, blob?: Buffer): Pick | null {
  if (type === "ssh-rsa") {
    let bits: number | undefined;
    if (blob) {
      try {
        let off = 0;
        [, off] = readString(blob, off); // type
        [, off] = readString(blob, off); // e
        const [n] = readString(blob, off);
        let i = 0;
        while (i < n.length && n[i] === 0) i++;
        bits = (n.length - i) * 8 - (n[i] ? Math.clz32(n[i]!) - 24 : 0);
      } catch { /* ignore */ }
    }
    if (bits !== undefined && bits < 2048) return { algorithmId: "rsa-1024", keyBits: bits, primitive: "key-material" };
    return { algorithmId: "ssh-rsa", keyBits: bits };
  }
  if (type === "ssh-dss") return { algorithmId: "dsa" };
  if (/ecdsa-sha2/.test(type)) return { algorithmId: "ssh-ecdsa", detail: type };
  if (/ed25519/.test(type)) return { algorithmId: "ssh-ed25519" };
  if (/mldsa|ml-dsa/i.test(type)) return { algorithmId: "ml-dsa-65" };
  return null;
}

function opensshPick(der: Buffer): Pick | null {
  try {
    const magic = "openssh-key-v1\0";
    if (der.subarray(0, magic.length).toString("latin1") !== magic) return null;
    let off = magic.length;
    [, off] = readString(der, off); // cipher
    [, off] = readString(der, off); // kdf
    [, off] = readString(der, off); // kdf options
    off += 4; // number of keys
    const [pub] = readString(der, off);
    const [type] = readString(pub, 0);
    const p = sshTypePick(type.toString("latin1"), pub);
    return p ? { ...p, primitive: "key-material", op: "OpenSSH private key", detail: [p.detail, "private key committed to the repository"].filter(Boolean).join("; ") } : null;
  } catch {
    return null;
  }
}

function pgpPick(der: Buffer): Pick | null {
  try {
    const b = der[0]!;
    if (!(b & 0x80)) return null;
    let off = 1;
    let tag: number;
    if (b & 0x40) {
      tag = b & 0x3f;
      const l = der[off]!;
      off += l < 192 ? 1 : l < 224 ? 2 : 5;
    } else {
      tag = (b >> 2) & 0xf;
      const lt = b & 3;
      off += lt === 0 ? 1 : lt === 1 ? 2 : lt === 2 ? 4 : 0;
    }
    if (tag !== 5 && tag !== 6) return null;
    const version = der[off]!;
    off += 1 + 4; // version + creation time
    if (version === 3) off += 2;
    if (version === 6) off += 4; // key material length
    const algo = der[off]!;
    off += 1;
    if (algo === 1 || algo === 2 || algo === 3) {
      const bits = der.readUInt16BE(off);
      return bits < 2048 ? { algorithmId: "rsa-1024", keyBits: bits } : { algorithmId: "pgp-rsa", keyBits: bits };
    }
    const map: Record<number, Pick> = {
      16: { algorithmId: "elgamal" }, 20: { algorithmId: "elgamal" }, 17: { algorithmId: "dsa" },
      18: { algorithmId: "ecdh" }, 19: { algorithmId: "ecdsa" }, 22: { algorithmId: "ed25519" },
      25: { algorithmId: "x25519" }, 26: { algorithmId: "x448" }, 27: { algorithmId: "ed25519" }, 28: { algorithmId: "ed448" },
      30: { algorithmId: "ml-dsa-65" }, 31: { algorithmId: "ml-dsa-87" }, 32: { algorithmId: "slh-dsa" }, 33: { algorithmId: "slh-dsa" }, 34: { algorithmId: "slh-dsa" },
      35: { algorithmId: "ml-kem-768" }, 36: { algorithmId: "ml-kem-1024" },
    };
    return map[algo] ?? null;
  } catch {
    return null;
  }
}

const SSH_PUB = /(?:^|[\s,])(ssh-rsa|ssh-dss|ecdsa-sha2-nistp(?:256|384|521)|ssh-ed25519|sk-ssh-ed25519@openssh\.com|sk-ecdsa-sha2-nistp256@openssh\.com) (AAAA[0-9A-Za-z+/]+=*)/g;

/** OpenSSH public keys (authorized_keys, known_hosts, *.pub): one finding per key type per file. */
export function detectSshPublicKeys(raw: string): KeyHit[] {
  const seen = new Set<string>();
  const out: KeyHit[] = [];
  SSH_PUB.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = SSH_PUB.exec(raw))) {
    let blob: Buffer | undefined;
    try { blob = Buffer.from(m[2]!, "base64"); } catch { blob = undefined; }
    const p = sshTypePick(m[1]!, blob);
    if (!p) continue;
    const key = `${p.algorithmId}:${p.keyBits ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const idx = m.index + m[0].indexOf(m[1]!);
    out.push({ ruleId: "key.ssh.public", pick: { ...p, primitive: p.primitive ?? "key-material", publicMaterial: true, op: "SSH public key" }, index: idx, snippet: m[1]! + " AAAA..." });
  }
  return out;
}
