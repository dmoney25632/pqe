import { createServer, type AddressInfo, type Server } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkDomain } from "../../src/tls/index";
import { checkDomainWith } from "../../src/tls/check";
import { blockedReason, HostInputError, normalizeHost, parseIPv6, resolveTarget, type LookupFn } from "../../src/tls/validate";
import { alertRecord, serverHelloRecord } from "./fixtures";

describe("normalizeHost", () => {
  it.each([
    ["example.com", "example.com"],
    ["  Example.COM  ", "example.com"],
    ["https://www.chase.com/personal/login?x=1#frag", "www.chase.com"],
    ["http://example.com:8443/path", "example.com"],
    ["example.com/path", "example.com"],
    ["example.com:443", "example.com"],
    ["example.com.", "example.com"],
    ["https://user:pass@example.com/", "example.com"],
    ["bücher.de", "xn--bcher-kva.de"],
    ["https://例え.jp/", "xn--r8jz45g.jp"],
    ["1.1.1.1", "1.1.1.1"],
    ["2130706433", "127.0.0.1"],
    ["0x7f.1", "127.0.0.1"],
    ["127.1", "127.0.0.1"],
    ["0177.0.0.1", "127.0.0.1"],
    ["::1", "::1"],
    ["[2606:4700::1111]", "2606:4700::1111"],
    ["https://[2606:4700::1111]:8443/x", "2606:4700::1111"],
    ["[::ffff:127.0.0.1]", "::ffff:7f00:1"],
  ])("%s -> %s", (input, out) => {
    expect(normalizeHost(input)).toBe(out);
  });

  it.each(["", "   ", "localhost", "foo.localhost", "printer.local", "db.internal", "ftp://example.com", "file:///etc/passwd", "javascript:alert(1)", "exa mple.com", "-bad.com", "a..b", "nodot", "under_score_is_ok_but;semicolon.com", "x".repeat(64) + ".com", "1.2.3.999"])(
    "rejects %j",
    (input) => {
      expect(() => normalizeHost(input)).toThrow(HostInputError);
    },
  );
});

describe("blockedReason", () => {
  it.each([
    "127.0.0.1",
    "127.255.255.254",
    "10.0.0.1",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "100.127.255.255",
    "0.0.0.0",
    "0.1.2.3",
    "224.0.0.1",
    "255.255.255.255",
    "198.18.0.1",
    "::",
    "::1",
    "fc00::1",
    "fd00:ec2::254",
    "fe80::1",
    "fe80::1%en0",
    "ff02::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::ffff:10.0.0.1",
    "::ffff:169.254.169.254",
    "::127.0.0.1",
    "64:ff9b::a9fe:a9fe",
    "2002:7f00:1::",
    "2001:db8::1",
  ])("blocks %s", (ip) => {
    expect(blockedReason(ip)).toBeTruthy();
  });

  it.each(["1.1.1.1", "8.8.8.8", "172.32.0.1", "172.15.255.255", "100.128.0.1", "100.63.255.255", "192.169.0.1", "2606:4700::1111", "2607:f8b0:4004:c07::66", "::ffff:1.1.1.1", "2002:0101:0101::"])(
    "allows %s",
    (ip) => {
      expect(blockedReason(ip)).toBeUndefined();
    },
  );

  it("parses IPv6 forms", () => {
    expect(parseIPv6("::1")).toEqual([...new Array(15).fill(0), 1]);
    expect(parseIPv6("::ffff:1.2.3.4")?.slice(10)).toEqual([0xff, 0xff, 1, 2, 3, 4]);
    expect(parseIPv6("1:2:3:4:5:6:7:8")?.slice(14)).toEqual([0, 8]);
    expect(parseIPv6("nope")).toBeUndefined();
  });
});

describe("resolveTarget (SSRF)", () => {
  const fake =
    (answers: Record<string, string[]>): LookupFn =>
    async (h) => {
      const a = answers[h];
      if (!a) throw Object.assign(new Error("not found"), { code: "ENOTFOUND" });
      return a.map((address) => ({ address, family: address.includes(":") ? 6 : 4 }));
    };

  it("refuses names that resolve to loopback", async () => {
    await expect(resolveTarget("evil.example.net", { lookup: fake({ "evil.example.net": ["127.0.0.1"] }) })).rejects.toThrow(/non-public/);
  });
  it("refuses if ANY address is private (mixed answers)", async () => {
    await expect(resolveTarget("mixed.example.net", { lookup: fake({ "mixed.example.net": ["1.1.1.1", "10.0.0.5"] }) })).rejects.toThrow(/non-public/);
  });
  it("refuses metadata and IPv6 private answers", async () => {
    await expect(resolveTarget("m.example.net", { lookup: fake({ "m.example.net": ["169.254.169.254"] }) })).rejects.toThrow();
    await expect(resolveTarget("m6.example.net", { lookup: fake({ "m6.example.net": ["fd00::1"] }) })).rejects.toThrow();
    await expect(resolveTarget("m7.example.net", { lookup: fake({ "m7.example.net": ["::ffff:192.168.0.1"] }) })).rejects.toThrow();
  });
  it("refuses literal private IPs in every spelling", async () => {
    for (const s of ["127.0.0.1", "2130706433", "http://2130706433/", "0x7f000001", "[::1]", "::1", "http://[::ffff:127.0.0.1]/", "169.254.169.254", "0.0.0.0"]) {
      await expect(resolveTarget(s, { lookup: fake({}) }), s).rejects.toThrow(HostInputError);
    }
  });
  it("connects to the checked IP (prefers IPv4) and keeps the name for SNI", async () => {
    const t = await resolveTarget("https://Good.Example.net/x", { lookup: fake({ "good.example.net": ["2606:4700::1", "104.16.1.1"] }) });
    expect(t).toMatchObject({ host: "good.example.net", ip: "104.16.1.1", servername: "good.example.net" });
  });
  it("public IP literal: no SNI", async () => {
    const t = await resolveTarget("1.1.1.1");
    expect(t.servername).toBeUndefined();
    expect(t.ip).toBe("1.1.1.1");
  });
  it("reports DNS failures as input errors", async () => {
    await expect(resolveTarget("nx.example.net", { lookup: fake({}) })).rejects.toThrow(/Couldn't find/);
  });
});

describe("checkDomain public entry", () => {
  it("never connects to private targets and reports a clean error", async () => {
    for (const h of ["127.0.0.1", "localhost", "http://2130706433", "[::1]", "169.254.169.254"]) {
      const r = await checkDomain(h, { probeLegacy: false });
      expect(r.reachable, h).toBe(false);
      expect(r.grade).toBe("F");
      expect(r.error).toBeTruthy();
      expect(r.pq.x25519mlkem768).toBe(false);
    }
  });
  it("validates the port", async () => {
    for (const port of [0, 65536, 1.5, -1]) {
      const r = await checkDomain("example.com", { port });
      expect(r.reachable).toBe(false);
      expect(r.error).toMatch(/Port/);
    }
  });
});

/** A fake TLS server on loopback that answers each connection based on what the ClientHello offered. */
describe("checkDomainWith against a local fake server (allowPrivate)", () => {
  let server: Server;
  let port: number;
  beforeAll(async () => {
    server = createServer((sock) => {
      let buf = Buffer.alloc(0);
      sock.on("data", (d) => {
        buf = Buffer.concat([buf, d]);
        if (buf.length < 5 || buf.length < 5 + buf.readUInt16BE(3)) return;
        const hex = buf.toString("hex");
        const legacy = buf.readUInt16BE(9) === 0x0302;
        // supported_groups ext (000a) list; crude but fine for our own hellos.
        const offersPq = /000a00..00..11ec/.test(hex);
        const onlyPq = /000a0004000211ec/.test(hex);
        if (legacy) sock.end(alertRecord(70));
        else if (onlyPq) sock.end(serverHelloRecord({ supportedVersion: 0x0304, group: 0x11ec, keyShareLen: 1120 }));
        else if (offersPq) sock.end(serverHelloRecord({ supportedVersion: 0x0304, group: 0x1d, keyShareLen: 32 }));
        else sock.end(alertRecord(40));
      });
      sock.on("error", () => {});
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(() => server.close());

  it("detects 'supports PQ but prefers X25519'", async () => {
    const r = await checkDomainWith("127.0.0.1", { port, timeoutMs: 2000 }, { allowPrivate: true });
    expect(r.reachable).toBe(true);
    expect(r.pq.x25519mlkem768).toBe(true);
    expect(r.pq.negotiatedGroup).toBe("X25519");
    expect(r.pq.x25519kyber768Draft).toBe(false);
    expect(r.tls.supportsTls13).toBe(true);
    expect(r.tls.acceptsLegacyTls).toBe(false);
    expect(r.headline).toMatch(/doesn't use it by default/);
    expect(r.grade).not.toBe("A");
  });

  it("is refused without allowPrivate", async () => {
    const r = await checkDomainWith("127.0.0.1", { port, timeoutMs: 2000 });
    expect(r.reachable).toBe(false);
  });
});

describe("security review additions", () => {
  it.each(["::ffff:0:7f00:1", "::ffff:0:a9fe:a9fe", "64:ff9b:1::a00:1", "::a9fe:a9fe", "[::ffff:a9fe:a9fe]".slice(1, -1)])("blocks %s", (ip) => {
    expect(blockedReason(ip)).toBeTruthy();
  });
  it.each(["0x7f000001", "127.000.000.001", "①②⑦.0.0.1", "%31%32%37.0.0.1", "ＬＯＣＡＬＨＯＳＴ", "0", "[0:0:0:0:0:ffff:127.0.0.1]"])(
    "normalises %j to something that is refused",
    async (input) => {
      await expect(resolveTarget(input)).rejects.toThrow(HostInputError);
    },
  );
  it("refuses a name whose DNS answers mix public and private addresses", async () => {
    const lookup: LookupFn = async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.5", family: 4 },
    ];
    await expect(resolveTarget("mixed.example.org", { lookup })).rejects.toThrow(/non-public/);
    const v6: LookupFn = async () => [
      { address: "2606:4700::1111", family: 6 },
      { address: "::ffff:127.0.0.1", family: 6 },
    ];
    await expect(resolveTarget("mixed6.example.org", { lookup: v6 })).rejects.toThrow(/non-public/);
  });
});
