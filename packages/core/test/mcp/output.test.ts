/**
 * Agent-facing output quality on a real repo: the vulnerable-app fixture, the real scanner and the
 * real knowledge base, through a real MCP client. Outputs must stay small, cite guide ids that
 * get_migration_guide accepts, split algorithms by use, and end with concrete next calls.
 */
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { beforeAll, describe, expect, it } from "vitest";
import { getMigrationGuide } from "../../src/knowledge";
import { guideFor, registerPqeTools, useOf } from "../../src/mcp";
import type { Finding } from "../../src/types";

const FIXTURE = join(__dirname, "../../../../fixtures/vulnerable-app");

let client: Client;
const textOf = (r: unknown) => (r as { content: { text: string }[] }).content.map((x) => x.text).join("\n");
const call = async (name: string, args: Record<string, unknown>) => textOf(await client.callTool({ name, arguments: args }));

/** The "## Next" block: 1-3 numbered steps, each naming a tool call or a command. */
function expectNext(out: string) {
  const m = /\n## Next\n((?:\d\. .*\n?)+)$/.exec(out);
  expect(m, "ends with a ## Next block").toBeTruthy();
  const steps = m![1]!.trim().split("\n");
  expect(steps.length).toBeGreaterThanOrEqual(1);
  expect(steps.length).toBeLessThanOrEqual(3);
  for (const s of steps) expect(s).toMatch(/(scan_path|scan_code|get_migration_guide|pq_readiness_plan|explain_algorithm|check_domain|generate_cbom) \{|`npx/);
}

function section(out: string, heading: RegExp): string {
  const start = out.search(heading);
  if (start < 0) return "";
  const rest = out.slice(start + 1);
  const end = rest.search(/\n## /);
  return end < 0 ? rest : rest.slice(0, end);
}

beforeAll(async () => {
  const server = new McpServer({ name: "pqe-test", version: "0.0.0" });
  registerPqeTools(server, { allowFilesystem: true, cwd: FIXTURE });
  client = new Client({ name: "t", version: "0.0.0" });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(st), client.connect(ct)]);
});

describe("scan_path summary on the vulnerable-app fixture", () => {
  it("is bounded, prioritised and cites real guide ids", async () => {
    const out = await call("scan_path", { path: FIXTURE });
    expect(out.length).toBeLessThanOrEqual(8500);
    const fix = section(out, /## Fix first/);
    const items = fix.split("\n").filter((l) => l.startsWith("- "));
    expect(items.length).toBeGreaterThanOrEqual(10);
    expect(items.length).toBeLessThanOrEqual(15);
    // Critical before high; key exchange / encryption at the top.
    expect(items[0]).toMatch(/CRITICAL/);
    expect(items[0]).toMatch(/key exchange|encryption/);
    // Most fix-first items cite a guide, and every cited guide id exists.
    const ids = [...out.matchAll(/guides?: ([a-z0-9-]+(?:, [a-z0-9-]+)*)/g)].flatMap((m) => m[1]!.split(", "));
    expect(ids.length).toBeGreaterThan(10);
    for (const id of ids) expect(getMigrationGuide(id), id).toBeTruthy();
    expect(items.filter((l) => l.includes("| guide: ")).length).toBeGreaterThanOrEqual(items.length - 2);
    // Everything else is one line per algorithm and use; tests are collapsed.
    expect(out).toMatch(/## Everything else \(\d+ findings/);
    expect(out).toMatch(/## Tests\/fixtures\/vendored code \(\d+, collapsed/);
    expect(out).not.toMatch(/^\s+why: /m);
    expectNext(out);
  });

  it("SSH key exchange cites the OpenSSH guide, not a TLS one", async () => {
    const out = await call("scan_path", { path: FIXTURE });
    const ssh = out.split("\n").find((l) => l.includes("sshd_config:7") && l.includes("SSH key exchange"));
    expect(ssh).toContain("mlkem768x25519-sha256");
    expect(ssh).toContain("guide: openssh-pq-kex");
  });

  it("minSeverity and paging keep working and stay small", async () => {
    const high = await call("scan_path", { path: FIXTURE, minSeverity: "high" });
    expect(high.length).toBeLessThanOrEqual(8500);
    const page = await call("scan_path", { path: FIXTURE, offset: 20, limit: 10 });
    expect(page).toMatch(/## Findings 21-30 of \d+, in fix order/);
    expect(page.length).toBeLessThanOrEqual(8500);
    expectNext(page);
  });

  it("guide picking prefers an exact language match and the right target", async () => {
    const f = (p: Partial<Finding>) => ({ algorithmId: "rsa", primitive: "public-key-encryption", language: "python", ruleId: "x", ...p }) as Finding;
    expect(guideFor(f({}))?.id).toBe("python-cryptography-ml-kem");
    expect(guideFor(f({ primitive: "signature" }))?.id).toBe("python-cryptography-ml-dsa");
    expect(guideFor(f({ language: "typescript" }))?.id).toBe("node-native-ml-kem");
    expect(guideFor(f({ algorithmId: "ecdh", primitive: "key-exchange", language: "config", ruleId: "cfg.tls.groups" }))?.id).toBe("nginx-hybrid-tls");
    expect(guideFor(f({ algorithmId: "x25519", primitive: "key-exchange", language: "config", ruleId: "cfg.ssh.kex" }))?.id).toBe("openssh-pq-kex");
    expect(guideFor(f({ algorithmId: "rsa", language: "dependency", file: "requirements.txt" }))?.id).toBe("python-cryptography-ml-kem");
    expect(useOf(f({ algorithmId: "ssh-ed25519", primitive: "key-material" }))).toBe("ssh-key");
  });
});

describe("pq_readiness_plan on the vulnerable-app fixture", () => {
  it("splits algorithms by use with one replacement and guide per line", async () => {
    const out = await call("pq_readiness_plan", { path: FIXTURE });
    expect(out.length).toBeLessThanOrEqual(9000);
    const kex = section(out, /## 1\. Key exchange and encryption/);
    const sig = section(out, /## \d\. Signatures and authentication/);
    expect(kex).toMatch(/^- RSA, encryption \/ key transport: .* -> ML-KEM-768 KEM \+ AES-256-GCM \| guides?: /m);
    expect(sig).toMatch(/^- RSA, signatures: .* -> ML-DSA-65 \| guides?: /m);
    // No line mixes encryption and signature replacements.
    for (const l of out.split("\n").filter((x) => x.startsWith("- "))) {
      expect(/ML-KEM/.test(l) && /ML-DSA/.test(l), l).toBe(false);
    }
  });

  it("puts SSH keys under signatures/authentication, not key exchange, and never sends them to ML-DSA", async () => {
    const out = await call("pq_readiness_plan", { path: FIXTURE });
    const kex = section(out, /## 1\. Key exchange and encryption/);
    const sig = section(out, /## \d\. Signatures and authentication/);
    expect(kex).not.toMatch(/SSH (RSA|ECDSA|Ed25519) keys/);
    expect(kex).toMatch(/SSH key exchange: .* -> mlkem768x25519-sha256/);
    const sshLines = out.split("\n").filter((l) => /^- SSH (RSA|ECDSA|Ed25519) keys/.test(l));
    expect(sshLines.length).toBeGreaterThanOrEqual(3);
    for (const l of sshLines) {
      expect(sig).toContain(l);
      expect(l).not.toMatch(/ML-DSA/);
    }
    expect(sig).toContain("mlkem768x25519-sha256 (OpenSSH 9.9+, default in 10.0)");
    expect(sig).toContain("sntrup761x25519-sha512");
    expect(sig).toMatch(/keep Ed25519 keys/);
    // SSH comes after the general signature items.
    expect(sig.indexOf("SSH host and user keys")).toBeGreaterThan(sig.search(/^- (ECDSA|RSA), signatures/m));
    expectNext(out);
  });
});

describe("other tools end with concrete next steps and accept guessed param names", () => {
  it("get_migration_guide {id} returns that guide", async () => {
    const out = await call("get_migration_guide", { id: "openssh-pq-kex" });
    expect(out).toMatch(/^# OpenSSH/);
    expectNext(out);
  });
  it("get_migration_guide by algorithm + language shows one guide in full", async () => {
    const out = await call("get_migration_guide", { algorithm: "RSA", language: "ts" });
    expect(out).toMatch(/^# Node\.js: replace RSA/);
    expect(out.length).toBeLessThan(8000);
    expectNext(out);
  });
  it("explain_algorithm accepts name/id", async () => {
    for (const args of [{ algorithm: "Kyber" }, { name: "Kyber" }, { id: "ml-kem-768" }]) {
      const out = await call("explain_algorithm", args);
      expect(out).toMatch(/^# ML-KEM-768/);
      expectNext(out);
    }
    expectNext(await call("explain_algorithm", { algorithm: "ECDSA P-256" }));
  });
  it("scan_code ends with next steps", async () => {
    const out = await call("scan_code", { code: "const k = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });", filename: "src/a.ts" });
    expect(out).toContain("guide: node-native-ml-kem");
    expectNext(out);
  });
});
