import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Finding } from "@pqe/core";

vi.mock("@pqe/core", async (orig) => {
  const real = await orig<typeof import("@pqe/core")>();
  const m = await import("../../core/test/mcp/mocks");
  return {
    ...real,
    scan: vi.fn(async (o: { root: string }) => m.makeResult(o.root, 30)),
    toSARIF: () => ({ version: "2.1.0", runs: [] }),
    toCBOM: () => ({ bomFormat: "CycloneDX" }),
    toMarkdown: () => "# md report\n",
    checkDomain: vi.fn(async (host: string) => ({ ...m.DOMAIN, host })),
  };
});

import { scan } from "@pqe/core";
import { main } from "../src/index";
import { formatFromPath } from "../src/commands/scan";
import { renderScan } from "../src/render";
import { colors, visibleLength } from "../src/ui";
import { makeResult } from "../../core/test/mcp/mocks";

let stdout = "";
let stderr = "";
beforeEach(() => {
  stdout = "";
  stderr = "";
  vi.spyOn(process.stdout, "write").mockImplementation((s: string | Uint8Array) => ((stdout += String(s)), true));
  vi.spyOn(process.stderr, "write").mockImplementation((s: string | Uint8Array) => ((stderr += String(s)), true));
  vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void (stdout += a.join(" ") + "\n"));
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void (stderr += a.join(" ") + "\n"));
});
afterEach(() => vi.restoreAllMocks());

describe("pqe scan", () => {
  it("prints a short report by default: grade, verdict, buckets, top issues", async () => {
    expect(await main(["scan", "."])).toBe(0);
    expect(stdout).toContain("Grade D");
    expect(stdout).toContain("Needs work");
    expect(stdout).toContain("What pqe found");
    expect(stdout).toContain("Top issues");
    expect(stdout).toContain("pqe scan --details");
    expect(stdout).not.toContain("CRITICAL"); // no per-severity, per-line listing by default
    expect(stdout).not.toMatch(/^\s+why\s/m);
  });

  it("--details prints every finding with why and fix", async () => {
    expect(await main(["scan", ".", "--details"])).toBe(0);
    expect(stdout).toContain("CRITICAL");
    expect(stdout).toMatch(/src\/a\.ts:3:1/);
    expect(stdout).toContain("why");
    expect(stdout).toContain("fix");
  });

  it("--fail-on high exits 1, --fail-on none exits 0", async () => {
    expect(await main(["scan", ".", "--fail-on", "high"])).toBe(1);
    expect(stderr).toContain("--fail-on high");
    expect(await main(["scan", ".", "--fail-on", "none"])).toBe(0);
  });

  it("--json prints only JSON to stdout", async () => {
    expect(await main(["scan", ".", "--json"])).toBe(0);
    expect(JSON.parse(stdout).summary.grade).toBe("D");
  });

  it("passes filters to the scanner", async () => {
    await main(["scan", ".", "--min-severity", "high", "--no-tests", "--exclude", "vendor/**"]);
    expect(vi.mocked(scan)).toHaveBeenLastCalledWith(
      expect.objectContaining({ minSeverity: "high", includeTests: false, exclude: ["vendor/**"] }),
    );
  });

  it("-o writes the file, inferring format from the extension", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pqe-cli-"));
    expect(await main(["scan", ".", "-o", join(dir, "out.sarif")])).toBe(0);
    expect(JSON.parse(readFileSync(join(dir, "out.sarif"), "utf8")).version).toBe("2.1.0");
    expect(await main(["scan", ".", "--cbom", "-o", join(dir, "x.json")])).toBe(0);
    expect(JSON.parse(readFileSync(join(dir, "x.json"), "utf8")).bomFormat).toBe("CycloneDX");
  });

  it("rejects bad input with exit 2", async () => {
    expect(await main(["scan", ".", "--min-severity", "huge"])).toBe(2);
    expect(await main(["scan", ".", "--json", "--sarif"])).toBe(2);
    expect(await main(["scan", "/no/such/path"])).toBe(2);
    expect(await main(["frobnicate"])).toBe(2);
  });

  it("formatFromPath", () => {
    expect(formatFromPath("a.sarif")).toBe("sarif");
    expect(formatFromPath("cbom.json")).toBe("cbom");
    expect(formatFromPath("x.cdx.json")).toBe("cbom");
    expect(formatFromPath("r.md")).toBe("md");
    expect(formatFromPath("r.json")).toBe("json");
    expect(formatFromPath("r.txt")).toBeUndefined();
  });
});

describe("summary view", () => {
  it("buckets findings and groups issues by algorithm and job", async () => {
    const { bucketOf, issueGroups } = await import("../src/summary");
    const f = (algorithmId: string, primitive: string, quantumRisk: Finding["quantumRisk"], severity: Finding["severity"] = "high", inTestOrVendor = false) =>
      ({ algorithmId, primitive, quantumRisk, severity, inTestOrVendor, ruleId: "r" }) as unknown as Finding;
    expect(bucketOf(f("ecdh", "key-exchange", "broken"))).toBe("first");
    expect(bucketOf(f("rsa", "signature", "broken"))).toBe("plan");
    expect(bucketOf(f("md5", "hash", "classically-broken"))).toBe("now");
    expect(bucketOf(f("ml-kem-768", "key-exchange", "pq-safe"))).toBe("good");
    expect(bucketOf(f("crypto-library", "key-material", "safe"))).toBeUndefined();
    const groups = issueGroups([
      f("rsa", "signature", "broken", "critical"),
      f("md5", "hash", "classically-broken", "medium"),
      f("ecdh", "key-exchange", "broken", "high", true),
      f("ecdh", "key-exchange", "broken", "high", true),
      f("ml-kem-768", "key-exchange", "pq-safe", "info"),
    ]);
    expect(groups.map((g) => g.key)).toEqual(["ecdh|key-exchange", "md5|hash", "rsa|signature"]);
    expect(groups[0]!.findings).toHaveLength(2);
  });

  it("has no ANSI codes when colour is off", async () => {
    const { renderScanSummary } = await import("../src/summary");
    const out = renderScanSummary(makeResult("/repo", 40), colors(false), { cwd: "/repo" });
    expect(out).not.toMatch(/\x1b\[/);
    expect(out).toContain("Top issues");
  });
});

describe("rendering", () => {
  it("has no ANSI codes when colour is off, and caps groups", () => {
    const out = renderScan(makeResult("/repo", 40), colors(false), { cwd: "/repo" });
    expect(out).not.toMatch(/\x1b\[/);
    expect(out).toContain("more high findings");
    expect(visibleLength(colors(true).red("abc"))).toBe(3);
  });
});

describe("other commands", () => {
  it("--version and --help", async () => {
    expect(await main(["--version"])).toBe(0);
    expect(stdout.trim()).toMatch(/^\d+\.\d+\.\d+/);
    expect(await main(["--help"])).toBe(0);
    expect(stdout).toContain("pqe <command>");
  });
  it("check renders a domain result", async () => {
    expect(await main(["check", "https://example.com/"])).toBe(0);
    expect(stdout).toContain("example.com");
    expect(stdout).toContain("PQ key exchange");
  });
  it("check --json", async () => {
    expect(await main(["check", "example.com", "--json"])).toBe(0);
    expect(JSON.parse(stdout).host).toBe("example.com");
  });
  it("learn lists without crashing", async () => {
    expect(await main(["learn"])).toBe(0);
  });
});

describe("Next: pqe explain suggestion", () => {
  it("suggests the most urgent at-risk algorithm, never a post-quantum one", async () => {
    const { mostUrgentAlgorithm } = await import("../src/render");
    const f = (algorithmId: string, severity: Finding["severity"], quantumRisk: Finding["quantumRisk"]) => ({ algorithmId, severity, quantumRisk }) as Finding;
    const pq = Array.from({ length: 50 }, () => f("x25519mlkem768", "info", "pq-safe"));
    expect(mostUrgentAlgorithm([...pq, f("rsa", "high", "broken"), f("rsa", "high", "broken"), f("ecdh", "critical", "broken")])).toBe("ecdh");
    expect(mostUrgentAlgorithm([...pq, f("md5", "medium", "classically-broken"), f("rsa", "medium", "broken"), f("rsa", "medium", "broken")])).toBe("rsa");
    expect(mostUrgentAlgorithm([...pq, f("sha256", "info", "safe")])).toBeUndefined();
  });
});
