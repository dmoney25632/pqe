import { describe, expect, it } from "vitest";
import { buildClientHello, EXT, LEGACY_CIPHERS, MODERN_CIPHERS, SIGNATURE_ALGORITHMS } from "../../src/tls/clienthello";
import { makeKeyShare } from "../../src/tls/groups";
import { ml_kem768 } from "@noble/post-quantum/ml-kem.js";

/** Minimal ClientHello parser for assertions. */
function parseHello(buf: Buffer) {
  expect(buf[0]).toBe(22);
  expect(buf.readUInt16BE(1)).toBe(0x0301);
  const recLen = buf.readUInt16BE(3);
  expect(recLen).toBe(buf.length - 5);
  expect(buf[5]).toBe(1);
  const hsLen = (buf[6]! << 16) | (buf[7]! << 8) | buf[8]!;
  expect(hsLen).toBe(recLen - 4);
  let p = 9;
  const legacyVersion = buf.readUInt16BE(p);
  p += 2;
  const random = buf.subarray(p, p + 32);
  p += 32;
  const sidLen = buf[p]!;
  p += 1 + sidLen;
  const csLen = buf.readUInt16BE(p);
  p += 2;
  const ciphers: number[] = [];
  for (let i = 0; i < csLen; i += 2) ciphers.push(buf.readUInt16BE(p + i));
  p += csLen;
  const compLen = buf[p]!;
  expect([...buf.subarray(p + 1, p + 1 + compLen)]).toEqual([0]);
  p += 1 + compLen;
  const extLen = buf.readUInt16BE(p);
  p += 2;
  expect(p + extLen).toBe(buf.length);
  const exts = new Map<number, Buffer>();
  const order: number[] = [];
  while (p < buf.length) {
    const t = buf.readUInt16BE(p);
    const l = buf.readUInt16BE(p + 2);
    expect(exts.has(t)).toBe(false);
    exts.set(t, buf.subarray(p + 4, p + 4 + l));
    order.push(t);
    p += 4 + l;
  }
  expect(p).toBe(buf.length);
  return { legacyVersion, random, sidLen, ciphers, exts, order };
}

describe("buildClientHello", () => {
  const random = Buffer.alloc(32, 0x11);
  const sessionId = Buffer.alloc(32, 0x22);

  it("encodes a well-formed TLS 1.3 hello with all extensions", () => {
    const share = Buffer.alloc(32, 0x33);
    const hello = buildClientHello({ serverName: "example.com", groups: [0x001d, 0x0017], keyShares: [{ group: 0x001d, keyExchange: share }], random, sessionId });
    const h = parseHello(hello);
    expect(h.legacyVersion).toBe(0x0303);
    expect(Buffer.from(h.random).equals(random)).toBe(true);
    expect(h.sidLen).toBe(32);
    expect(h.ciphers).toEqual(MODERN_CIPHERS);

    // SNI: list_len(2) type(1) name_len(2) name
    const sni = h.exts.get(EXT.server_name)!;
    expect(sni.readUInt16BE(0)).toBe(sni.length - 2);
    expect(sni[2]).toBe(0);
    expect(sni.readUInt16BE(3)).toBe(11);
    expect(sni.subarray(5).toString()).toBe("example.com");

    const groups = h.exts.get(EXT.supported_groups)!;
    expect([...groups]).toEqual([0, 4, 0x00, 0x1d, 0x00, 0x17]);

    const sv = h.exts.get(EXT.supported_versions)!;
    expect([...sv]).toEqual([4, 0x03, 0x04, 0x03, 0x03]);

    const ks = h.exts.get(EXT.key_share)!;
    expect(ks.readUInt16BE(0)).toBe(ks.length - 2);
    expect(ks.readUInt16BE(2)).toBe(0x001d);
    expect(ks.readUInt16BE(4)).toBe(32);
    expect(ks.subarray(6).equals(share)).toBe(true);

    const sig = h.exts.get(EXT.signature_algorithms)!;
    expect(sig.readUInt16BE(0)).toBe(SIGNATURE_ALGORITHMS.length * 2);
    expect([...h.exts.get(EXT.psk_key_exchange_modes)!]).toEqual([1, 1]);
    const alpn = h.exts.get(EXT.alpn)!;
    expect(alpn.subarray(2).toString("latin1")).toBe("\x02h2\x08http/1.1");
    expect([...h.exts.get(EXT.renegotiation_info)!]).toEqual([0]);
  });

  it("omits SNI for IP literals", () => {
    const h = parseHello(buildClientHello({ serverName: "1.1.1.1", groups: [0x1d], keyShares: [] }));
    expect(h.exts.has(EXT.server_name)).toBe(false);
    const h6 = parseHello(buildClientHello({ serverName: "2606:4700::1111", groups: [0x1d], keyShares: [] }));
    expect(h6.exts.has(EXT.server_name)).toBe(false);
  });

  it("carries a valid 1216-byte X25519MLKEM768 share (ML-KEM-768 key first, then X25519) and two shares in order", () => {
    const pq = makeKeyShare(0x11ec);
    expect(pq.length).toBe(1216);
    // The first 1184 bytes must be a valid ML-KEM-768 encapsulation key: encapsulating to it must work.
    const ek = pq.subarray(0, 1184);
    expect(() => ml_kem768.encapsulate(ek)).not.toThrow();
    const x = makeKeyShare(0x1d);
    const hello = buildClientHello({
      serverName: "pq.example",
      groups: [0x11ec, 0x1d, 0x17, 0x18],
      keyShares: [
        { group: 0x11ec, keyExchange: pq },
        { group: 0x1d, keyExchange: x },
      ],
    });
    expect(hello.length).toBeLessThan(16384 + 5);
    const h = parseHello(hello);
    const ks = h.exts.get(EXT.key_share)!;
    expect(ks.readUInt16BE(0)).toBe(4 + 1216 + 4 + 32);
    expect(ks.readUInt16BE(2)).toBe(0x11ec);
    expect(ks.readUInt16BE(4)).toBe(1216);
    expect(Buffer.from(ks.subarray(6, 6 + 1216)).equals(Buffer.from(pq))).toBe(true);
    expect(ks.readUInt16BE(6 + 1216)).toBe(0x1d);
    expect(ks.readUInt16BE(8 + 1216)).toBe(32);
    expect([...h.exts.get(EXT.supported_groups)!]).toEqual([0, 8, 0x11, 0xec, 0, 0x1d, 0, 0x17, 0, 0x18]);
  });

  it("builds the other hybrid shares with the right layouts", () => {
    expect(makeKeyShare(0x6399).length).toBe(32 + 1184);
    const p256 = makeKeyShare(0x11eb);
    expect(p256.length).toBe(65 + 1184);
    expect(p256[0]).toBe(0x04); // uncompressed EC point comes first
    const p384 = makeKeyShare(0x11ed);
    expect(p384.length).toBe(97 + 1568);
    expect(p384[0]).toBe(0x04);
    expect(makeKeyShare(0x17).length).toBe(65);
  });

  it("refuses a key share for a group not offered", () => {
    expect(() => buildClientHello({ groups: [0x1d], keyShares: [{ group: 0x17, keyExchange: new Uint8Array(65) }] })).toThrow();
  });

  it("builds a legacy (TLS 1.1 max) hello without TLS 1.3 extensions", () => {
    const h = parseHello(buildClientHello({ serverName: "example.com", groups: [0x1d, 0x17], keyShares: [], mode: "legacy" }));
    expect(h.legacyVersion).toBe(0x0302);
    expect(h.ciphers).toEqual(LEGACY_CIPHERS);
    expect(h.sidLen).toBe(0);
    expect(h.exts.has(EXT.supported_versions)).toBe(false);
    expect(h.exts.has(EXT.key_share)).toBe(false);
    expect(h.exts.has(EXT.server_name)).toBe(true);
  });
});
