import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { crc32, createZip } from "../src/lib/zip";

describe("createZip", () => {
  it("computes the standard CRC-32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("writes an archive that unzip extracts byte-for-byte", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "pqe-zip-"));
    const big = "post-quantum ".repeat(500);
    const zip = createZip([
      { name: "skill/SKILL.md", data: new TextEncoder().encode(big) },
      { name: "skill/references/a.md", data: new TextEncoder().encode("x") },
    ]);
    writeFileSync(path.join(dir, "s.zip"), zip);
    execFileSync("unzip", ["-q", "s.zip"], { cwd: dir });
    expect(readFileSync(path.join(dir, "skill/SKILL.md"), "utf8")).toBe(big);
    expect(readFileSync(path.join(dir, "skill/references/a.md"), "utf8")).toBe("x");
  });
});
