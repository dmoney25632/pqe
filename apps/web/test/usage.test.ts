import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanDetail, findingsBucket, mcpUsageEvents, recordUsage } from "@/lib/usage";

describe("mcpUsageEvents", () => {
  it("counts new sessions by client and each tool call by name", () => {
    expect(mcpUsageEvents({ jsonrpc: "2.0", id: 1, method: "initialize", params: { clientInfo: { name: "claude-ai", version: "1" } } })).toEqual([
      ["mcp:session", "claude-ai"],
    ]);
    expect(
      mcpUsageEvents([
        { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "scan_code", arguments: { code: "secret" } } },
        { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "check_domain" } },
        { jsonrpc: "2.0", id: 3, method: "tools/list" },
      ]),
    ).toEqual([
      ["mcp:tool", "scan_code"],
      ["mcp:tool", "check_domain"],
    ]);
  });

  it("ignores junk and never copies arguments", () => {
    expect(mcpUsageEvents(null)).toEqual([]);
    expect(mcpUsageEvents("x")).toEqual([]);
    expect(mcpUsageEvents({ method: "initialize", params: {} })).toEqual([["mcp:session", "unknown"]]);
    expect(mcpUsageEvents({ method: "tools/call", params: { name: 42 } })).toEqual([["mcp:tool", "other"]]);
    const events = mcpUsageEvents({ method: "tools/call", params: { name: "scan_code", arguments: { code: "MY_SECRET" } } });
    expect(JSON.stringify(events)).not.toContain("MY_SECRET");
  });
});

describe("cleanDetail", () => {
  it("keeps short labels and strips anything else", () => {
    expect(cleanDetail("A")).toBe("a");
    expect(cleanDetail("Claude Desktop")).toBe("claude-desktop");
    expect(cleanDetail("check:up")).toBe("check:up");
    expect(cleanDetail(undefined)).toBe("");
    expect(cleanDetail("<script>alert(1)</script>")).toBe("script-alert-1-script");
    expect(cleanDetail("x".repeat(200))).toHaveLength(40);
    expect(cleanDetail("!!!")).toBe("other");
  });
});

describe("findingsBucket", () => {
  it("groups counts so exact numbers aren't stored", () => {
    expect([0, 1, 5, 6, 20, 21, 500].map(findingsBucket)).toEqual(["0", "1-5", "1-5", "6-20", "6-20", "21+", "21+"]);
  });
});

describe("recordUsage", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("does nothing without DATABASE_URL", () => {
    vi.stubEnv("DATABASE_URL", "");
    expect(() => recordUsage(["check", "pq"], ["scan", "ts"], ["not-an-event", "x"])).not.toThrow();
  });
});
