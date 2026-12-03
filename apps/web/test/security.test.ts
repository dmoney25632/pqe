import { beforeEach, describe, expect, it, vi } from "vitest";
import { readBodyText } from "@/lib/body";
import { cacheKey, classifyError } from "@/lib/check";
import { clientIp, LIMITS, rateLimit, rateLimitAll, resetRateLimits } from "@/lib/rate-limit";
import { POST as checkPOST } from "@/app/api/check/route";
import { POST as mcpPOST } from "@/app/api/mcp/route";
import { POST as scanPOST } from "@/app/api/scan/route";

const req = (headers: Record<string, string>, body?: BodyInit) =>
  new Request("http://localhost/api/x", { method: "POST", headers, body, ...(body instanceof ReadableStream ? { duplex: "half" } : {}) } as RequestInit);

function stream(chunks: number, size: number): ReadableStream<Uint8Array> {
  let i = 0;
  return new ReadableStream({
    pull(c) {
      if (i++ >= chunks) return c.close();
      c.enqueue(new Uint8Array(size).fill(0x61));
    },
  });
}

beforeEach(() => resetRateLimits());

describe("readBodyText", () => {
  it("refuses a declared length over the cap without reading", async () => {
    const r = await readBodyText(req({ "content-length": "999999" }, "x"), 100);
    expect(r.ok).toBe(false);
  });
  it("stops a chunked body (no Content-Length) at the cap", async () => {
    const r = await readBodyText(req({}, stream(1000, 1024)), 10_000);
    expect(r).toMatchObject({ ok: false, status: 413 });
  });
  it("reads small bodies", async () => {
    expect(await readBodyText(req({}, "hello"), 100)).toEqual({ ok: true, text: "hello" });
  });
});

describe("client IP and rate limiting", () => {
  it("prefers x-real-ip (set by Vercel) over a client-supplied x-forwarded-for", () => {
    expect(clientIp(req({ "x-real-ip": "1.2.3.4", "x-forwarded-for": "9.9.9.9, 1.2.3.4" }))).toBe("1.2.3.4");
  });
  it("buckets IPv6 by /64 and normalises mapped IPv4", () => {
    expect(clientIp(req({ "x-real-ip": "2001:db8:1:2:aaaa::1" }))).toBe(clientIp(req({ "x-real-ip": "2001:db8:1:2:ffff:1:2:3" })));
    expect(clientIp(req({ "x-real-ip": "2001:db8:1:2::1" }))).not.toBe(clientIp(req({ "x-real-ip": "2001:db8:1:3::1" })));
    expect(clientIp(req({ "x-real-ip": "::ffff:1.2.3.4" }))).toBe("1.2.3.4");
    expect(clientIp(req({ "x-real-ip": "not an ip" }))).toBe("unknown");
  });
  it("limits, and counts cost", () => {
    const r = req({ "x-real-ip": "5.6.7.8" });
    for (let i = 0; i < 3; i++) expect(rateLimit(r, { name: "t", limit: 3, windowMs: 60_000 })).toBe(0);
    expect(rateLimit(r, { name: "t", limit: 3, windowMs: 60_000 })).toBeGreaterThan(0);
    expect(rateLimit(req({ "x-real-ip": "5.6.7.9" }), { name: "t", limit: 3, windowMs: 60_000, cost: 4 })).toBeGreaterThan(0);
  });
  it("checks every window and charges none when one is full", () => {
    const limits = [
      { name: "s", limit: 5, windowMs: 60_000 },
      { name: "s", limit: 2, windowMs: 3_600_000 },
    ];
    const r = req({ "x-real-ip": "7.7.7.7" });
    expect(rateLimitAll(r, limits)).toBe(0);
    expect(rateLimitAll(r, limits)).toBe(0);
    expect(rateLimitAll(r, limits)).toBeGreaterThan(60); // the hourly window is the one that's full
    // The refused hit wasn't charged to the minute window.
    expect(rateLimit(r, { name: "s", limit: 3, windowMs: 60_000 })).toBe(0);
  });
  it("a global limit applies across different clients", () => {
    const g = [{ name: "g", limit: 3, windowMs: 60_000, scope: "global" as const }];
    for (let i = 0; i < 3; i++) expect(rateLimitAll(req({ "x-real-ip": `8.8.8.${i}` }), g)).toBe(0);
    expect(rateLimitAll(req({ "x-real-ip": "8.8.8.200" }), g)).toBeGreaterThan(0);
  });
  it("frees budget as the window slides", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-01-01T00:00:30Z"));
      const r = req({ "x-real-ip": "9.9.9.9" });
      const l = { name: "slide", limit: 2, windowMs: 60_000 };
      expect(rateLimit(r, l)).toBe(0);
      expect(rateLimit(r, l)).toBe(0);
      const wait = rateLimit(r, l);
      expect(wait).toBeGreaterThan(0);
      vi.setSystemTime(Date.now() + (wait + 1) * 1000);
      expect(rateLimit(r, l)).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
  it("has a per-client, a daily and a global budget for every endpoint", () => {
    for (const limits of Object.values(LIMITS)) {
      expect(limits.some((l) => !("scope" in l) && l.windowMs === 60_000)).toBe(true);
      expect(limits.some((l) => !("scope" in l) && l.windowMs === 86_400_000)).toBe(true);
      expect(limits.some((l) => "scope" in l && l.scope === "global")).toBe(true);
    }
  });
  it("keeps memory bounded under many distinct clients", () => {
    for (let i = 0; i < 30_000; i++) rateLimit(req({ "x-real-ip": `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}` }), { name: "mem", limit: 5, windowMs: 60_000 });
    // The first client was evicted, so it is allowed again (and nothing grew past the cap).
    expect(rateLimit(req({ "x-real-ip": "10.0.0.0" }), { name: "mem", limit: 1, windowMs: 60_000 })).toBe(0);
  });
});

describe("check cache key and error classification", () => {
  it("normalises equivalent spellings to one key", () => {
    expect(cacheKey("Example.COM.", 443)).toBe("example.com:443");
    expect(cacheKey("https://example.com/x", 443)).toBe("example.com:443");
    expect(cacheKey("bücher.de", 443)).toBe(cacheKey("xn--bcher-kva.de", 443));
  });
  it("doesn't call a DNS failure 'blocked' because the host name contains 'internal'", () => {
    expect(classifyError('Couldn\'t find "internal-tools.com" in DNS. Check the spelling.')).toBe("dns");
    expect(classifyError('Refusing to check "x.com": it resolves to a non-public address (private).')).toBe("blocked");
  });
});

describe("/api/check", () => {
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    checkPOST(req({ "content-type": "application/json", "x-real-ip": "7.7.7.7", ...headers }, JSON.stringify(body)));
  it("refuses non-TLS ports (no port scanning)", async () => {
    for (const port of [22, 25, 80, 6379]) expect((await post({ host: "example.com", port })).status).toBe(400);
    expect((await post({ host: "example.com:22" })).status).toBe(400);
  });
  it("refuses private targets in many spellings", async () => {
    for (const host of ["127.0.0.1", "2130706433", "0x7f.1", "[::1]", "[::ffff:127.0.0.1]", "169.254.169.254", "10.0.0.1", "localhost", "foo.internal"]) {
      const res = await post({ host });
      expect([400, 403], host).toContain(res.status);
    }
  });
  it("refuses cross-site browser requests and non-JSON bodies (no drive-by use from other sites)", async () => {
    expect((await post({ host: "example.com" }, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    const form = await checkPOST(req({ "content-type": "text/plain", "x-real-ip": "7.7.7.9" }, '{"host":"example.com"}'));
    expect(form.status).toBe(415);
    const scan = await scanPOST(req({ "content-type": "application/x-www-form-urlencoded", "x-real-ip": "7.7.7.9" }, "code=x"));
    expect(scan.status).toBe(415);
  });
  it("refuses oversized bodies", async () => {
    const res = await checkPOST(req({ "content-type": "application/json", "x-real-ip": "7.7.7.8" }, JSON.stringify({ host: "a.com", pad: "x".repeat(10_000) })));
    expect(res.status).toBe(413);
  });
});

describe("/api/scan", () => {
  it("refuses an oversized chunked body", async () => {
    const res = await scanPOST(req({ "content-type": "application/json", "x-real-ip": "8.8.4.4" }, stream(1000, 1024)));
    expect(res.status).toBe(413);
  });
});

describe("/api/mcp", () => {
  const headers = { "content-type": "application/json", accept: "application/json, text/event-stream", "x-real-ip": "6.6.6.6" };
  const rpc = (body: unknown) => mcpPOST(req(headers, JSON.stringify(body)));

  it("lists no filesystem tools and refuses to run them", async () => {
    const res = await rpc([{ jsonrpc: "2.0", id: 2, method: "tools/list" }]);
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-allow-credentials")).toBeNull();
    const raw = (await res.json()) as unknown;
    const out = (Array.isArray(raw) ? raw : [raw]) as { id: number; result?: { tools?: { name: string }[] } }[];
    const names = out.find((m) => m.id === 2)!.result!.tools!.map((t) => t.name);
    expect(names).not.toContain("scan_path");
    expect(names).not.toContain("generate_cbom");
    expect(names).toContain("scan_code");
    const call = await rpc([{ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "scan_path", arguments: { path: "/etc" } } }]);
    const callRaw = (await call.json()) as unknown;
    const r = ((Array.isArray(callRaw) ? callRaw : [callRaw]) as { id: number; result?: { isError?: boolean }; error?: unknown }[]).find((m) => m.id === 3)!;
    expect(r.error ?? r.result?.isError).toBeTruthy();
  });

  it("rejects large batches and oversized bodies", async () => {
    const batch = Array.from({ length: 11 }, (_, i) => ({ jsonrpc: "2.0", id: i, method: "ping" }));
    expect((await rpc(batch)).status).toBe(400);
    expect((await mcpPOST(req(headers, stream(4000, 1024)))).status).toBe(413);
  });

  it("charges check_domain calls against the checker's rate limit", async () => {
    const call = (id: number) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name: "check_domain", arguments: { host: "127.0.0.1" } } });
    const res = await rpc([...Array.from({ length: 9 }, (_, i) => call(i + 10))]);
    expect(res.status).toBe(200);
    expect((await rpc([call(30), call(31)])).status).toBe(429);
  });

  it("charges scan_code calls against the scanner's rate limit", async () => {
    const call = (id: number) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name: "scan_code", arguments: { files: [{ path: "a.ts", content: "x" }] } } });
    const h = { ...headers, "x-real-ip": "6.6.6.7" };
    expect((await mcpPOST(req(h, JSON.stringify(Array.from({ length: 10 }, (_, i) => call(i)))))).status).toBe(200);
    expect((await mcpPOST(req(h, JSON.stringify(Array.from({ length: 10 }, (_, i) => call(i + 20)))))).status).toBe(200);
    expect((await mcpPOST(req(h, JSON.stringify([call(99)])))).status).toBe(429);
  });
});
