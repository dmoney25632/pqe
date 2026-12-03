/**
 * Just enough of the SSH transport protocol (RFC 4253) to read a server's identification string
 * and its first binary packet, SSH_MSG_KEXINIT, which lists every algorithm it supports.
 *
 * Everything here parses untrusted bytes from the network: every length is bounds-checked before
 * use, totals are capped, and the parsers return "incomplete" (wait for more bytes) or an error
 * instead of throwing.
 */

/** Longest identification line allowed by RFC 4253 §4.2, including CR LF. */
export const MAX_IDENT_LINE = 255;
/** Longest "other line" a server may send before its identification string. */
export const MAX_PRE_BANNER_LINE = 1024;
/** How many other lines we accept before the identification string. */
export const MAX_PRE_BANNER_LINES = 50;
/** Largest binary packet we accept (packet_length field). KEXINITs are a few KB; RFC 4253 floor is 35000. */
export const MAX_PACKET_LENGTH = 256 * 1024;
/** Most names per name-list we accept. Real servers offer a few dozen. */
export const MAX_NAMES = 512;

export const SSH_MSG_KEXINIT = 20;

export type IdentResult =
  | { kind: "incomplete" }
  | { kind: "error"; reason: string }
  | {
      kind: "ok";
      /** The identification line without CR LF, control characters replaced. */
      line: string;
      /** "2.0", "1.99" or "1.5". */
      protoVersion: string;
      /** softwareversion plus comments, e.g. "OpenSSH_9.6p1 Ubuntu-3ubuntu13". */
      software: string;
      /** Number of other lines the server sent first. */
      preambleLines: number;
      /** Offset of the first byte after the identification line. */
      end: number;
    };

/** Replace control and other unsafe characters with U+FFFD (the banner is printed and sent to agents). */
export function cleanText(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, "\uFFFD");
}

/**
 * Find the server's identification string ("SSH-protoversion-softwareversion SP comments CR LF").
 * The server MAY send other lines first (RFC 4253 §4.2); they must not start with "SSH-".
 * LF alone is accepted as a line end, like OpenSSH does.
 */
export function parseIdentification(buf: Buffer): IdentResult {
  let pos = 0;
  let lines = 0;
  for (;;) {
    const nl = buf.indexOf(0x0a, pos);
    const startsSsh = buf.length - pos >= 4 && buf.toString("latin1", pos, pos + 4) === "SSH-";
    const limit = startsSsh ? MAX_IDENT_LINE : MAX_PRE_BANNER_LINE;
    // A peer that isn't SSH (HTTP, TLS) often sends a short reply and waits: catch obvious cases early.
    if (lines === 0 && buf.length - pos >= 4 && /^(HTTP\/|<!DO|<htm|\x15\x03|\x16\x03)/i.test(buf.toString("latin1", pos, pos + 5))) {
      return { kind: "error", reason: "the server didn't answer like an SSH server" };
    }
    if (nl < 0) {
      if (buf.length - pos > limit) {
        return { kind: "error", reason: startsSsh ? "identification line is too long" : "the server didn't answer like an SSH server (no identification line)" };
      }
      return { kind: "incomplete" };
    }
    if (nl + 1 - pos > limit) {
      return { kind: "error", reason: startsSsh ? "identification line is too long" : "the server didn't answer like an SSH server (no identification line)" };
    }
    let raw = buf.toString("latin1", pos, nl);
    if (raw.endsWith("\r")) raw = raw.slice(0, -1);
    if (startsSsh) {
      if (raw.includes("\0")) return { kind: "error", reason: "identification line contains a NUL byte" };
      const m = /^SSH-([0-9.]+)-([^\s]*)(?: (.*))?$/.exec(raw);
      if (!m || !m[2]) return { kind: "error", reason: "malformed identification line" };
      const protoVersion = m[1]!;
      const software = cleanText(m[3] ? `${m[2]} ${m[3]}` : m[2]);
      return { kind: "ok", line: cleanText(raw), protoVersion, software, preambleLines: lines, end: nl + 1 };
    }
    lines++;
    if (lines > MAX_PRE_BANNER_LINES) return { kind: "error", reason: "the server didn't answer like an SSH server (too many lines before an identification string)" };
    pos = nl + 1;
  }
}

export interface KexInit {
  cookie: Buffer;
  kexAlgorithms: string[];
  serverHostKeyAlgorithms: string[];
  encryptionClientToServer: string[];
  encryptionServerToClient: string[];
  macClientToServer: string[];
  macServerToClient: string[];
  compressionClientToServer: string[];
  compressionServerToClient: string[];
  languagesClientToServer: string[];
  languagesServerToClient: string[];
  firstKexPacketFollows: boolean;
}

export type PacketResult =
  | { kind: "incomplete" }
  | { kind: "error"; reason: string }
  | { kind: "ok"; payload: Buffer; end: number };

/**
 * Read one unencrypted binary packet at `offset`:
 *   uint32 packet_length, byte padding_length, byte[n1] payload, byte[n2] padding  (no MAC before NEWKEYS)
 */
export function parsePacket(buf: Buffer, offset = 0, maxLength = MAX_PACKET_LENGTH): PacketResult {
  if (offset < 0 || offset > buf.length) return { kind: "error", reason: "bad offset" };
  if (buf.length - offset < 5) return { kind: "incomplete" };
  const packetLength = buf.readUInt32BE(offset);
  if (packetLength > maxLength) return { kind: "error", reason: `packet too large (${packetLength} bytes)` };
  const paddingLength = buf[offset + 4]!;
  // padding_length counts inside packet_length together with its own byte and the payload.
  if (packetLength < 1 + paddingLength + 1) return { kind: "error", reason: "malformed packet (bad padding length)" };
  if (buf.length - offset - 4 < packetLength) return { kind: "incomplete" };
  const payloadLength = packetLength - paddingLength - 1;
  const start = offset + 5;
  return { kind: "ok", payload: buf.subarray(start, start + payloadLength), end: offset + 4 + packetLength };
}

class Reader {
  pos = 0;
  constructor(private readonly b: Buffer) {}
  need(n: number): void {
    if (n < 0 || this.b.length - this.pos < n) throw new RangeError("truncated");
  }
  byte(): number {
    this.need(1);
    return this.b[this.pos++]!;
  }
  bytes(n: number): Buffer {
    this.need(n);
    const out = this.b.subarray(this.pos, this.pos + n);
    this.pos += n;
    return out;
  }
  uint32(): number {
    this.need(4);
    const v = this.b.readUInt32BE(this.pos);
    this.pos += 4;
    return v;
  }
  nameList(): string[] {
    const len = this.uint32();
    const raw = this.bytes(len);
    if (len === 0) return [];
    const s = raw.toString("latin1");
    const names = s.split(",");
    if (names.length > MAX_NAMES) throw new SyntaxError("too many algorithm names");
    for (const n of names) {
      // RFC 4251 §5 / 4250: non-empty printable US-ASCII without commas or whitespace, at most 64 characters.
      if (!/^[\x21-\x2b\x2d-\x7e]{1,64}$/.test(n)) throw new SyntaxError("invalid algorithm name");
    }
    return names;
  }
}

export type KexInitResult = { kind: "error"; reason: string } | { kind: "ok"; kexinit: KexInit };

/** Decode an SSH_MSG_KEXINIT payload (RFC 4253 §7.1). */
export function parseKexInitPayload(payload: Buffer): KexInitResult {
  try {
    const r = new Reader(payload);
    const type = r.byte();
    if (type !== SSH_MSG_KEXINIT) return { kind: "error", reason: `expected KEXINIT (message 20), got message ${type}` };
    const cookie = Buffer.from(r.bytes(16));
    const lists = Array.from({ length: 10 }, () => r.nameList());
    const firstKexPacketFollows = r.byte() !== 0;
    r.uint32(); // reserved
    const [kex, hostKey, encC2s, encS2c, macC2s, macS2c, compC2s, compS2c, langC2s, langS2c] = lists as [
      string[], string[], string[], string[], string[], string[], string[], string[], string[], string[],
    ];
    return {
      kind: "ok",
      kexinit: {
        cookie,
        kexAlgorithms: kex,
        serverHostKeyAlgorithms: hostKey,
        encryptionClientToServer: encC2s,
        encryptionServerToClient: encS2c,
        macClientToServer: macC2s,
        macServerToClient: macS2c,
        compressionClientToServer: compC2s,
        compressionServerToClient: compS2c,
        languagesClientToServer: langC2s,
        languagesServerToClient: langS2c,
        firstKexPacketFollows,
      },
    };
  } catch (e) {
    if (e instanceof RangeError) return { kind: "error", reason: "truncated KEXINIT" };
    if (e instanceof SyntaxError) return { kind: "error", reason: `malformed KEXINIT (${e.message})` };
    throw e;
  }
}

export type ServerHelloResult =
  | { kind: "incomplete" }
  | { kind: "error"; reason: string; ident?: Extract<IdentResult, { kind: "ok" }> }
  | { kind: "ok"; ident: Extract<IdentResult, { kind: "ok" }>; kexinit: KexInit };

/** Everything the server sends first: identification string, then the KEXINIT packet. */
export function parseServerHello(buf: Buffer): ServerHelloResult {
  const ident = parseIdentification(buf);
  if (ident.kind !== "ok") return ident;
  if (ident.protoVersion !== "2.0" && ident.protoVersion !== "1.99") {
    return { kind: "error", reason: `the server only speaks SSH protocol ${ident.protoVersion}, which is obsolete and insecure`, ident };
  }
  const pkt = parsePacket(buf, ident.end);
  if (pkt.kind === "incomplete") return pkt;
  if (pkt.kind === "error") return { ...pkt, ident };
  const k = parseKexInitPayload(pkt.payload);
  if (k.kind === "error") return { ...k, ident };
  return { kind: "ok", ident, kexinit: k.kexinit };
}

/** Build a KEXINIT packet (used by tests and fake servers). */
export function buildKexInitPacket(lists: Partial<Omit<KexInit, "cookie" | "firstKexPacketFollows">> = {}, padding = 4): Buffer {
  const order: (keyof Omit<KexInit, "cookie" | "firstKexPacketFollows">)[] = [
    "kexAlgorithms", "serverHostKeyAlgorithms", "encryptionClientToServer", "encryptionServerToClient",
    "macClientToServer", "macServerToClient", "compressionClientToServer", "compressionServerToClient",
    "languagesClientToServer", "languagesServerToClient",
  ];
  const parts: Buffer[] = [Buffer.from([SSH_MSG_KEXINIT]), Buffer.alloc(16, 0xab)];
  for (const k of order) {
    const s = Buffer.from((lists[k] ?? (k.startsWith("compression") ? ["none"] : [])).join(","), "latin1");
    const len = Buffer.alloc(4);
    len.writeUInt32BE(s.length);
    parts.push(len, s);
  }
  parts.push(Buffer.from([0]), Buffer.alloc(4));
  const payload = Buffer.concat(parts);
  const head = Buffer.alloc(5);
  head.writeUInt32BE(1 + payload.length + padding);
  head[4] = padding;
  return Buffer.concat([head, payload, Buffer.alloc(padding)]);
}
