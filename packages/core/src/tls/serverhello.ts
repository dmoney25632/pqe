/**
 * Parser for the server's first flight: a ServerHello, a HelloRetryRequest, or an alert.
 * Pure functions over bytes, so they are easy to test with handcrafted fixtures.
 */

/** SHA-256("HelloRetryRequest"): the fixed ServerHello.random that marks an HRR (RFC 8446 4.1.3). */
export const HRR_RANDOM = Buffer.from("cf21ad74e59a6111be1d8c021e65b891c2a211167abb8c5e079e09e2c8a8339c", "hex");

export const ALERT_NAMES: Record<number, string> = {
  0: "close_notify",
  10: "unexpected_message",
  20: "bad_record_mac",
  22: "record_overflow",
  40: "handshake_failure",
  42: "bad_certificate",
  47: "illegal_parameter",
  50: "decode_error",
  51: "decrypt_error",
  70: "protocol_version",
  71: "insufficient_security",
  80: "internal_error",
  86: "inappropriate_fallback",
  90: "user_canceled",
  109: "missing_extension",
  110: "unsupported_extension",
  112: "unrecognized_name",
  120: "no_application_protocol",
};

export type ServerFlight =
  /** Need more bytes. */
  | { kind: "incomplete" }
  | {
      kind: "server_hello" | "hello_retry_request";
      /** Negotiated version: supported_versions if present, else legacy_version. */
      version: number;
      cipherSuite: number;
      /** Group from key_share (selected_group for HRR). Undefined when the server sent no key_share (TLS <= 1.2). */
      group?: number;
      /** Length of the server's key_exchange bytes (ServerHello only). */
      keyShareLength?: number;
    }
  | { kind: "alert"; level: number; description: number; name: string }
  /** Bytes that are not a sane TLS response (e.g. an HTTP server on that port). */
  | { kind: "garbage"; reason: string };

const CT_ALERT = 21;
const CT_HANDSHAKE = 22;

/**
 * Parse the start of a server's byte stream. Handshake fragments across several
 * records are reassembled until the first handshake message is complete.
 */
export function parseServerFlight(buf: Uint8Array): ServerFlight {
  let off = 0;
  const handshake: Buffer[] = [];
  let hsLen = 0;
  while (true) {
    if (buf.length - off < 5) return { kind: "incomplete" };
    const ct = buf[off]!;
    const major = buf[off + 1]!;
    const len = (buf[off + 3]! << 8) | buf[off + 4]!;
    if (major !== 3 || (ct !== CT_ALERT && ct !== CT_HANDSHAKE && ct !== 20 && ct !== 23)) {
      return { kind: "garbage", reason: `not a TLS record (first bytes ${Buffer.from(buf.subarray(off, off + 5)).toString("hex")})` };
    }
    if (len > 16384 + 2048) return { kind: "garbage", reason: `record too long (${len})` };
    if (buf.length - off - 5 < len) return { kind: "incomplete" };
    const payload = Buffer.from(buf.subarray(off + 5, off + 5 + len));
    off += 5 + len;
    if (ct === CT_ALERT) {
      if (handshake.length > 0) return { kind: "garbage", reason: "alert in the middle of a handshake message" };
      if (payload.length < 2) return { kind: "garbage", reason: "short alert" };
      const description = payload[1]!;
      return { kind: "alert", level: payload[0]!, description, name: ALERT_NAMES[description] ?? `alert_${description}` };
    }
    if (ct !== CT_HANDSHAKE) return { kind: "garbage", reason: `unexpected record type ${ct} before ServerHello` };
    handshake.push(payload);
    hsLen += payload.length;
    if (hsLen >= 4) {
      const hs = Buffer.concat(handshake);
      const msgLen = (hs[1]! << 16) | (hs[2]! << 8) | hs[3]!;
      if (hs.length >= 4 + msgLen) {
        if (hs[0] !== 2) return { kind: "garbage", reason: `first handshake message is type ${hs[0]}, not ServerHello` };
        return parseServerHelloBody(hs.subarray(4, 4 + msgLen));
      }
    }
  }
}

/** Parse a ServerHello body (after the 4-byte handshake header). */
export function parseServerHelloBody(b: Uint8Array): ServerFlight {
  const bad = (reason: string): ServerFlight => ({ kind: "garbage", reason: `malformed ServerHello: ${reason}` });
  let p = 0;
  const need = (n: number) => p + n <= b.length;
  if (!need(2 + 32 + 1)) return bad("too short");
  const legacyVersion = (b[0]! << 8) | b[1]!;
  const random = b.subarray(2, 34);
  p = 34;
  const sidLen = b[p]!;
  p += 1;
  if (!need(sidLen + 3)) return bad("session id");
  p += sidLen;
  const cipherSuite = (b[p]! << 8) | b[p + 1]!;
  p += 3; // cipher + compression
  const isHrr = Buffer.from(random).equals(HRR_RANDOM);
  let version = legacyVersion;
  let group: number | undefined;
  let keyShareLength: number | undefined;
  if (p < b.length) {
    if (!need(2)) return bad("extensions length");
    const extLen = (b[p]! << 8) | b[p + 1]!;
    p += 2;
    if (!need(extLen)) return bad("extensions overrun");
    const end = p + extLen;
    while (p < end) {
      if (p + 4 > end) return bad("extension header");
      const type = (b[p]! << 8) | b[p + 1]!;
      const len = (b[p + 2]! << 8) | b[p + 3]!;
      p += 4;
      if (p + len > end) return bad("extension body");
      const e = b.subarray(p, p + len);
      if (type === 43) {
        if (len !== 2) return bad("supported_versions length");
        version = (e[0]! << 8) | e[1]!;
      } else if (type === 51) {
        if (len < 2) return bad("key_share length");
        group = (e[0]! << 8) | e[1]!;
        if (isHrr) {
          if (len !== 2) return bad("HRR key_share length");
        } else {
          if (len < 4) return bad("key_share entry");
          keyShareLength = (e[2]! << 8) | e[3]!;
          if (4 + keyShareLength !== len) return bad("key_share entry length");
        }
      }
      p += len;
    }
  }
  return {
    kind: isHrr ? "hello_retry_request" : "server_hello",
    version,
    cipherSuite,
    ...(group !== undefined ? { group } : {}),
    ...(keyShareLength !== undefined ? { keyShareLength } : {}),
  };
}

export function versionName(v: number): string {
  switch (v) {
    case 0x0304:
      return "TLSv1.3";
    case 0x0303:
      return "TLSv1.2";
    case 0x0302:
      return "TLSv1.1";
    case 0x0301:
      return "TLSv1";
    case 0x0300:
      return "SSLv3";
    default:
      return `0x${v.toString(16)}`;
  }
}
