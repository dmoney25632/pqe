import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { parseArgs } from "../src/args";
import { runScan } from "../src/commands/scan";

const RSA_JS = `const crypto = require("crypto");\ncrypto.generateKeyPairSync("rsa", { modulusLength: 2048 });\n`;

let stdout = "";
let stderr = "";
beforeEach(() => {
  stdout = "";
  stderr = "";
  vi.spyOn(process.stdout, "write").mockImplementation((s: string | Uint8Array) => ((stdout += String(s)), true));
  vi.spyOn(process.stderr, "write").mockImplementation((s: string | Uint8Array) => ((stderr += String(s)), true));
});
afterEach(() => vi.restoreAllMocks());

describe("optional-value flags", () => {
  const spec = { baseline: { type: "optional" }, x: { type: "boolean" } } as const;
  it("takes a value with = or a following .json path, otherwise true; --no-x is false", () => {
    expect(parseArgs(["--baseline"], spec).flags.baseline).toBe(true);
    expect(parseArgs(["--baseline=b.txt"], spec).flags.baseline).toBe("b.txt");
    expect(parseArgs(["--baseline", "/tmp/b.json"], spec).flags.baseline).toBe("/tmp/b.json");
    const p = parseArgs(["--baseline", "src"], spec);
    expect(p.flags.baseline).toBe(true);
    expect(p.positionals).toEqual(["src"]);
    expect(parseArgs(["--no-baseline"], spec).flags.baseline).toBe(false);
  });
});

describe("pqe scan baselines (real scanner)", () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "pqe-cli-baseline-"));
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(join(dir, "src/a.js"), RSA_JS);
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("--fail-on high fails before a baseline exists", async () => {
    expect(await runScan([dir, "--fail-on", "high", "--json"])).toBe(1);
  });

  it("--write-baseline <file> then --baseline <file> --fail-on high passes; a new finding fails again", async () => {
    const file = join(dir, "custom-baseline.json");
    expect(await runScan([dir, "--write-baseline", file, "--fail-on", "high", "-q"])).toBe(0);
    const b = JSON.parse(readFileSync(file, "utf8"));
    expect(b).toMatchObject({ version: 1, tool: "pqe" });
    expect(b.fingerprints.length).toBeGreaterThan(0);
    expect(b.fingerprints[0]).toHaveProperty("fingerprint");
    expect(b.fingerprints[0]).toHaveProperty("ruleId");
    expect(b.fingerprints[0]).toHaveProperty("file", "src/a.js");

    stdout = "";
    expect(await runScan([dir, "--baseline", file, "--fail-on", "high", "--json"])).toBe(0);
    const r = JSON.parse(stdout);
    expect(r.findings).toEqual([]);
    expect(r.suppressed.baseline).toBe(b.fingerprints.length);

    // Lines shift: still accepted.
    writeFileSync(join(dir, "src/a.js"), "// header\n\n" + RSA_JS);
    expect(await runScan([dir, "--baseline", file, "--fail-on", "high", "--json"])).toBe(0);

    // A new finding is not in the baseline.
    writeFileSync(join(dir, "src/b.js"), RSA_JS);
    expect(await runScan([dir, "--baseline", file, "--fail-on", "high", "--json"])).toBe(1);
    rmSync(join(dir, "src/b.js"));
  });

  it("uses .pqe-baseline.json at the scan root automatically, unless --no-baseline", async () => {
    expect(await runScan([dir, "--write-baseline", "-q"])).toBe(0);
    expect(existsSync(join(dir, ".pqe-baseline.json"))).toBe(true);
    expect(await runScan([dir, "--fail-on", "high", "-q"])).toBe(0);
    expect(await runScan([dir, "--fail-on", "high", "--no-baseline", "-q"])).toBe(1);
  });

  it("prints the suppressed count, and --show-suppressed lists them", async () => {
    stdout = "";
    await runScan([dir, "--no-color"]);
    expect(stdout).toMatch(/\d+ findings? suppressed \(0 inline, \d+ baseline\)/);
    stdout = "";
    await runScan([dir, "--no-color", "--show-suppressed"]);
    expect(stdout).toContain("SUPPRESSED");
    expect(stdout).toContain("baseline");
  });

  it("SARIF output marks baselined results as externally suppressed", async () => {
    stdout = "";
    await runScan([dir, "--sarif"]);
    const results = JSON.parse(stdout).runs[0].results as { suppressions?: { kind: string }[] }[];
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((x) => x.suppressions?.[0]?.kind === "external")).toBe(true);
  });

  it("a missing or invalid explicit baseline is a usage error", async () => {
    await expect(runScan([dir, "--baseline", join(dir, "nope.json")])).rejects.toThrow(/no such file/);
    writeFileSync(join(dir, "bad.json"), "{}");
    await expect(runScan([dir, "--baseline", join(dir, "bad.json")])).rejects.toThrow(/Invalid baseline/);
  });
});
