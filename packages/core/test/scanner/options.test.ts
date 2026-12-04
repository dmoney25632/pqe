import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scan, scanFiles } from "../../src/scanner";
import { computeScore, headline } from "../../src/scanner/score";
import type { Finding } from "../../src/types";

const RSA_JS = `const crypto = require("crypto");\ncrypto.generateKeyPairSync("rsa", { modulusLength: 2048 });\n`;

describe("file walking and options", () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), "pqe-scan-"));
    const w = (rel: string, content: string) => {
      mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      writeFileSync(path.join(dir, rel), content);
    };
    w("src/a.js", RSA_JS);
    w("src/nested/.gitignore", "secret.js\n");
    w("src/nested/secret.js", RSA_JS);
    w("src/nested/ok.js", RSA_JS);
    w(".gitignore", "generated/\n");
    w("generated/out.js", RSA_JS);
    w("node_modules/lib/index.js", RSA_JS);
    w("dist/bundle.js", RSA_JS);
    w("vendor/thing/x.go", `package x\nimport "crypto/rsa"\nfunc k() { rsa.GenerateKey(nil, 2048) }\n`);
    w("test/a.test.js", RSA_JS);
    w("src/app.min.js", RSA_JS);
    w("src/long.js", `const x = "${"a".repeat(3000)}";\n` + RSA_JS);
    w("src/big.js", RSA_JS + "//" + "x".repeat(5000) + "\n");
    w("src/bin.js", "\u0000\u0001" + RSA_JS);
    w("src/excluded/e.js", RSA_JS);
    // symlink loop
    mkdirSync(path.join(dir, "loop"), { recursive: true });
    try { symlinkSync(path.join(dir, "loop"), path.join(dir, "loop", "again"), "dir"); } catch { /* platform without symlinks */ }
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("honours root and nested .gitignore, skips heavy dirs, binaries, minified and oversized files", async () => {
    const r = await scan({ root: dir, maxFileBytes: 4000, exclude: ["src/excluded/"] });
    const files = [...new Set(r.findings.map((f) => f.file))].sort();
    expect(files).toEqual(["src/a.js", "src/nested/ok.js", "test/a.test.js"]);
    expect(r.summary.filesSkipped).toBeGreaterThanOrEqual(3); // long (minified), big (size), bin (binary)
  });

  it("can scan an explicitly given vendor/dist directory as the root", async () => {
    const r = await scan({ root: path.join(dir, "vendor") });
    expect(r.findings.map((f) => f.file)).toEqual(["thing/x.go"]);
    expect(r.findings[0]!.inTestOrVendor).toBe(false); // relative to the root it is not vendored
  });

  it("scans a single file", async () => {
    const r = await scan({ root: path.join(dir, "src/a.js") });
    expect(r.findings.map((f) => f.file)).toEqual(["a.js"]);
  });

  it("includeTests=false drops test findings; minSeverity filters but keeps the grade honest", async () => {
    const noTests = await scan({ root: dir, includeTests: false });
    expect(noTests.findings.some((f) => f.inTestOrVendor)).toBe(false);
    const high = await scan({ root: dir, minSeverity: "critical" });
    expect(high.findings).toEqual([]);
    expect(high.summary.grade).not.toBe("A");
  });
});

describe("scanFiles", () => {
  it("uses '(memory)' as root and normalises paths", () => {
    const r = scanFiles([{ path: "./src\\x.js", content: RSA_JS }]);
    expect(r.root).toBe("(memory)");
    expect(r.findings[0]!.file).toBe("src/x.js");
    expect(r.tool.name).toBe("pqe");
  });

  it("skips files it cannot classify and counts scanned files", () => {
    const r = scanFiles([{ path: "image.png", content: "x" }, { path: "a.py", content: "print(1)\n" }]);
    expect(r.summary.filesScanned).toBe(1);
    expect(r.summary.headline).toBe("No cryptography found in 1 file.");
  });

  it("scans a 5,000-file repo quickly", () => {
    const files = Array.from({ length: 5000 }, (_, i) => ({
      path: `src/mod${i % 50}/file${i}.ts`,
      content: `import { createHash } from "node:crypto";\n// helper ${i}\nexport function f${i}(x: string) {\n  const parsable = x.split(",");\n  return createHash("sha256").update(parsable.join("")).digest("hex");\n}\n`.repeat(20),
    }));
    const t = Date.now();
    const r = scanFiles(files);
    const ms = Date.now() - t;
    expect(r.summary.filesScanned).toBe(5000);
    expect(ms).toBeLessThan(8000);
  }, 30_000); // the assertion above is the real budget; the test timeout only needs headroom on busy CI machines
});

describe("scoring", () => {
  const f = (severity: Finding["severity"], extra: Partial<Finding> = {}): Finding => ({
    id: "x", ruleId: "r", algorithmId: "rsa", title: "t", severity, quantumRisk: "broken", primitive: "key-exchange", file: "a", line: 1, column: 1,
    snippet: "", language: "javascript", confidence: "high", message: "", remediation: { summary: "", replaceWith: [] }, inTestOrVendor: false, ...extra,
  });

  it("only safe / pq-safe findings is an A with 100", () => {
    expect(computeScore([f("info", { quantumRisk: "pq-safe" }), f("info", { quantumRisk: "safe" })])).toEqual({ score: 100, grade: "A" });
  });
  it("a critical finding in production caps the grade at D", () => {
    const s = computeScore([f("critical")]);
    expect(s.score).toBeLessThanOrEqual(59);
    expect(["D", "F"]).toContain(s.grade);
  });
  it("many critical and high findings are an F", () => {
    expect(computeScore([...Array(10)].map(() => f("critical")).concat([...Array(10)].map(() => f("high")))).grade).toBe("F");
  });
  it("critical findings only in tests do not cap the score", () => {
    expect(computeScore([f("critical", { inTestOrVendor: true })]).score).toBeGreaterThan(59);
  });
  it("headline counts urgent key exchange", () => {
    expect(headline([f("critical"), f("high", { primitive: "signature" })], 2)).toBe(
      "2 places use public-key crypto (RSA, elliptic curves or Diffie-Hellman) that a quantum computer could break; 1 is key exchange or encryption (urgent).",
    );
  });
  it("headline counts an undersized RSA key as quantum-breakable too, never 'none found'", () => {
    const rsa1024 = f("high", { primitive: "public-key-encryption", quantumRisk: "classically-broken" });
    expect(headline([rsa1024], 1)).toBe(
      "1 place uses public-key crypto (RSA, elliptic curves or Diffie-Hellman) that a quantum computer could break; it is already breakable today too (key too small).",
    );
    expect(headline([rsa1024, f("high", { primitive: "signature" })], 1)).toBe(
      "2 places use public-key crypto (RSA, elliptic curves or Diffie-Hellman) that a quantum computer could break; 1 of them is already breakable today too (key too small).",
    );
  });
  it("headline keeps weak hashes separate from public-key crypto", () => {
    const md5 = f("high", { primitive: "hash", quantumRisk: "classically-broken" });
    expect(headline([md5], 1)).toMatch(/^No quantum-breakable public-key crypto found, but 1 place uses an algorithm already broken today/);
    expect(headline([f("critical"), md5], 1)).toMatch(/could break; 1 is key exchange or encryption \(urgent\); 1 more uses an algorithm already broken today\.$/);
    const rsa512 = f("high", { primitive: "signature", quantumRisk: "classically-broken" });
    expect(headline([rsa512, md5], 1)).toMatch(/^1 place uses public-key crypto .* could break; 2 places use algorithms already broken today\.$/);
  });
});
