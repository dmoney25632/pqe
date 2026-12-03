/**
 * A normal TLS handshake with Node's own TLS stack, for the negotiated version and
 * cipher, certificate validity and the leaf certificate's details.
 */
import { X509Certificate } from "node:crypto";
import { connect, type TLSSocket } from "node:tls";
import type { DomainCheckResult } from "../types";

export interface NodeTlsInfo {
  ok: boolean;
  error?: string;
  version?: string;
  cipher?: string;
  /** Whether the certificate chain validated against Node's CA store for this hostname. */
  authorized?: boolean;
  authorizationError?: string;
  certificate?: NonNullable<DomainCheckResult["certificate"]>;
  /** Key exchange group as reported by Node (only meaningful with OpenSSL >= 3.5). Used for cross-checks only. */
  ephemeralKeyName?: string;
}

export function connectNodeTls(
  ip: string,
  port: number,
  servername: string | undefined,
  timeoutMs: number,
  now: Date = new Date(),
): Promise<NodeTlsInfo> {
  return new Promise((resolve) => {
    let done = false;
    let sock: TLSSocket | undefined;
    const finish = (r: NodeTlsInfo) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      sock?.destroy();
      resolve(r);
    };
    const timer = setTimeout(() => finish({ ok: false, error: `TLS handshake timed out after ${timeoutMs} ms` }), timeoutMs);
    try {
      sock = connect({
        host: ip,
        port,
        ...(servername ? { servername } : {}),
        rejectUnauthorized: false,
        ALPNProtocols: ["h2", "http/1.1"],
      });
    } catch (e) {
      return finish({ ok: false, error: (e as Error).message });
    }
    sock.on("error", (e: NodeJS.ErrnoException) => finish({ ok: false, error: `${e.code ?? "error"}: ${e.message}` }));
    sock.on("secureConnect", () => {
      const s = sock!;
      const info: NodeTlsInfo = { ok: true, authorized: s.authorized };
      if (!s.authorized && s.authorizationError) info.authorizationError = String(s.authorizationError);
      const proto = s.getProtocol();
      if (proto) info.version = proto;
      const c = s.getCipher();
      if (c?.standardName || c?.name) info.cipher = c.standardName ?? c.name;
      const eph = s.getEphemeralKeyInfo();
      if (eph && typeof eph === "object" && "name" in eph && eph.name) info.ephemeralKeyName = String(eph.name);
      try {
        const x = s.getPeerX509Certificate();
        if (x) info.certificate = describeCertificate(x, now);
      } catch {
        /* no certificate details */
      }
      finish(info);
    });
  });
}

export function describeCertificate(x: X509Certificate, now: Date = new Date()): NonNullable<DomainCheckResult["certificate"]> {
  const pk = x.publicKey;
  const d = pk.asymmetricKeyDetails ?? {};
  const t = pk.asymmetricKeyType ?? "unknown";
  const keyType =
    t === "rsa" || t === "rsa-pss" ? "RSA" : t === "ec" ? "EC" : t === "ed25519" ? "Ed25519" : t === "ed448" ? "Ed448" : t === "dsa" ? "DSA" : t.toUpperCase();
  const curve = d.namedCurve ? curveName(d.namedCurve) : undefined;
  const keyBits = d.modulusLength ?? (curve ? curveBits(curve) : t === "ed25519" ? 256 : t === "ed448" ? 456 : undefined);
  const validTo = new Date(x.validTo);
  const sig = signatureAlgorithmOf(x.raw);
  return {
    subject: oneLine(x.subject),
    issuer: oneLine(x.issuer),
    keyType,
    ...(keyBits !== undefined ? { keyBits } : {}),
    ...(curve ? { curve } : {}),
    ...(sig ? { signatureAlgorithm: sig } : {}),
    validFrom: new Date(x.validFrom).toISOString(),
    validTo: validTo.toISOString(),
    daysRemaining: Math.floor((validTo.getTime() - now.getTime()) / 86_400_000),
  };
}

const oneLine = (dn: string) => dn.split("\n").filter(Boolean).join(", ");

function curveName(c: string): string {
  return c === "prime256v1" ? "P-256" : c === "secp384r1" ? "P-384" : c === "secp521r1" ? "P-521" : c;
}
function curveBits(c: string): number | undefined {
  return c === "P-256" ? 256 : c === "P-384" ? 384 : c === "P-521" ? 521 : undefined;
}

/** Signature algorithm OIDs seen on web PKI certificates (plus PQ ones). */
const SIG_OIDS: Record<string, string> = {
  "1.2.840.113549.1.1.5": "sha1WithRSAEncryption",
  "1.2.840.113549.1.1.4": "md5WithRSAEncryption",
  "1.2.840.113549.1.1.11": "sha256WithRSAEncryption",
  "1.2.840.113549.1.1.12": "sha384WithRSAEncryption",
  "1.2.840.113549.1.1.13": "sha512WithRSAEncryption",
  "1.2.840.113549.1.1.10": "RSASSA-PSS",
  "1.2.840.10045.4.1": "ecdsa-with-SHA1",
  "1.2.840.10045.4.3.2": "ecdsa-with-SHA256",
  "1.2.840.10045.4.3.3": "ecdsa-with-SHA384",
  "1.2.840.10045.4.3.4": "ecdsa-with-SHA512",
  "1.3.101.112": "Ed25519",
  "1.3.101.113": "Ed448",
  "2.16.840.1.101.3.4.3.17": "ML-DSA-44",
  "2.16.840.1.101.3.4.3.18": "ML-DSA-65",
  "2.16.840.1.101.3.4.3.19": "ML-DSA-87",
};

/**
 * Read Certificate.signatureAlgorithm from DER (Node's X509Certificate doesn't expose it):
 * Certificate ::= SEQUENCE { tbsCertificate SEQUENCE, signatureAlgorithm SEQUENCE { OID, ... }, signature BIT STRING }
 */
export function signatureAlgorithmOf(der: Uint8Array): string | undefined {
  try {
    const outer = readTlv(der, 0);
    if (outer.tag !== 0x30) return undefined;
    const tbs = readTlv(der, outer.start);
    const alg = readTlv(der, tbs.end);
    if (alg.tag !== 0x30) return undefined;
    const oid = readTlv(der, alg.start);
    if (oid.tag !== 0x06) return undefined;
    const s = decodeOid(der.subarray(oid.start, oid.end));
    return SIG_OIDS[s] ?? s;
  } catch {
    return undefined;
  }
}

function readTlv(b: Uint8Array, off: number): { tag: number; start: number; end: number } {
  const tag = b[off];
  let len = b[off + 1];
  if (tag === undefined || len === undefined) throw new Error("DER overrun");
  let p = off + 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    if (n < 1 || n > 4) throw new Error("DER length");
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + (b[p + i] ?? NaN);
    p += n;
  }
  if (!Number.isFinite(len) || p + len > b.length) throw new Error("DER overrun");
  return { tag, start: p, end: p + len };
}

export function decodeOid(b: Uint8Array): string {
  const first = b[0] ?? 0;
  const parts = [Math.min(2, Math.floor(first / 40)), first - 40 * Math.min(2, Math.floor(first / 40))];
  let v = 0;
  for (let i = 1; i < b.length; i++) {
    const byte = b[i]!;
    v = v * 128 + (byte & 0x7f);
    if (!(byte & 0x80)) {
      parts.push(v);
      v = 0;
    }
  }
  return parts.join(".");
}
