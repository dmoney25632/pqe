/** Handcrafted server-response bytes for parser tests. */
import { HRR_RANDOM } from "../../src/tls/serverhello";

const u16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];
const u24 = (n: number) => [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];

export function serverHelloBody(o: {
  hrr?: boolean;
  legacyVersion?: number;
  cipher?: number;
  supportedVersion?: number;
  group?: number;
  keyShareLen?: number;
  sessionIdLen?: number;
}): number[] {
  const random = o.hrr ? [...HRR_RANDOM] : Array.from({ length: 32 }, (_, i) => i);
  const exts: number[] = [];
  if (o.supportedVersion !== undefined) exts.push(...u16(43), ...u16(2), ...u16(o.supportedVersion));
  if (o.group !== undefined) {
    if (o.hrr) exts.push(...u16(51), ...u16(2), ...u16(o.group));
    else {
      const n = o.keyShareLen ?? 32;
      exts.push(...u16(51), ...u16(4 + n), ...u16(o.group), ...u16(n), ...new Array(n).fill(0xab));
    }
  }
  const sid = o.sessionIdLen ?? 32;
  return [
    ...u16(o.legacyVersion ?? 0x0303),
    ...random,
    sid,
    ...new Array(sid).fill(7),
    ...u16(o.cipher ?? 0x1301),
    0,
    ...(exts.length || o.supportedVersion !== undefined ? [...u16(exts.length), ...exts] : []),
  ];
}

export function handshakeMsg(type: number, body: number[]): number[] {
  return [type, ...u24(body.length), ...body];
}

export function record(type: number, payload: number[], version = 0x0303): number[] {
  return [type, ...u16(version), ...u16(payload.length), ...payload];
}

export function serverHelloRecord(o: Parameters<typeof serverHelloBody>[0]): Buffer {
  return Buffer.from(record(22, handshakeMsg(2, serverHelloBody(o))));
}

export function alertRecord(description: number, level = 2): Buffer {
  return Buffer.from(record(21, [level, description]));
}
