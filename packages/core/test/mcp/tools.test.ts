import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../../src/knowledge", async () => {
  const m = await import("./mocks");
  return {
    ALGORITHMS: m.ALGS,
    MIGRATION_GUIDES: m.GUIDES,
    getAlgorithm: (id: string) => m.ALGS.find((a) => a.id === id),
    getMigrationGuide: (id: string) => m.GUIDES.find((g) => g.id === id),
    findMigrationGuides: (q: { algorithmId?: string; language?: string }) =>
      m.GUIDES.filter((g) => (!q.algorithmId || g.from.includes(q.algorithmId)) && (!q.language || g.language === q.language)),
  };
});
vi.mock("../../src/scanner", async () => {
  const m = await import("./mocks");
  return {
    scan: vi.fn(async (o: { root: string }) => m.makeResult(o.root, 80)),
    scanFiles: vi.fn(() => ({ ...m.makeResult("(memory)"), root: "(memory)" })),
  };
});
vi.mock("../../src/report", () => ({
  toCBOM: () => ({ bomFormat: "CycloneDX", specVersion: "1.6", components: [{ name: "RSA" }] }),
  toSARIF: () => ({ version: "2.1.0", runs: [] }),
  toMarkdown: () => "# report",
}));
vi.mock("../../src/tls", async () => {
  const m = await import("./mocks");
  return { checkDomain: vi.fn(async (host: string, o?: { port?: number }) => ({ ...m.DOMAIN, host, port: o?.port ?? 443 })) };
});

import { registerPqeTools, parseHostInput } from "../../src/mcp";
import { clearLearnCache } from "../../src/mcp/learn";
import { scan } from "../../src/scanner";

async function connect(allowFilesystem: boolean, extra: { learnDir?: string; cwd?: string } = {}) {
  const server = new McpServer({ name: "pqe-test", version: "0.0.0" });
  registerPqeTools(server, { allowFilesystem, ...extra });
  const client = new Client({ name: "test-client", version: "0.0.0" });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(st), client.connect(ct)]);
  return client;
}

function textOf(r: unknown): string {
  const c = (r as { content: { type: string; text: string }[] }).content;
  return c.map((x) => x.text).join("\n");
}

let learnDir: string;
beforeAll(() => {
  learnDir = mkdtempSync(join(tmpdir(), "pqe-learn-"));
  writeFileSync(join(learnDir, "what-is-pqc.md"), "---\ntitle: \"What is PQC?\"\ndescription: Intro.\norder: 1\nlevel: beginner\n---\n\nPost-quantum crypto body.\n");
  writeFileSync(join(learnDir, "hndl.md"), "---\ntitle: Harvest now, decrypt later\ndescription: Why now.\norder: 2\nlevel: intermediate\n---\nHNDL body\n");
});
afterEach(() => clearLearnCache());

describe("tool registration", () => {
  it("local server exposes filesystem tools", async () => {
    const c = await connect(true);
    const names = (await c.listTools()).tools.map((t) => t.name).sort();
    expect(names).toEqual(["check_domain", "check_ssh", "explain_algorithm", "generate_cbom", "get_migration_guide", "pq_readiness_plan", "scan_code", "scan_path"]);
    const t = (await c.listTools()).tools.find((x) => x.name === "check_domain")!;
    expect(t.annotations?.openWorldHint).toBe(true);
    expect(t.annotations?.readOnlyHint).toBe(true);
    expect(t.description!.length).toBeGreaterThan(100);
  });

  it("remote server hides filesystem tools and the path arg", async () => {
    const c = await connect(false);
    const tools = (await c.listTools()).tools;
    expect(tools.map((t) => t.name)).not.toContain("scan_path");
    expect(tools.map((t) => t.name)).not.toContain("generate_cbom");
    expect(tools.map((t) => t.name)).not.toContain("check_ssh");
    const plan = tools.find((t) => t.name === "pq_readiness_plan")!;
    expect(Object.keys((plan.inputSchema as { properties: object }).properties)).not.toContain("path");
  });
});

describe("scan_path", () => {
  it("returns a short prioritised summary: fix first, groups, tests collapsed, next calls", async () => {
    const c = await connect(true, { cwd: "/" });
    const out = textOf(await c.callTool({ name: "scan_path", arguments: { path: "/tmp" } }));
    expect(out).toContain("grade D (42/100)");
    expect(out).toMatch(/## Fix first \(15 of 78 critical\/high findings in production code\)/);
    // The critical finding leads, with its replacement and guide id.
    const first = out.split("\n").find((l) => l.startsWith("- src/"))!;
    expect(first).toContain("src/a.ts:3 CRITICAL");
    expect(first).toContain("-> ML-KEM-768 KEM + AES-256-GCM | guide: node-rsa-to-ml-kem");
    expect(out).toMatch(/## Everything else \(64 findings/);
    expect(out).toMatch(/^- RSA \(encryption \/ key transport\) x63/m);
    expect(out).toContain("## Tests/fixtures/vendored code (1, collapsed");
    expect(out).toMatch(/## Next\n1\. get_migration_guide \{"id":"node-rsa-to-ml-kem"\}/);
    expect(out).toContain('scan_path {"path":"/tmp","offset":0,"limit":20}');
    expect(out).not.toContain("why:");
    expect(out.length).toBeLessThan(8000);
  });

  it("offset/limit switch to the paged detail view with why/fix", async () => {
    const c = await connect(true, { cwd: "/" });
    const page1 = textOf(await c.callTool({ name: "scan_path", arguments: { path: "/tmp", offset: 0 } }));
    expect(page1).toContain("## Findings 1-20 of 80, in fix order");
    expect(page1).toContain("why: RSA key pair generated");
    expect(page1).toContain("(guide: node-rsa-to-ml-kem)");
    expect(page1).toContain('scan_path {"path":"/tmp","offset":20,"limit":20}');
    const page2 = textOf(await c.callTool({ name: "scan_path", arguments: { path: "/tmp", offset: 50, limit: 50 } }));
    expect(page2).toContain("## Findings 51-80 of 80");
    expect(page2).not.toContain('"offset":100');
  });

  it("passes options through and supports formats", async () => {
    const c = await connect(true);
    await c.callTool({ name: "scan_path", arguments: { path: "/tmp", minSeverity: "high", exclude: ["x/**"], includeTests: false } });
    expect(vi.mocked(scan)).toHaveBeenLastCalledWith(expect.objectContaining({ minSeverity: "high", exclude: ["x/**"], includeTests: false }));
    const sarif = JSON.parse(textOf(await c.callTool({ name: "scan_path", arguments: { path: "/tmp", format: "sarif" } })));
    expect(sarif.version).toBe("2.1.0");
    const full = JSON.parse(textOf(await c.callTool({ name: "scan_path", arguments: { path: "/tmp", format: "full" } })));
    expect(full.findings).toHaveLength(80);
  });

  it("reports a missing path as a tool error", async () => {
    const c = await connect(true);
    const r = await c.callTool({ name: "scan_path", arguments: { path: "/definitely/not/here" } });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toContain("Path not found");
  });
});

describe("scan_code", () => {
  it("accepts a single snippet", async () => {
    const c = await connect(false);
    const out = textOf(await c.callTool({ name: "scan_code", arguments: { code: "x", filename: "a.ts" } }));
    expect(out).toContain("grade D");
  });
  it("errors without input", async () => {
    const c = await connect(false);
    const r = await c.callTool({ name: "scan_code", arguments: {} });
    expect(r.isError).toBe(true);
  });
});

describe("explain_algorithm", () => {
  it.each([
    ["RSA-2048", "# RSA (rsa)"],
    ["Kyber", "# ML-KEM-768"],
    ["ECDSA P-256", "# ECDSA (ecdsa)"],
    ["dilithium", "# ML-DSA-65"],
    ["md5", "# MD5"],
  ])("%s", async (q, expected) => {
    const c = await connect(false);
    const out = textOf(await c.callTool({ name: "explain_algorithm", arguments: { algorithm: q } }));
    expect(out).toContain(expected);
  });
  it("accepts name/id aliases and ends with next calls", async () => {
    const c = await connect(true);
    for (const args of [{ name: "RSA-2048" }, { id: "rsa" }]) {
      const out = textOf(await c.callTool({ name: "explain_algorithm", arguments: args }));
      expect(out).toContain("# RSA (rsa)");
      expect(out).toMatch(/## Next\n1\. get_migration_guide \{"algorithmId":"rsa"/);
    }
    expect((await c.callTool({ name: "explain_algorithm", arguments: {} })).isError).toBe(true);
  });
  it("teaches HNDL and warns against bigger keys for RSA", async () => {
    const c = await connect(false);
    const out = textOf(await c.callTool({ name: "explain_algorithm", arguments: { algorithm: "rsa" } }));
    expect(out).toMatch(/harvest now, decrypt later/i);
    expect(out).toContain("Bigger RSA/ECC/DH keys do not help");
    expect(out).toContain("https://pqe-indol.vercel.app/learn/why-rsa-breaks");
  });
  it("unknown names are an error with suggestions", async () => {
    const c = await connect(false);
    const r = await c.callTool({ name: "explain_algorithm", arguments: { algorithm: "zzzz" } });
    expect(r.isError).toBe(true);
  });
});

describe("get_migration_guide", () => {
  it("finds guides by fuzzy algorithm + language alias", async () => {
    const c = await connect(false);
    const out = textOf(await c.callTool({ name: "get_migration_guide", arguments: { algorithmId: "RSA-2048", language: "ts" } }));
    expect(out).toContain("Node: RSA encryption to ML-KEM");
  });
  it("orders ready guides first, shows one in full and the rest by id", async () => {
    const c = await connect(false);
    const out = textOf(await c.callTool({ name: "get_migration_guide", arguments: { algorithmId: "rsa" } }));
    expect(out).toMatch(/^# Python: RSA to ML-KEM/);
    expect(out).toContain("Other matching guides: node-rsa-to-ml-kem");
    expect(out).not.toContain("# Node: RSA encryption");
    expect(out).toMatch(/## Next\n1\. /);
  });
  it("accepts `id` (and guideId) for a guide cited by a scan", async () => {
    const c = await connect(false);
    for (const args of [{ id: "node-rsa-to-ml-kem" }, { guideId: "node-rsa-to-ml-kem" }]) {
      const out = textOf(await c.callTool({ name: "get_migration_guide", arguments: args }));
      expect(out).toMatch(/^# Node: RSA encryption to ML-KEM/);
    }
    const bad = await c.callTool({ name: "get_migration_guide", arguments: { id: "nope" } });
    expect(bad.isError).toBe(true);
    expect(textOf(bad)).toContain("no arguments to list");
  });
  it("lists every guide id with no arguments", async () => {
    const c = await connect(false);
    const out = textOf(await c.callTool({ name: "get_migration_guide", arguments: {} }));
    expect(out).toContain("- py-rsa-to-ml-kem:");
    expect(out).toContain('get_migration_guide {"id":"node-rsa-to-ml-kem"}');
  });
  it("explains when there is no guide", async () => {
    const c = await connect(false);
    const out = textOf(await c.callTool({ name: "get_migration_guide", arguments: { algorithmId: "ecdsa", language: "go" } }));
    expect(out).toContain("No migration guide");
  });
});

describe("check_domain", () => {
  it("parses URLs and formats the result", async () => {
    const c = await connect(true);
    const out = textOf(await c.callTool({ name: "check_domain", arguments: { host: "https://Example.com/path" } }));
    expect(out).toContain("# example.com: grade A");
    expect(out).toContain("Post-quantum key exchange: yes (X25519MLKEM768)");
    expect(out).toMatch(/## Next\n1\. scan_path \{"path":"\."\}/);
    expect(out).toContain('check_domain {"host":"example.com"}');
  });
  it("remote server refuses private hosts and odd ports", async () => {
    const c = await connect(false);
    expect((await c.callTool({ name: "check_domain", arguments: { host: "127.0.0.1" } })).isError).toBe(true);
    expect((await c.callTool({ name: "check_domain", arguments: { host: "localhost" } })).isError).toBe(true);
    expect((await c.callTool({ name: "check_domain", arguments: { host: "example.com", port: 22 } })).isError).toBe(true);
  });
  it("parseHostInput", () => {
    expect(parseHostInput("example.com:8443")).toEqual({ host: "example.com", port: 8443 });
    expect(parseHostInput("https://a.b.c")).toEqual({ host: "a.b.c", port: 443 });
    expect(parseHostInput("[::1]:444")).toEqual({ host: "::1", port: 444 });
    expect(parseHostInput("x.com", 993)).toEqual({ host: "x.com", port: 993 });
  });
});

describe("generate_cbom", () => {
  it("writes inside the root only", async () => {
    const root = mkdtempSync(join(tmpdir(), "pqe-cbom-"));
    mkdirSync(join(root, "src"));
    const c = await connect(true);
    const ok = await c.callTool({ name: "generate_cbom", arguments: { path: root, outPath: "out/cbom.json" } });
    expect(textOf(ok)).toContain("Wrote CycloneDX CBOM");
    expect(textOf(ok)).toMatch(/## Next\n1\. Add to CI .*npx -y pqe-cli scan --cbom -o out\/cbom\.json/);
    expect(JSON.parse(readFileSync(join(root, "out/cbom.json"), "utf8")).bomFormat).toBe("CycloneDX");
    const bad = await c.callTool({ name: "generate_cbom", arguments: { path: root, outPath: "../escape.json" } });
    expect(bad.isError).toBe(true);
  });
});

describe("pq_readiness_plan", () => {
  it("orders key exchange before signatures and explains HNDL", async () => {
    const c = await connect(true);
    const out = textOf(await c.callTool({ name: "pq_readiness_plan", arguments: { path: "/tmp", dataLifetimeYears: 10 } }));
    expect(out).toContain("## 1. Key exchange and encryption (do first)");
    expect(out).toMatch(/harvest now, decrypt later/i);
    expect(out).toContain("Mosca");
    expect(out.indexOf("Key exchange")).toBeLessThan(out.indexOf("Already-broken"));
    expect(out).toMatch(/^- RSA, encryption \/ key transport: 78 uses .* -> ML-KEM-768 KEM \+ AES-256-GCM \| guide: node-rsa-to-ml-kem$/m);
    expect(out).toMatch(/## Next\n1\. get_migration_guide \{"id":"node-rsa-to-ml-kem"\}/);
  });
  it("works from algorithm names alone (remote)", async () => {
    const c = await connect(false);
    const out = textOf(await c.callTool({ name: "pq_readiness_plan", arguments: { algorithms: ["ECDH", "ECDSA P-256", "AES-128-GCM"] } }));
    expect(out).toContain("Signatures and authentication");
    expect(out).toMatch(/^- ECDSA, signatures: 1 use -> ML-DSA-65/m);
    expect(out).toMatch(/^- ECDH, key exchange in code: 1 use -> ML-KEM-768 hybrid with X25519/m);
    expect(out).toContain("Symmetric ciphers and hashes");
    expect(out).toContain("## Next");
    expect(out.indexOf("Key exchange")).toBeLessThan(out.indexOf("Signatures"));
  });
});

describe("resources and prompts", () => {
  it("lists and reads learn articles", async () => {
    const c = await connect(false, { learnDir });
    const list = await c.listResources();
    const uris = list.resources.map((r) => r.uri);
    expect(uris).toContain("pqe://learn/what-is-pqc");
    expect(uris).toContain("pqe://algorithms");
    expect(list.resources.find((r) => r.uri === "pqe://learn/what-is-pqc")?.title).toBe("What is PQC?");
    const r = await c.readResource({ uri: "pqe://learn/hndl" });
    const body = (r.contents[0] as { text: string }).text;
    expect(body).toContain("# Harvest now, decrypt later");
    expect(body).toContain("https://pqe-indol.vercel.app/learn/hndl");
  });
  it("pq-audit prompt walks through the audit", async () => {
    const c = await connect(true);
    expect((await c.listPrompts()).prompts.map((p) => p.name)).toContain("pq-audit");
    const p = await c.getPrompt({ name: "pq-audit", arguments: { path: "./svc" } });
    const t = (p.messages[0]!.content as { text: string }).text;
    for (const s of ["scan_path", "explain_algorithm", "get_migration_guide", "pq_readiness_plan", "generate_cbom"]) expect(t).toContain(s);
  });
});
