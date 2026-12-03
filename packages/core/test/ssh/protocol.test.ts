import { describe, expect, it } from "vitest";
import {
  buildKexInitPacket,
  MAX_PACKET_LENGTH,
  parseIdentification,
  parseKexInitPayload,
  parsePacket,
  parseServerHello,
} from "../../src/ssh/protocol";

const KEX = ["mlkem768x25519-sha256", "sntrup761x25519-sha512", "curve25519-sha256", "ext-info-s", "kex-strict-s-v00@openssh.com"];
const packet = () =>
  buildKexInitPacket({
    kexAlgorithms: KEX,
    serverHostKeyAlgorithms: ["ssh-ed25519", "rsa-sha2-512"],
    encryptionClientToServer: ["aes256-gcm@openssh.com"],
    encryptionServerToClient: ["aes256-gcm@openssh.com"],
    macClientToServer: ["hmac-sha2-256-etm@openssh.com"],
    macServerToClient: ["hmac-sha2-256-etm@openssh.com"],
  });
const banner = Buffer.from("SSH-2.0-OpenSSH_9.9p1 Debian-3\r\n");

describe("parseIdentification", () => {
  it("parses a plain identification line", () => {
    const r = parseIdentification(banner);
    expect(r).toMatchObject({ kind: "ok", protoVersion: "2.0", software: "OpenSSH_9.9p1 Debian-3", preambleLines: 0, end: banner.length });
  });

  it("accepts other lines before the identification string (RFC 4253 §4.2)", () => {
    const b = Buffer.from("Welcome to our server\r\nAuthorized use only\nSSH-2.0-dropbear_2024.86\r\n");
    const r = parseIdentification(b);
    expect(r).toMatchObject({ kind: "ok", software: "dropbear_2024.86", preambleLines: 2 });
  });

  it("waits for more bytes on a partial line", () => {
    expect(parseIdentification(Buffer.from("SSH-2.0-Open")).kind).toBe("incomplete");
    expect(parseIdentification(Buffer.from("")).kind).toBe("incomplete");
  });

  it("rejects an over-long identification line", () => {
    expect(parseIdentification(Buffer.from("SSH-2.0-" + "a".repeat(300) + "\r\n"))).toMatchObject({ kind: "error" });
    expect(parseIdentification(Buffer.from("SSH-2.0-" + "a".repeat(300)))).toMatchObject({ kind: "error" });
  });

  it("rejects garbage and endless preambles", () => {
    expect(parseIdentification(Buffer.from("HTTP/1.1 400 Bad Request\r\n"))).toMatchObject({ kind: "error" });
    expect(parseIdentification(Buffer.from("x".repeat(2000)))).toMatchObject({ kind: "error" });
    expect(parseIdentification(Buffer.from("line\n".repeat(60)))).toMatchObject({ kind: "error" });
    expect(parseIdentification(Buffer.from("SSH-garbage\r\n"))).toMatchObject({ kind: "error" });
    expect(parseIdentification(Buffer.from("SSH-2.0-a\0b\r\n"))).toMatchObject({ kind: "error" });
  });

  it("strips control characters from the software string", () => {
    const r = parseIdentification(Buffer.from("SSH-2.0-Evil \x1b]0;pwned\x07 \x9b2J\r\n", "latin1"));
    expect(r.kind).toBe("ok");
    if (r.kind === "ok") {
      expect(r.software).not.toMatch(/[\x00-\x1f\x7f]/);
      expect(r.line).not.toMatch(/[\x00-\x1f\x7f]/);
    }
  });
});

describe("parsePacket / parseKexInitPayload", () => {
  it("parses a valid KEXINIT", () => {
    const p = parsePacket(packet());
    expect(p.kind).toBe("ok");
    if (p.kind !== "ok") return;
    const k = parseKexInitPayload(p.payload);
    expect(k.kind).toBe("ok");
    if (k.kind !== "ok") return;
    expect(k.kexinit.kexAlgorithms).toEqual(KEX);
    expect(k.kexinit.serverHostKeyAlgorithms).toEqual(["ssh-ed25519", "rsa-sha2-512"]);
    expect(k.kexinit.compressionServerToClient).toEqual(["none"]);
    expect(k.kexinit.languagesClientToServer).toEqual([]);
    expect(k.kexinit.cookie).toHaveLength(16);
    expect(k.kexinit.firstKexPacketFollows).toBe(false);
  });

  it("reports every truncation as incomplete or an error, never a throw", () => {
    const full = packet();
    for (let n = 0; n < full.length; n++) {
      const r = parsePacket(full.subarray(0, n));
      expect(r.kind).toBe("incomplete");
    }
    // A packet that claims a full length but whose payload is cut short inside a name-list.
    const p = parsePacket(full);
    if (p.kind !== "ok") throw new Error("setup");
    for (let n = 0; n < p.payload.length - 5; n += 7) {
      expect(parseKexInitPayload(p.payload.subarray(0, n)).kind).toBe("error");
    }
  });

  it("rejects an oversized packet length without waiting for it", () => {
    const b = Buffer.alloc(10);
    b.writeUInt32BE(MAX_PACKET_LENGTH + 1);
    expect(parsePacket(b)).toMatchObject({ kind: "error", reason: expect.stringMatching(/too large/) });
    b.writeUInt32BE(0xffffffff);
    expect(parsePacket(b).kind).toBe("error");
  });

  it("rejects a padding length larger than the packet", () => {
    const b = Buffer.from([0, 0, 0, 8, 200, 20, 0, 0, 0, 0, 0, 0]);
    expect(parsePacket(b)).toMatchObject({ kind: "error" });
  });

  it("rejects a name-list whose length runs past the payload", () => {
    const payload = Buffer.concat([Buffer.from([20]), Buffer.alloc(16), Buffer.from([0x7f, 0xff, 0xff, 0xff]), Buffer.from("abc")]);
    expect(parseKexInitPayload(payload)).toMatchObject({ kind: "error", reason: expect.stringMatching(/truncated/) });
  });

  it("rejects invalid algorithm names and the wrong message type", () => {
    const bad = buildKexInitPacket({ kexAlgorithms: ["good-name", "bad name"] });
    const p = parsePacket(bad);
    if (p.kind !== "ok") throw new Error("setup");
    expect(parseKexInitPayload(p.payload)).toMatchObject({ kind: "error", reason: expect.stringMatching(/invalid algorithm name/) });
    const wrongType = Buffer.from(p.payload);
    wrongType[0] = 21;
    expect(parseKexInitPayload(wrongType)).toMatchObject({ kind: "error", reason: expect.stringMatching(/message 21/) });
  });
});

describe("parseServerHello", () => {
  it("parses banner + KEXINIT in one buffer, and when split anywhere", () => {
    const all = Buffer.concat([Buffer.from("hello\r\n"), banner, packet()]);
    const r = parseServerHello(all);
    expect(r.kind).toBe("ok");
    for (let n = 0; n < all.length; n++) expect(parseServerHello(all.subarray(0, n)).kind).not.toBe("ok");
  });

  it("refuses SSH-1 only servers", () => {
    const r = parseServerHello(Buffer.concat([Buffer.from("SSH-1.5-old\r\n"), packet()]));
    expect(r).toMatchObject({ kind: "error", reason: expect.stringMatching(/obsolete/) });
  });

  it("accepts SSH-1.99 (v2 compatible)", () => {
    expect(parseServerHello(Buffer.concat([Buffer.from("SSH-1.99-x\r\n"), packet()])).kind).toBe("ok");
  });

  it("returns the banner with a packet error", () => {
    const b = Buffer.alloc(5);
    b.writeUInt32BE(10_000_000);
    const r = parseServerHello(Buffer.concat([banner, b]));
    expect(r).toMatchObject({ kind: "error", ident: { software: "OpenSSH_9.9p1 Debian-3" } });
  });
});
