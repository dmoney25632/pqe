import { afterEach, describe, expect, it, vi } from "vitest";
import { mcpUsageEvents, recordUsage } from "@/lib/usage";

describe("mcpUsageEvents", () => {
  it("counts a new session and each tool call by name", () => {
    expect(mcpUsageEvents({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} })).toEqual(["mcp:session"]);
    expect(
      mcpUsageEvents([
        { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "scan_code", arguments: { code: "secret" } } },
        { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "check_domain" } },
        { jsonrpc: "2.0", id: 3, method: "tools/list" },
      ]),
    ).toEqual(["mcp:scan_code", "mcp:check_domain"]);
  });

  it("ignores junk and never copies arguments", () => {
    expect(mcpUsageEvents(null)).toEqual([]);
    expect(mcpUsageEvents("x")).toEqual([]);
    expect(mcpUsageEvents({ method: "tools/call", params: { name: 42 } })).toEqual(["mcp:other"]);
    const events = mcpUsageEvents({ method: "tools/call", params: { name: "scan_code", arguments: { code: "MY_SECRET" } } });
    expect(JSON.stringify(events)).not.toContain("MY_SECRET");
  });
});

describe("recordUsage", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("does nothing without DATABASE_URL", () => {
    vi.stubEnv("DATABASE_URL", "");
    expect(() => recordUsage("check", "scan", "mcp:scan_code")).not.toThrow();
  });
});
