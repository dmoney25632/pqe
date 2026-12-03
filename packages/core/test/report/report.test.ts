import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { toCBOM, toMarkdown, toSARIF } from "../../src/report";
import { scan, scanFiles } from "../../src/scanner";
import type { ScanResult } from "../../src/types";

const VULN = path.resolve(__dirname, "../../../../fixtures/vulnerable-app");

/* eslint-disable @typescript-eslint/no-explicit-any */
describe("reports", () => {
  let r: ScanResult;
  beforeAll(async () => {
    r = await scan({ root: VULN });
  });

  describe("CycloneDX 1.6 CBOM", () => {
    it("has the required top-level structure", () => {
      const bom = toCBOM(r) as any;
      expect(bom.bomFormat).toBe("CycloneDX");
      expect(bom.specVersion).toBe("1.6");
      expect(bom.version).toBe(1);
      expect(bom.serialNumber).toMatch(/^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(bom.metadata.tools.components[0].name).toBe("pqe");
      expect(() => JSON.stringify(bom)).not.toThrow();
    });

    it("describes every crypto asset with cryptoProperties and evidence", () => {
      const bom = toCBOM(r) as any;
      const assets = bom.components.filter((c: any) => c.type === "cryptographic-asset");
      expect(assets.length).toBeGreaterThan(20);
      const refs = new Set<string>();
      const primitives = new Set(["drbg", "mac", "block-cipher", "stream-cipher", "signature", "hash", "pke", "xof", "kdf", "key-agree", "kem", "ae", "combiner", "other", "unknown"]);
      for (const c of bom.components) {
        expect(refs.has(c["bom-ref"])).toBe(false);
        refs.add(c["bom-ref"]);
      }
      for (const c of assets) {
        expect(typeof c.name).toBe("string");
        expect(["algorithm", "certificate", "protocol", "related-crypto-material"]).toContain(c.cryptoProperties.assetType);
        if (c.cryptoProperties.assetType === "algorithm") {
          expect(primitives.has(c.cryptoProperties.algorithmProperties.primitive)).toBe(true);
          expect(c.cryptoProperties.algorithmProperties.nistQuantumSecurityLevel).toBeGreaterThanOrEqual(0);
          expect(c.cryptoProperties.algorithmProperties.nistQuantumSecurityLevel).toBeLessThanOrEqual(6);
        }
        expect(c.evidence.occurrences.length).toBeGreaterThan(0);
        for (const o of c.evidence.occurrences) {
          expect(typeof o.location).toBe("string");
          expect(o.line).toBeGreaterThan(0);
        }
      }
      const rsa1024 = assets.find((c: any) => c.name === "RSA-1024" && c.cryptoProperties.assetType === "algorithm");
      expect(rsa1024.cryptoProperties.algorithmProperties).toMatchObject({ primitive: "pke", parameterSetIdentifier: "1024", nistQuantumSecurityLevel: 0 });
      const key = assets.find((c: any) => c.cryptoProperties.assetType === "related-crypto-material");
      expect(key.cryptoProperties.relatedCryptoMaterialProperties.type).toMatch(/^(private|public)-key$/);
      expect(bom.components.some((c: any) => c.type === "library" && c.name === "node-forge")).toBe(true);
    });

    it("works for an empty scan", () => {
      const bom = toCBOM(scanFiles([])) as any;
      expect(bom.components).toEqual([]);
    });
  });

  describe("SARIF 2.1.0", () => {
    it("has tool.driver.rules and results with locations", () => {
      const sarif = toSARIF(r) as any;
      expect(sarif.version).toBe("2.1.0");
      expect(sarif.$schema).toContain("sarif");
      const run = sarif.runs[0];
      expect(run.tool.driver.name).toBe("pqe");
      expect(run.tool.driver.rules.length).toBeGreaterThan(10);
      expect(run.results).toHaveLength(r.findings.length);
      const ruleIds = run.tool.driver.rules.map((x: any) => x.id);
      expect(new Set(ruleIds).size).toBe(ruleIds.length);
      for (const res of run.results) {
        expect(ruleIds[res.ruleIndex]).toBe(res.ruleId);
        expect(["error", "warning", "note"]).toContain(res.level);
        expect(res.message.text.length).toBeGreaterThan(0);
        const loc = res.locations[0].physicalLocation;
        expect(loc.artifactLocation.uri).not.toMatch(/^\//);
        expect(loc.artifactLocation.uriBaseId).toBe("%SRCROOT%");
        expect(loc.region.startLine).toBeGreaterThan(0);
        expect(loc.region.startColumn).toBeGreaterThan(0);
        expect(typeof res.partialFingerprints["pqeFindingId/v1"]).toBe("string");
      }
      for (const rule of run.tool.driver.rules) {
        expect(rule.shortDescription.text.length).toBeGreaterThan(0);
        expect(rule.help.text.length).toBeGreaterThan(0);
        if (rule.properties["security-severity"]) expect(Number(rule.properties["security-severity"])).toBeGreaterThan(0);
      }
      expect(run.originalUriBaseIds["%SRCROOT%"].uri).toMatch(/^file:\/\/.*\/$/);
      const crit = run.results.find((x: any) => x.properties.severity === "critical");
      expect(crit.level).toBe("error");
    });
  });

  describe("Markdown", () => {
    it("leads with grade and headline and lists findings by severity", () => {
      const md = toMarkdown(r);
      expect(md.startsWith("# Post-quantum readiness report")).toBe(true);
      expect(md).toContain(`**Grade ${r.summary.grade}**`);
      expect(md).toContain(r.summary.headline);
      expect(md).toContain("### Critical");
      expect(md).toContain("## Cryptography inventory");
      expect(md).toContain("`src/crypto/keys.js:9`");
    });
    it("handles a clean result", () => {
      const md = toMarkdown(scanFiles([{ path: "a.ts", content: "export const x = 1;\n" }]));
      expect(md).toContain("No cryptography found");
      expect(md).not.toContain("## Findings to fix");
    });
  });
});
