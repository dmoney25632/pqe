/**
 * Hand-built TLS ClientHello messages.
 *
 * We only ever send the first flight and read the server's first record(s), so
 * we never need a full TLS stack. That lets us offer groups (ML-KEM hybrids) that
 * the local OpenSSL may not support, and lets us offer *only* one group to test it.
 */
import { randomBytes } from "node:crypto";
import { isIP } from "node:net";

export const EXT = {
  server_name: 0,
  status_request: 5,
  supported_groups: 10,
  ec_point_formats: 11,
  signature_algorithms: 13,
  alpn: 16,
  signed_certificate_timestamp: 18,
  extended_master_secret: 23,
  session_ticket: 35,
  supported_versions: 43,
  psk_key_exchange_modes: 45,
  key_share: 51,
  renegotiation_info: 0xff01,
} as const;

/** TLS 1.3 suites first, then the TLS 1.2 ECDHE AEAD suites browsers offer, then legacy fallbacks (like Chrome). */
export const MODERN_CIPHERS = [
  0x1301, 0x1302, 0x1303, 0xc02b, 0xc02f, 0xc02c, 0xc030, 0xcca9, 0xcca8, 0xc013, 0xc014, 0x009c, 0x009d, 0x002f,
  0x0035,
];

/** Suites a TLS 1.0/1.1 client would offer. */
export const LEGACY_CIPHERS = [0xc00a, 0xc009, 0xc014, 0xc013, 0x0035, 0x002f, 0x000a];

/** Chrome's signature_algorithms list. */
export const SIGNATURE_ALGORITHMS = [0x0403, 0x0804, 0x0401, 0x0503, 0x0805, 0x0501, 0x0806, 0x0601];

export interface KeyShareEntry {
  group: number;
  keyExchange: Uint8Array;
}

export interface ClientHelloOptions {
  /** Hostname for SNI. Omitted from the hello when it is an IP address (SNI must not carry IPs). */
  serverName?: string;
  /** supported_groups, in preference order. */
  groups: number[];
  /** key_share entries (TLS 1.3 only). Each group must also be in `groups`. */
  keyShares: KeyShareEntry[];
  /**
   * "tls13": a modern hello (legacy_version 1.2, supported_versions [1.3, 1.2], key_share...).
   * "legacy": a TLS 1.1-max hello with no TLS 1.3 extensions, to see if the server still speaks 1.0/1.1.
   */
  mode?: "tls13" | "legacy";
  /** For deterministic tests. */
  random?: Uint8Array;
  sessionId?: Uint8Array;
}

const u8 = (n: number) => Buffer.from([n & 0xff]);
const u16 = (n: number) => Buffer.from([(n >> 8) & 0xff, n & 0xff]);
const u24 = (n: number) => Buffer.from([(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]);
const vec8 = (b: Uint8Array) => Buffer.concat([u8(b.length), b]);
const vec16 = (b: Uint8Array) => Buffer.concat([u16(b.length), b]);
const list16 = (xs: number[]) => vec16(Buffer.concat(xs.map(u16)));
const ext = (type: number, body: Uint8Array) => Buffer.concat([u16(type), vec16(body)]);

/** Maximum TLS plaintext record payload. We keep the whole hello in one record. */
export const MAX_RECORD = 16384;

export function buildClientHello(opts: ClientHelloOptions): Buffer {
  const mode = opts.mode ?? "tls13";
  const random = opts.random ?? randomBytes(32);
  const sessionId = opts.sessionId ?? (mode === "tls13" ? randomBytes(32) : new Uint8Array(0));
  if (random.length !== 32) throw new Error("random must be 32 bytes");
  for (const ks of opts.keyShares) {
    if (!opts.groups.includes(ks.group)) throw new Error(`key share for group not in supported_groups: ${ks.group}`);
  }

  const exts: Buffer[] = [];
  if (opts.serverName && isIP(opts.serverName) === 0) {
    const name = Buffer.from(opts.serverName, "ascii");
    // ServerNameList { NameType host_name(0), HostName<1..2^16-1> }
    exts.push(ext(EXT.server_name, vec16(Buffer.concat([u8(0), vec16(name)]))));
  }
  exts.push(ext(EXT.extended_master_secret, new Uint8Array(0)));
  exts.push(ext(EXT.renegotiation_info, vec8(new Uint8Array(0))));
  exts.push(ext(EXT.supported_groups, list16(opts.groups)));
  exts.push(ext(EXT.ec_point_formats, vec8(new Uint8Array([0])))); // uncompressed
  exts.push(ext(EXT.session_ticket, new Uint8Array(0)));
  const alpn = mode === "tls13" ? ["h2", "http/1.1"] : ["http/1.1"];
  exts.push(ext(EXT.alpn, vec16(Buffer.concat(alpn.map((p) => vec8(Buffer.from(p, "ascii")))))));
  // status_request: OCSP(1), empty responder_id_list, empty request_extensions
  exts.push(ext(EXT.status_request, Buffer.from([1, 0, 0, 0, 0])));
  exts.push(ext(EXT.signature_algorithms, list16(SIGNATURE_ALGORITHMS)));
  if (mode === "tls13") {
    exts.push(ext(EXT.signed_certificate_timestamp, new Uint8Array(0)));
    const shares = Buffer.concat(opts.keyShares.map((k) => Buffer.concat([u16(k.group), vec16(k.keyExchange)])));
    exts.push(ext(EXT.key_share, vec16(shares)));
    exts.push(ext(EXT.psk_key_exchange_modes, vec8(new Uint8Array([1])))); // psk_dhe_ke
    exts.push(ext(EXT.supported_versions, vec8(Buffer.concat([u16(0x0304), u16(0x0303)]))));
  }

  const ciphers = mode === "tls13" ? MODERN_CIPHERS : LEGACY_CIPHERS;
  const body = Buffer.concat([
    u16(mode === "tls13" ? 0x0303 : 0x0302), // legacy_version (TLS 1.2), or TLS 1.1 as the legacy probe's max
    random,
    vec8(sessionId),
    list16(ciphers),
    vec8(new Uint8Array([0])), // compression: null only
    vec16(Buffer.concat(exts)),
  ]);
  const handshake = Buffer.concat([u8(1), u24(body.length), body]); // ClientHello = 1
  if (handshake.length > MAX_RECORD) throw new Error(`ClientHello too large for one record: ${handshake.length}`);
  // Record header: handshake(22), legacy_record_version 0x0301 (as all real clients send)
  return Buffer.concat([u8(22), u16(0x0301), u16(handshake.length), handshake]);
}
