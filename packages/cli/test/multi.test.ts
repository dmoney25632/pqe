import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@pqe/core", async (orig) => {
  const real = await orig<typeof import("@pqe/core")>();
  const m = await import("../../core/test/mcp/mocks");
  const classical = { ...m.DOMAIN.pq, x25519mlkem768: false, negotiatedGroup: "X25519", preferred: false };
  const ssh = (host: string, mlkem: boolean) => ({
    host,
    port: 22,
    checkedAt: "",
    reachable: true,
    software: "OpenSSH_10.0",
    banner: "SSH-2.0-OpenSSH_10.0",
    pq: { mlkem768x25519: mlkem, sntrup761x25519: mlkem, otherPqKex: [], offered: mlkem },
    kexAlgorithms: [],
    hostKeyAlgorithms: ["ssh-ed25519"],
    ciphers: [],
    macs: [],
    strictKex: true,
    weak: [],
    score: mlkem ? 100 : 60,
    grade: mlkem ? "A" : "C",
    headline: "h",
    notes: [],
  });
  return {
    ...real,
    checkDomain: vi.fn(async (host: string, o?: { port?: number }) => {
      if (host.startsWith("down")) return { ...m.DOMAIN, host, reachable: false, error: "connection refused" };
      if (host.startsWith("old")) return { ...m.DOMAIN, host, port: o?.port ?? 443, pq: classical, grade: "C" };
      return { ...m.DOMAIN, host, port: o?.port ?? 443, pq: { ...m.DOMAIN.pq, preferred: true } };
    }),
    checkSsh: vi.fn(async (host: string) => ssh(host, !host.startsWith("old"))),
  };
});

import { checkDomain, checkSsh } from "@pqe/core";
import { main } from "../src/index";
import { collectHosts, mapPool, parseHostsText } from "../src/hosts";
import { UsageError } from "../src/args";

let stdout = "";
let stderr = "";
beforeEach(() => {
  stdout = "";
  stderr = "";
  vi.mocked(checkDomain).mockClear();
  vi.mocked(checkSsh).mockClear();
  vi.spyOn(process.stdout, "write").mockImplementation((s: string | Uint8Array) => ((stdout += String(s)), true));
  vi.spyOn(process.stderr, "write").mockImplementation((s: string | Uint8Array) => ((stderr += String(s)), true));
  vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void (stdout += a.join(" ") + "\n"));
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void (stderr += a.join(" ") + "\n"));
});
afterEach(() => vi.restoreAllMocks());

function hostsFile(text: string): string {
  const dir = mkdtempSync(join(tmpdir(), "pqe-hosts-"));
  const p = join(dir, "hosts.txt");
  writeFileSync(p, text);
  return p;
}

describe("hosts files", () => {
  it("parses one host per line with comments and blanks", () => {
    expect(parseHostsText("﻿# prod\nexample.com\n\n  https://api.example.com:8443/x  # API\r\nfoo.example.org\n#bar.example\n")).toEqual([
      "example.com",
      "https://api.example.com:8443/x",
      "foo.example.org",
    ]);
  });

  it("rejects a line with several words", () => {
    expect(() => parseHostsText("a.com b.com\n")).toThrow(UsageError);
    expect(() => parseHostsText("a.com b.com\n")).toThrow(/line 1/);
  });

  it("merges positionals and file, de-duplicating", () => {
    expect(collectHosts(["a.com", "B.com"], hostsFile("b.com\nc.com\n"))).toEqual(["a.com", "B.com", "c.com"]);
    expect(() => collectHosts([], "/nonexistent/hosts.txt")).toThrow(UsageError);
  });

  it("mapPool keeps order and limits concurrency", async () => {
    let inFlight = 0;
    let peak = 0;
    const out = await mapPool([5, 1, 4, 2, 3, 0], 2, async (n) => {
      peak = Math.max(peak, ++inFlight);
      await new Promise((r) => setTimeout(r, n * 3));
      inFlight--;
      return n * 10;
    });
    expect(out).toEqual([50, 10, 40, 20, 30, 0]);
    expect(peak).toBe(2);
  });
});

describe("pqe check with several hosts", () => {
  it("prints a summary table and a verdict", async () => {
    expect(await main(["check", "a.example.com", "old.example.com", "https://b.example.com:8443", "--no-color"])).toBe(0);
    expect(stdout).toMatch(/Host\s+Grade\s+PQ\s+Group\s+TLS\s+Cert key\s+Days/);
    expect(stdout).toMatch(/old\.example\.com\s+C\s+no\s+X25519/);
    expect(stdout).toMatch(/b\.example\.com:8443\s+A\s+yes\s+X25519MLKEM768\s+1\.3\s+EC P-256\s+60/);
    expect(stdout).toContain("2 of 3 hosts use post-quantum key exchange");
    expect(vi.mocked(checkDomain)).toHaveBeenCalledWith("b.example.com", { port: 8443 });
  });

  it("--fail-on-no-pq exits 1 when any host lacks PQ", async () => {
    expect(await main(["check", "a.example.com", "old.example.com", "--fail-on-no-pq"])).toBe(1);
    expect(stderr).toMatch(/1 host\(s\) without post-quantum/);
    expect(await main(["check", "a.example.com", "c.example.com", "--fail-on-no-pq"])).toBe(0);
  });

  it("unreachable hosts exit 1 and are listed", async () => {
    expect(await main(["check", "a.example.com", "down.example.com", "--no-color"])).toBe(1);
    expect(stdout).toMatch(/down\.example\.com\s+—\s+-\s+unreachable/);
    expect(stdout).toContain("down.example.com: connection refused");
    expect(stdout).toContain("(1 unreachable)");
  });

  it("--json prints an array; --file reads hosts", async () => {
    const f = hostsFile("# hosts\na.example.com\nold.example.com\n");
    expect(await main(["check", "--file", f, "--json"])).toBe(0);
    const arr = JSON.parse(stdout);
    expect(Array.isArray(arr)).toBe(true);
    expect(arr.map((r: { host: string }) => r.host)).toEqual(["a.example.com", "old.example.com"]);
  });

  it("a single host keeps the detailed report and object JSON", async () => {
    expect(await main(["check", "a.example.com", "--no-color"])).toBe(0);
    expect(stdout).toContain("post-quantum TLS check");
    expect(stdout).not.toMatch(/of 1 host/);
    stdout = "";
    await main(["check", "a.example.com", "--json"]);
    expect(Array.isArray(JSON.parse(stdout))).toBe(false);
    expect(await main(["check", "old.example.com", "--fail-on-no-pq"])).toBe(1);
  });

  it("validates usage", async () => {
    expect(await main(["check"])).toBe(2);
    expect(await main(["check", "a.com", "--concurrency", "99"])).toBe(2);
    expect(await main(["check", "--file", hostsFile("# nothing\n")])).toBe(2);
    expect(stderr).toMatch(/no hosts in/);
  });
});

describe("pqe ssh", () => {
  it("single host: detailed report, exit 0", async () => {
    expect(await main(["ssh", "git@a.example.com", "--no-color"])).toBe(0);
    expect(stdout).toContain("post-quantum SSH check");
    expect(stdout).toContain("PQ key exchange");
  });

  it("several hosts: table, verdict, --fail-on-no-pq", async () => {
    expect(await main(["ssh", "a.example.com", "old.example.com", "--no-color"])).toBe(0);
    expect(stdout).toMatch(/Host\s+Grade\s+PQ kex\s+Server\s+Weak/);
    expect(stdout).toMatch(/a\.example\.com\s+A\s+yes \(ML-KEM\)\s+OpenSSH_10\.0/);
    expect(stdout).toContain("1 of 2 SSH servers offer post-quantum key exchange");
    expect(await main(["ssh", "a.example.com", "old.example.com", "--fail-on-no-pq"])).toBe(1);
  });

  it("passes --port, --timeout and --allow-private through", async () => {
    await main(["ssh", "a.example.com", "--port", "2222", "--timeout", "3000", "--allow-private", "--json"]);
    expect(vi.mocked(checkSsh)).toHaveBeenCalledWith("a.example.com", { port: 2222, timeoutMs: 3000, allowPrivate: true });
    vi.mocked(checkSsh).mockClear();
    await main(["ssh", "a.example.com", "--json"]);
    expect(vi.mocked(checkSsh)).toHaveBeenCalledWith("a.example.com", {});
  });

  it("is in the main help", async () => {
    await main(["--help"]);
    expect(stdout).toMatch(/ssh <host>/);
  });
});
