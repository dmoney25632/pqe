import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { toCBOM, toMarkdown, toSARIF } from "../../src/report";
import { createBaseline, parseBaseline, parseIgnoreDirective, scan, scanFiles } from "../../src/scanner";

const RSA = `crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });`;
const ECDH = `crypto.createECDH("prime256v1");`;
const js = (...lines: string[]) => `const crypto = require("crypto");\n${lines.join("\n")}\n`;
const one = (content: string, file = "src/a.js", opts = {}) => scanFiles([{ path: file, content }], opts);

describe("parseIgnoreDirective", () => {
  it("parses bare, reason, filter and filter + reason forms", () => {
    expect(parseIgnoreDirective("x() // pqe-ignore")).toMatchObject({ filters: [] });
    expect(parseIgnoreDirective("x() // pqe-ignore")!.reason).toBeUndefined();
    expect(parseIgnoreDirective("# pqe-ignore: legacy partner API, tracked in JIRA-12")).toMatchObject({ filters: [], reason: "legacy partner API, tracked in JIRA-12" });
    expect(parseIgnoreDirective("/* pqe-ignore[RSA] */")).toMatchObject({ filters: ["rsa"] });
    expect(parseIgnoreDirective("/* pqe-ignore[RSA] */")!.reason).toBeUndefined();
    expect(parseIgnoreDirective("<!-- pqe-ignore[js.crypto.x, ecdh] partner needs it -->")).toMatchObject({ filters: ["js.crypto.x", "ecdh"], reason: "partner needs it" });
  });
  it("matches the whole token only", () => {
    expect(parseIgnoreDirective("// pqe-ignored")).toBeUndefined();
    expect(parseIgnoreDirective("// my-pqe-ignore")).toBeUndefined();
    expect(parseIgnoreDirective("// pqe-expect: rsa@high")).toBeUndefined();
  });
  it("is fast on hostile lines", () => {
    const t = performance.now();
    parseIgnoreDirective("pqe-ignore[" + "a,".repeat(100_000));
    parseIgnoreDirective("pqe-ignorex".repeat(20_000) + " pqe-ignore: " + " ".repeat(100_000) + "*/".repeat(1000));
    expect(performance.now() - t).toBeLessThan(500);
  });
});

describe("inline pqe-ignore", () => {
  it("suppresses a finding on the same line", () => {
    const r = one(js(`${RSA} // pqe-ignore: legacy partner API`, ECDH));
    expect(r.findings.map((f) => f.algorithmId)).toEqual(["ecdh"]);
    expect(r.suppressed).toMatchObject({ inline: 1, baseline: 0 });
    expect(r.suppressed!.findings[0]!.suppression).toEqual({ kind: "inline", reason: "legacy partner API" });
  });

  it("suppresses a finding on the line below a comment-only directive", () => {
    for (const comment of ["// pqe-ignore", "  /* pqe-ignore: why */", "# pqe-ignore", "-- pqe-ignore", "; pqe-ignore", "<!-- pqe-ignore -->"]) {
      const r = one(js(comment, RSA));
      expect(r.findings.filter((f) => f.algorithmId === "rsa"), comment).toEqual([]);
      expect(r.suppressed!.inline, comment).toBe(1);
    }
  });

  it("works with Python and YAML comment styles", () => {
    const py = scanFiles([{ path: "a.py", content: `from cryptography.hazmat.primitives.asymmetric import rsa\nk = rsa.generate_private_key(public_exponent=65537, key_size=2048)  # pqe-ignore: HSM migration Q3\n` }]);
    expect(py.findings.filter((f) => f.algorithmId === "rsa")).toEqual([]);
    expect(py.suppressed!.inline).toBeGreaterThan(0);
  });

  it("does not let a directive on a code line reach the next line", () => {
    const r = one(js(`${RSA} // pqe-ignore`, RSA));
    expect(r.findings.filter((f) => f.algorithmId === "rsa")).toHaveLength(1);
    expect(r.findings[0]!.line).toBe(3);
  });

  it("only applies to the line directly above", () => {
    const r = one(js("// pqe-ignore", "", RSA));
    expect(r.findings.filter((f) => f.algorithmId === "rsa")).toHaveLength(1);
  });

  it("a filter that does not match keeps the finding", () => {
    const r = one(js(`${RSA} // pqe-ignore[ecdh]`));
    expect(r.findings.filter((f) => f.algorithmId === "rsa")).toHaveLength(1);
    expect(r.suppressed!.inline).toBe(0);
  });

  it("filters match algorithm ids, families, rule ids and rule-id prefixes", () => {
    const rsa = one(js(RSA)).findings.find((f) => f.algorithmId === "rsa")!;
    for (const filter of ["rsa", "RSA", rsa.ruleId, rsa.ruleId.split(".").slice(0, 2).join("."), "ecdh, rsa"]) {
      const r = one(js(`${RSA} // pqe-ignore[${filter}] reason`));
      expect(r.findings.filter((f) => f.algorithmId === "rsa"), filter).toEqual([]);
    }
  });

  it("suppressed findings leave the summary and CI gating but still count in the grade; showSuppressed keeps them marked", () => {
    const open = one(js(RSA));
    const hidden = one(js(`${RSA} // pqe-ignore`));
    expect(hidden.summary.findings).toBe(open.summary.findings - 1);
    expect(hidden.summary.score).toBe(open.summary.score);
    expect(hidden.summary.grade).toBe(open.summary.grade);
    const shown = one(js(`${RSA} // pqe-ignore`), "src/a.js", { showSuppressed: true });
    expect(shown.findings.some((f) => f.suppression?.kind === "inline")).toBe(true);
    expect(shown.summary).toEqual(hidden.summary);
    expect(shown.suppressed).toMatchObject({ inline: 1, baseline: 0, findings: [] });
  });
});

describe("fingerprints", () => {
  it("survive lines inserted above and re-indentation, and differ for repeated identical lines", () => {
    const a = one(js(RSA, RSA)).findings.filter((f) => f.algorithmId === "rsa");
    const b = one(js("// a new comment", "", "function x() {}", `    ${RSA}`, RSA)).findings.filter((f) => f.algorithmId === "rsa");
    expect(a).toHaveLength(2);
    expect(a[0]!.fingerprint).toMatch(/^[0-9a-f]{32}$/);
    expect(a[0]!.fingerprint).not.toBe(a[1]!.fingerprint);
    expect(b.map((f) => f.fingerprint)).toEqual(a.map((f) => f.fingerprint));
    // The line-based id does change: fingerprint is the stable one.
    expect(b[0]!.id).not.toBe(a[0]!.id);
  });

  it("change with the file", () => {
    expect(one(js(RSA), "a.js").findings[0]!.fingerprint).not.toBe(one(js(RSA), "b.js").findings[0]!.fingerprint);
  });
});

describe("baseline", () => {
  it("round-trips: findings in the baseline are suppressed, new ones are not", () => {
    const first = one(js(RSA));
    const b = parseBaseline(JSON.stringify(createBaseline(first)));
    expect(b.fingerprints.length).toBe(first.findings.length);
    const later = one(js("// moved down", RSA, ECDH), "src/a.js", { baseline: b });
    expect(later.findings.map((f) => f.algorithmId)).toEqual(["ecdh"]);
    expect(later.suppressed!.baseline).toBe(first.findings.length);
    expect(later.suppressed!.findings.every((f) => f.suppression?.kind === "baseline")).toBe(true);
  });

  it("keeps reasons from the previous baseline and leaves inline-suppressed findings out", () => {
    const r = one(js(RSA, `${ECDH} // pqe-ignore`));
    const prev = createBaseline(r);
    prev.fingerprints[0]!.reason = "accepted by security team";
    const next = createBaseline(one(js(RSA, `${ECDH} // pqe-ignore`), "src/a.js", { baseline: prev }), prev);
    expect(next.fingerprints).toEqual(prev.fingerprints);
    expect(next.fingerprints.some((e) => e.ruleId.includes("ecdh") || e.ruleId.includes("ECDH"))).toBe(false);
  });

  it("rejects files that are not pqe baselines", () => {
    expect(() => parseBaseline("nope")).toThrow(/JSON/);
    expect(() => parseBaseline(JSON.stringify({ tool: "other", version: 1, fingerprints: [] }))).toThrow(/not a pqe baseline/);
    expect(() => parseBaseline(JSON.stringify({ tool: "pqe", version: 2, fingerprints: [] }))).toThrow(/version/);
    expect(() => parseBaseline(JSON.stringify({ tool: "pqe", version: 1, fingerprints: [{}] }))).toThrow(/fingerprint/);
  });
});

describe("reports", () => {
  it("SARIF carries suppressed results with native suppressions (inSource / external)", () => {
    const base = createBaseline(one(js(ECDH)));
    const r = one(js(`${RSA} // pqe-ignore: partner API`, ECDH), "src/a.js", { baseline: base });
    const results = ((toSARIF(r).runs as Record<string, unknown>[])[0]!.results as { ruleId: string; suppressions?: { kind: string; justification?: string }[] }[]);
    const rsa = results.find((x) => x.ruleId === "pqe/rsa")!;
    const ecdh = results.find((x) => x.ruleId === "pqe/ecdh")!;
    expect(rsa.suppressions).toEqual([{ kind: "inSource", status: "accepted", justification: "partner API" }]);
    expect(ecdh.suppressions).toEqual([{ kind: "external", status: "accepted" }]);
    expect(results.filter((x) => !x.suppressions).length).toBe(r.findings.length);
  });

  it("CBOM still inventories suppressed crypto; Markdown says how many were suppressed", () => {
    const r = one(js(`${RSA} // pqe-ignore`));
    const names = (toCBOM(r).components as { name: string }[]).map((c) => c.name);
    expect(names.some((n) => /RSA/.test(n))).toBe(true);
    expect(r.inventory.some((i) => i.algorithmId === "rsa")).toBe(true);
    expect(toMarkdown(r)).toContain("1 finding suppressed (1 inline, 0 baseline)");
  });
});

describe(".pqeignore", () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), "pqe-ignore-"));
    const w = (rel: string, content: string) => {
      mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      writeFileSync(path.join(dir, rel), content);
    };
    w(".pqeignore", "# generated code\nlegacy/\n*.gen.js\n");
    w("src/a.js", js(RSA));
    w("src/b.gen.js", js(RSA));
    w("legacy/old.js", js(RSA));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("skips paths listed in .pqeignore at the scan root, merged with exclude", async () => {
    const r = await scan({ root: dir });
    expect([...new Set(r.findings.map((f) => f.file))]).toEqual(["src/a.js"]);
    const r2 = await scan({ root: dir, exclude: ["src/a.js"] });
    expect(r2.findings).toEqual([]);
  });

  it("scanFiles honours a supplied .pqeignore", () => {
    const r = scanFiles([
      { path: ".pqeignore", content: "legacy/\n" },
      { path: "legacy/a.js", content: js(RSA) },
      { path: "src/a.js", content: js(RSA) },
    ]);
    expect([...new Set(r.findings.map((f) => f.file))]).toEqual(["src/a.js"]);
  });
});

describe("headline with accepted findings", () => {
  it("says accepted findings still count towards the grade", async () => {
    const { headline } = await import("../../src/scanner/score");
    const pq = { ruleId: "x", quantumRisk: "pq-safe", severity: "info", primitive: "key-exchange" } as unknown as Parameters<typeof headline>[0][number];
    expect(headline([pq], 3, 2)).toMatch(/^No open quantum-vulnerable cryptography.*2 accepted findings .* still count towards the grade\.$/);
    expect(headline([pq], 3, 0)).toBe("No quantum-vulnerable cryptography found, and 1 post-quantum use was detected.");
  });
});
