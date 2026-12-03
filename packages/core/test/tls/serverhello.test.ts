import { describe, expect, it } from "vitest";
import { parseServerFlight, versionName } from "../../src/tls/serverhello";
import { interpretFlight, interpretLegacy } from "../../src/tls/probe";
import { alertRecord, handshakeMsg, record, serverHelloBody, serverHelloRecord } from "./fixtures";

const BROWSER = { groups: [0x11ec, 0x1d, 0x17, 0x18], shareGroups: [0x11ec, 0x1d] };
const PQ_ONLY = { groups: [0x11ec], shareGroups: [0x11ec] };

describe("parseServerFlight", () => {
  it("parses a TLS 1.3 ServerHello selecting X25519MLKEM768", () => {
    const f = parseServerFlight(serverHelloRecord({ supportedVersion: 0x0304, group: 0x11ec, keyShareLen: 1120, cipher: 0x1302 }));
    expect(f).toEqual({ kind: "server_hello", version: 0x0304, cipherSuite: 0x1302, group: 0x11ec, keyShareLength: 1120 });
  });

  it("parses a HelloRetryRequest and its selected_group", () => {
    const f = parseServerFlight(serverHelloRecord({ hrr: true, supportedVersion: 0x0304, group: 0x0017 }));
    expect(f).toEqual({ kind: "hello_retry_request", version: 0x0304, cipherSuite: 0x1301, group: 0x17 });
  });

  it("parses a TLS 1.2 ServerHello (no supported_versions, no key_share)", () => {
    const f = parseServerFlight(serverHelloRecord({ cipher: 0xc02f }));
    expect(f).toEqual({ kind: "server_hello", version: 0x0303, cipherSuite: 0xc02f });
    const f11 = parseServerFlight(serverHelloRecord({ legacyVersion: 0x0302, cipher: 0xc013, sessionIdLen: 0 }));
    expect(f11).toMatchObject({ kind: "server_hello", version: 0x0302 });
  });

  it("parses fatal alerts", () => {
    expect(parseServerFlight(alertRecord(40))).toEqual({ kind: "alert", level: 2, description: 40, name: "handshake_failure" });
    expect(parseServerFlight(alertRecord(47))).toMatchObject({ name: "illegal_parameter" });
    expect(parseServerFlight(alertRecord(70))).toMatchObject({ name: "protocol_version" });
  });

  it("waits for more bytes on partial input", () => {
    const full = serverHelloRecord({ supportedVersion: 0x0304, group: 0x1d });
    for (const n of [0, 3, 5, 20, full.length - 1]) expect(parseServerFlight(full.subarray(0, n)).kind).toBe("incomplete");
  });

  it("reassembles a ServerHello fragmented across records", () => {
    const hs = handshakeMsg(2, serverHelloBody({ supportedVersion: 0x0304, group: 0x11ec, keyShareLen: 1120 }));
    const a = record(22, hs.slice(0, 50));
    const b = record(22, hs.slice(50));
    expect(parseServerFlight(Buffer.from([...a, ...b]))).toMatchObject({ kind: "server_hello", group: 0x11ec, keyShareLength: 1120 });
  });

  it("rejects non-TLS bytes and wrong handshake types", () => {
    expect(parseServerFlight(Buffer.from("HTTP/1.1 400 Bad Request\r\n\r\n")).kind).toBe("garbage");
    expect(parseServerFlight(Buffer.from(record(22, handshakeMsg(11, [0, 0, 0])))).kind).toBe("garbage");
  });

  it("flags malformed ServerHello extensions", () => {
    const body = serverHelloBody({ supportedVersion: 0x0304, group: 0x1d });
    body[body.length - 33] = 0xff; // corrupt key_share entry length
    expect(parseServerFlight(Buffer.from(record(22, handshakeMsg(2, body)))).kind).toBe("garbage");
  });

  it("names versions", () => {
    expect(versionName(0x0304)).toBe("TLSv1.3");
    expect(versionName(0x0301)).toBe("TLSv1");
  });
});

describe("interpretFlight", () => {
  const ok = (b: Buffer) => {
    const flight = parseServerFlight(b);
    if (flight.kind === "incomplete") throw new Error("incomplete");
    return { ok: true as const, flight };
  };

  it("ServerHello with X25519MLKEM768 and a 1120-byte share => chosen", () => {
    const r = interpretFlight(BROWSER, ok(serverHelloRecord({ supportedVersion: 0x0304, group: 0x11ec, keyShareLen: 1120 })));
    expect(r).toMatchObject({ status: "chosen", group: 0x11ec, viaHrr: false });
  });

  it("ServerHello with X25519 => chosen X25519 (classical)", () => {
    expect(interpretFlight(BROWSER, ok(serverHelloRecord({ supportedVersion: 0x0304, group: 0x1d, keyShareLen: 32 })))).toMatchObject({ status: "chosen", group: 0x1d });
  });

  it("HRR asking for P-256 => chosen via HRR", () => {
    expect(interpretFlight(BROWSER, ok(serverHelloRecord({ hrr: true, supportedVersion: 0x0304, group: 0x17 })))).toMatchObject({ status: "chosen", group: 0x17, viaHrr: true });
  });

  it("wrong share length for the PQ group => error, never 'supported'", () => {
    expect(interpretFlight(PQ_ONLY, ok(serverHelloRecord({ supportedVersion: 0x0304, group: 0x11ec, keyShareLen: 32 }))).status).toBe("error");
  });

  it("server picks a group we never offered => error", () => {
    expect(interpretFlight(PQ_ONLY, ok(serverHelloRecord({ supportedVersion: 0x0304, group: 0x1d, keyShareLen: 32 }))).status).toBe("error");
  });

  it("HRR for a group we already sent a share for => error", () => {
    expect(interpretFlight(PQ_ONLY, ok(serverHelloRecord({ hrr: true, supportedVersion: 0x0304, group: 0x11ec }))).status).toBe("error");
  });

  it("handshake_failure alert when only PQ is offered => rejected", () => {
    expect(interpretFlight(PQ_ONLY, ok(alertRecord(40))).status).toBe("rejected");
  });

  it("TLS 1.2 ServerHello => rejected (no TLS 1.3 key exchange)", () => {
    expect(interpretFlight(BROWSER, ok(serverHelloRecord({ cipher: 0xc02f })))).toMatchObject({ status: "rejected", version: 0x0303 });
  });

  it("network failure => error (inconclusive, not 'no')", () => {
    expect(interpretFlight(PQ_ONLY, { ok: false, code: "timeout", error: "no answer" }).status).toBe("error");
  });
});

describe("interpretLegacy", () => {
  const ok = (b: Buffer) => {
    const flight = parseServerFlight(b);
    if (flight.kind === "incomplete") throw new Error("incomplete");
    return { ok: true as const, flight };
  };
  it("TLS 1.0 / 1.1 ServerHello => accepts", () => {
    expect(interpretLegacy(ok(serverHelloRecord({ legacyVersion: 0x0301, cipher: 0xc013 })))).toMatchObject({ accepts: true, version: 0x0301 });
    expect(interpretLegacy(ok(serverHelloRecord({ legacyVersion: 0x0302, cipher: 0xc013 })))).toMatchObject({ accepts: true, version: 0x0302 });
  });
  it("protocol_version alert => refuses", () => {
    expect(interpretLegacy(ok(alertRecord(70))).accepts).toBe(false);
  });
  it("server answering TLS 1.2 anyway => refuses", () => {
    expect(interpretLegacy(ok(serverHelloRecord({ legacyVersion: 0x0303 }))).accepts).toBe(false);
  });
  it("timeout => unknown", () => {
    expect(interpretLegacy({ ok: false, code: "timeout", error: "x" }).accepts).toBeUndefined();
  });
});
