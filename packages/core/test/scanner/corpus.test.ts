import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { scan } from "../../src/scanner";
import { severityRank } from "../../src/scanner/severity";
import type { ScanResult, Severity } from "../../src/types";

const FIXTURES = path.resolve(__dirname, "../../../../fixtures");
const VULN = path.join(FIXTURES, "vulnerable-app");
const CLEAN = path.join(FIXTURES, "clean-app");

interface Expected {
  file: string;
  line: number;
  algorithmId: string;
  minSeverity: Severity;
}
const manifest = JSON.parse(readFileSync(path.join(VULN, "EXPECTED.json"), "utf8")) as { mustNotReport: string[]; findings: Expected[] };

describe("vulnerable-app corpus", () => {
  let result: ScanResult;
  beforeAll(async () => {
    result = await scan({ root: VULN });
  });

  it("has 100% recall on EXPECTED.json (file, line, algorithm, minimum severity)", () => {
    const missing: string[] = [];
    const tooLow: string[] = [];
    for (const e of manifest.findings) {
      const hits = result.findings.filter((f) => f.file === e.file && f.line === e.line && f.algorithmId === e.algorithmId);
      if (hits.length === 0) missing.push(`${e.file}:${e.line} ${e.algorithmId}`);
      else if (!hits.some((f) => severityRank(f.severity) >= severityRank(e.minSeverity))) tooLow.push(`${e.file}:${e.line} ${e.algorithmId} got ${hits.map((h) => h.severity).join(",")} want >= ${e.minSeverity}`);
    }
    expect(missing).toEqual([]);
    expect(tooLow).toEqual([]);
    expect(manifest.findings.length).toBeGreaterThan(100);
  });

  it("reports no actionable finding that is not labelled (precision on the corpus)", () => {
    const labelled = new Set(manifest.findings.map((e) => `${e.file}:${e.line}:${e.algorithmId}`));
    const extra = result.findings
      .filter((f) => f.severity !== "info")
      .filter((f) => !labelled.has(`${f.file}:${f.line}:${f.algorithmId}`))
      .map((f) => `${f.file}:${f.line} ${f.algorithmId} ${f.severity} (${f.ruleId})`);
    expect(extra).toEqual([]);
  });

  it("keeps EXPECTED.json in sync with the pqe-expect markers in the fixture files", () => {
    const markers: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { if (e.name !== "node_modules" && e.name !== "ignored") walk(p); continue; }
        if (e.name.endsWith(".local.js")) continue;
        readFileSync(p, "utf8").split("\n").forEach((l, i) => {
          const m = l.match(/pqe-expect(-next-line)?:\s*(.+)$/);
          if (!m) return;
          for (const t of m[2]!.trim().split(/\s+/)) markers.push(`${path.relative(VULN, p)}:${i + 1 + (m[1] ? 1 : 0)}:${t}`);
        });
      }
    };
    walk(VULN);
    const listed = new Set(manifest.findings.map((e) => `${e.file}:${e.line}:${e.algorithmId}@${e.minSeverity}`));
    expect(markers.filter((m) => !listed.has(m))).toEqual([]);
  });

  it("respects .gitignore and always skips node_modules", () => {
    for (const prefix of manifest.mustNotReport) {
      expect(result.findings.filter((f) => f.file.startsWith(prefix))).toEqual([]);
    }
  });

  it("lowers severity in tests/examples and marks them", () => {
    const t = result.findings.find((f) => f.file === "test/keys.test.js");
    expect(t?.inTestOrVendor).toBe(true);
    expect(t?.severity).toBe("medium"); // rsa-1024 is high in production code
    const demo = result.findings.find((f) => f.file === "python/examples/demo.py");
    expect(demo?.severity).toBe("high"); // x25519 key exchange is critical in production code
  });

  it("lowers MD5/SHA-1 used for ETags / cache keys but not for passwords", () => {
    const etag = result.findings.find((f) => f.file === "src/util/cache.js" && f.algorithmId === "md5")!;
    expect(etag.severity).toBe("low");
    expect(etag.confidence).toBe("low");
    const pw = result.findings.find((f) => f.file === "src/crypto/keys.js" && f.algorithmId === "md5")!;
    expect(pw.severity).toBe("high");
    const unsafe = result.findings.find((f) => f.file === "python/app/crypto_utils.py" && f.line === 50)!;
    expect(unsafe.severity).toBe("low");
  });

  it("scores a vulnerable repo F with a plain headline", () => {
    expect(result.summary.grade).toBe("F");
    expect(result.summary.headline).toMatch(/^\d+ places use public-key crypto .* quantum computer could break; \d+ are key exchange or encryption \(urgent\)/);
    expect(result.summary.findings).toBe(result.findings.length);
    expect(result.inventory.find((i) => i.algorithmId === "rsa")!.count).toBeGreaterThan(5);
  });

  it("never leaks key material into snippets", () => {
    for (const f of result.findings) {
      expect(f.snippet.length).toBeLessThanOrEqual(200);
      expect(f.snippet).not.toMatch(/[A-Za-z0-9+/]{48,}/);
    }
    const key = result.findings.find((f) => f.file === "certs/server.key")!;
    expect(key.snippet).toBe("-----BEGIN RSA PRIVATE KEY-----");
  });

  it("reads certificates for key type, size and signature hash", () => {
    const legacy = result.findings.filter((f) => f.file === "certs/legacy-partner.crt").map((f) => f.algorithmId).sort();
    expect(legacy).toEqual(["rsa-1024", "sha1"]);
    expect(result.findings.find((f) => f.file === "certs/server.crt")!.title).toContain("2048");
    expect(result.findings.find((f) => f.file === "certs/internal-ca.crt")!.algorithmId).toBe("x509-ec-cert");
  });

  it("is deterministic: same ids in the same order on a second run", async () => {
    const again = await scan({ root: VULN });
    expect(again.findings.map((f) => f.id)).toEqual(result.findings.map((f) => f.id));
    const sorted = [...result.findings].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line || a.column - b.column));
    expect(sorted.map((f) => `${f.file}:${f.line}:${f.column}`)).toEqual(result.findings.map((f) => `${f.file}:${f.line}:${f.column}`));
    for (const f of result.findings) expect(f.id).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe("clean-app corpus", () => {
  let result: ScanResult;
  beforeAll(async () => {
    result = await scan({ root: CLEAN });
  });

  it("produces no actionable findings", () => {
    const bad = result.findings.filter((f) => f.severity !== "info").map((f) => `${f.file}:${f.line} ${f.algorithmId} ${f.severity}`);
    expect(bad).toEqual([]);
  });

  it("gives credit for post-quantum crypto and grades A", () => {
    const pq = result.findings.filter((f) => f.quantumRisk === "pq-safe").map((f) => f.algorithmId);
    expect(pq).toEqual(expect.arrayContaining(["ml-kem-768", "ml-dsa-65", "x25519mlkem768", "pq-library", "x509-pq-cert"]));
    expect(result.summary.grade).toBe("A");
    expect(result.summary.score).toBe(100);
    expect(result.summary.headline).toMatch(/No quantum-vulnerable cryptography found/);
  });

  it("does not read Markdown or text docs that discuss RSA", () => {
    expect(result.findings.filter((f) => f.file.startsWith("docs/"))).toEqual([]);
  });
});
