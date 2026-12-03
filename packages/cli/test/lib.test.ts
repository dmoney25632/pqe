import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => vi.restoreAllMocks());

describe("library entry (import from \"pqe\")", () => {
  it("has no side effects on import: never runs the CLI or prints", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const exitBefore = process.exitCode;
    vi.resetModules();
    const lib = await import("../src/lib");
    expect(typeof lib.scanFiles).toBe("function");
    expect(log).not.toHaveBeenCalled();
    expect(err).not.toHaveBeenCalled();
    expect(out).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(exitBefore);
    // The CLI module (and its `main`) is not part of the library surface.
    expect("main" in lib).toBe(false);
  });

  it("does not import the CLI entry", () => {
    const src = readFileSync(fileURLToPath(new URL("../src/lib.ts", import.meta.url)), "utf8");
    expect(src).not.toMatch(/from\s+["']\.\/(index|commands|render|ui|args)/);
  });

  it("scanFiles finds RSA key generation in a snippet", async () => {
    const { scanFiles, toSARIF, toCBOM, getAlgorithm } = await import("../src/lib");
    const result = scanFiles([
      {
        path: "src/keys.js",
        content: `const crypto = require("node:crypto");\nconst { publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });\n`,
      },
    ]);
    const rsa = result.findings.find((f) => f.algorithmId === "rsa");
    expect(rsa).toBeDefined();
    expect(rsa!.file).toBe("src/keys.js");
    expect(rsa!.line).toBe(2);
    expect(rsa!.quantumRisk).toBe("broken");
    expect(result.summary.filesScanned).toBe(1);
    expect(["A", "B", "C", "D", "F"]).toContain(result.summary.grade);
    expect((toSARIF(result) as { version: string }).version).toBe("2.1.0");
    expect((toCBOM(result) as { bomFormat: string }).bomFormat).toBe("CycloneDX");
    expect(getAlgorithm("rsa")?.quantumRisk).toBe("broken");
  });

  it("exports the documented API", async () => {
    const lib = await import("../src/lib");
    expect(Object.keys(lib).sort()).toEqual(
      [
        "ALGORITHMS",
        "BASELINE_FILE",
        "BaselineError",
        "HostInputError",
        "IGNORE_FILE",
        "MIGRATION_GUIDES",
        "RECOMMENDED_KEX",
        "SSHD_KEX_LINE",
        "VERSION",
        "allFindings",
        "checkDomain",
        "checkSsh",
        "createBaseline",
        "findMigrationGuides",
        "getAlgorithm",
        "getMigrationGuide",
        "parseBaseline",
        "parseSshTarget",
        "registerPqeTools",
        "scan",
        "scanFiles",
        "suppressedLine",
        "toCBOM",
        "toMarkdown",
        "toSARIF",
      ].sort(),
    );
  });
});
