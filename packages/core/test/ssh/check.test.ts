import { createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkSshWith, CLIENT_IDENT, parseSshTarget } from "../../src/ssh/check";
import { checkSsh } from "../../src/ssh";
import { buildKexInitPacket } from "../../src/ssh/protocol";

type Behaviour = (sock: Socket) => void;

/** A fake SSH server on loopback. Each test picks how it behaves. */
let behaviour: Behaviour = () => {};
let received = "";
let server: Server;
let port: number;

beforeAll(async () => {
  server = createServer((sock) => {
    sock.on("data", (d) => (received += d.toString("latin1")));
    sock.on("error", () => {});
    behaviour(sock);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  port = (server.address() as AddressInfo).port;
});
afterAll(() => server.close());

const kexinit = buildKexInitPacket({
  kexAlgorithms: ["mlkem768x25519-sha256", "sntrup761x25519-sha512@openssh.com", "curve25519-sha256", "ext-info-s", "kex-strict-s-v00@openssh.com"],
  serverHostKeyAlgorithms: ["ssh-ed25519", "rsa-sha2-512"],
  encryptionClientToServer: ["chacha20-poly1305@openssh.com", "aes256-gcm@openssh.com"],
  encryptionServerToClient: ["chacha20-poly1305@openssh.com", "aes256-gcm@openssh.com"],
  macClientToServer: ["hmac-sha2-256-etm@openssh.com"],
  macServerToClient: ["hmac-sha2-256-etm@openssh.com"],
});

const opts = () => ({ port, timeoutMs: 1500, allowPrivate: true });

describe("checkSsh against a local fake server (allowPrivate)", () => {
  it("reads the banner and KEXINIT, sends our identification string", async () => {
    received = "";
    behaviour = (s) => {
      s.write("SSH-2.0-OpenSSH_10.0\r\n");
      // Split the packet to exercise partial reads.
      setTimeout(() => s.write(kexinit.subarray(0, 7)), 10);
      setTimeout(() => s.write(kexinit.subarray(7)), 30);
    };
    const r = await checkSshWith("127.0.0.1", opts());
    expect(r.reachable).toBe(true);
    expect(r.banner).toBe("SSH-2.0-OpenSSH_10.0");
    expect(r.software).toBe("OpenSSH_10.0");
    expect(r.pq).toEqual({ mlkem768x25519: true, sntrup761x25519: true, otherPqKex: [], offered: true });
    expect(r.kexAlgorithms).not.toContain("ext-info-s");
    expect(r.strictKex).toBe(true);
    expect(r.grade).toBe("A");
    expect(r.weak).toEqual([]);
    expect(received.startsWith(CLIENT_IDENT)).toBe(true);
    expect(CLIENT_IDENT).toMatch(/^SSH-2\.0-pqe_[0-9.]+\r\n$/);
  });

  it("handles a banner preceded by other lines", async () => {
    behaviour = (s) => s.write(Buffer.concat([Buffer.from("Authorized users only\r\nSSH-2.0-Custom_1.0 hello\r\n"), kexinit]));
    const r = await checkSshWith("127.0.0.1", opts());
    expect(r.reachable).toBe(true);
    expect(r.software).toBe("Custom_1.0 hello");
  });

  it("reports a non-SSH service", async () => {
    behaviour = (s) => s.end("HTTP/1.1 400 Bad Request\r\n\r\n");
    const r = await checkSshWith("127.0.0.1", opts());
    expect(r.reachable).toBe(false);
    expect(r.error).toMatch(/SSH server/);
  });

  it("reports a server that never sends KEXINIT (timeout), keeping the banner", async () => {
    behaviour = (s) => s.write("SSH-2.0-Stuck\r\n");
    const r = await checkSshWith("127.0.0.1", { ...opts(), timeoutMs: 300 });
    expect(r.reachable).toBe(false);
    expect(r.error).toMatch(/no key exchange offer within 300 ms/);
    expect(r.banner).toBe("SSH-2.0-Stuck");
  });

  it("reports an oversized packet without buffering it", async () => {
    behaviour = (s) => {
      const head = Buffer.alloc(5);
      head.writeUInt32BE(50_000_000);
      s.write(Buffer.concat([Buffer.from("SSH-2.0-Big\r\n"), head]));
    };
    const r = await checkSshWith("127.0.0.1", opts());
    expect(r.reachable).toBe(false);
    expect(r.error).toMatch(/too large/);
  });

  it("reports a connection closed early", async () => {
    behaviour = (s) => s.end("SSH-2.0-Bye\r\n");
    const r = await checkSshWith("127.0.0.1", opts());
    expect(r.reachable).toBe(false);
    expect(r.error).toMatch(/closed/);
  });

  it("is refused without allowPrivate, through the public entry point too", async () => {
    behaviour = (s) => s.write(Buffer.concat([Buffer.from("SSH-2.0-OpenSSH_10.0\r\n"), kexinit]));
    const r1 = await checkSshWith("127.0.0.1", { port, timeoutMs: 1000 });
    expect(r1.reachable).toBe(false);
    expect(r1.error).toMatch(/non-public address/);
    const r2 = await checkSsh(`127.0.0.1:${port}`);
    expect(r2.reachable).toBe(false);
    expect(r2.error).toMatch(/non-public/);
    // A public-looking name that resolves to a private address is refused too (DNS rebinding).
    const r3 = await checkSshWith("evil.example.com", { port }, { lookup: async () => [{ address: "10.0.0.1", family: 4 }] });
    expect(r3.error).toMatch(/non-public/);
  });

  it("with allowPrivate, accepts internal single-label names", async () => {
    behaviour = (s) => s.write(Buffer.concat([Buffer.from("SSH-2.0-OpenSSH_9.6\r\n"), kexinit]));
    const r = await checkSshWith("bastion", opts(), { lookup: async () => [{ address: "127.0.0.1", family: 4 }] });
    expect(r.reachable).toBe(true);
    expect(r.host).toBe("bastion");
  });

  it("validates port and timeout", async () => {
    expect((await checkSsh("example.com", { port: 70000 })).error).toMatch(/Port/);
    expect((await checkSsh("example.com", { timeoutMs: 5 })).error).toMatch(/Timeout/);
  });
});

describe("parseSshTarget", () => {
  it.each([
    ["github.com", { host: "github.com" }],
    ["git@github.com", { host: "github.com" }],
    ["GitHub.com:2222", { host: "github.com", port: 2222 }],
    ["ssh://user@host.example.com:2200/path", { host: "host.example.com", port: 2200 }],
    ["[2001:db8::1]:22", { host: "2001:db8::1", port: 22 }],
    ["2001:db8::1", { host: "2001:db8::1" }],
  ])("%s", (input, want) => {
    expect(parseSshTarget(input)).toEqual(want);
  });

  it("rejects other schemes and junk", () => {
    expect(() => parseSshTarget("https://example.com")).toThrow();
    expect(() => parseSshTarget("")).toThrow();
    expect(() => parseSshTarget("a b")).toThrow();
  });
});
