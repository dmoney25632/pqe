/**
 * End-to-end: start the BUILT CLI (`node dist/index.js mcp`) and talk to it with the real MCP SDK
 * client over stdio, like Claude Desktop / Cursor would. Run `npm run build -w pqe-cli` first.
 * Any stray output on stdout would corrupt the protocol and fail these tests.
 */
import { existsSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, "..", "dist", "index.js");
const repo = join(here, "..", "..", "..");
const fixtures = join(repo, "fixtures", "vulnerable-app");
function hasFiles(dir: string): boolean {
  if (!existsSync(dir)) return false;
  return readdirSync(dir).some((f) => (statSync(join(dir, f)).isDirectory() ? hasFiles(join(dir, f)) : true));
}
const hasFixtures = hasFiles(fixtures);

type Text = { content: { type: string; text: string }[]; isError?: boolean };
const textOf = (r: unknown) => (r as Text).content.map((c) => c.text).join("\n");

describe.skipIf(!existsSync(dist))("MCP server (built dist, stdio)", () => {
  let client: Client;
  let stderr = "";

  beforeAll(async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [dist, "mcp"],
      cwd: repo,
      stderr: "pipe",
      env: { ...process.env, NO_COLOR: "1" } as Record<string, string>,
    });
    transport.stderr?.on("data", (d) => (stderr += String(d)));
    client = new Client({ name: "pqe-e2e", version: "0.0.0" });
    await client.connect(transport);
  }, 20_000);

  afterAll(async () => {
    await client?.close();
  });

  it("identifies itself and lists every local tool", async () => {
    expect(client.getServerVersion()?.name).toBe("pqe");
    expect(client.getInstructions()).toContain("scan_path");
    const names = (await client.listTools()).tools.map((t) => t.name).sort();
    expect(names).toEqual(["check_domain", "check_ssh", "explain_algorithm", "generate_cbom", "get_migration_guide", "pq_readiness_plan", "scan_code", "scan_path"]);
    expect((await client.listPrompts()).prompts.map((p) => p.name)).toContain("pq-audit");
    expect(stderr).toContain("running on stdio");
  });

  it("explain_algorithm answers (or reports a clean tool error)", async () => {
    const r = await client.callTool({ name: "explain_algorithm", arguments: { algorithm: "RSA-2048" } });
    const t = textOf(r);
    if (!(r as Text).isError) {
      expect(t).toMatch(/RSA/);
      expect(t).toMatch(/https:\/\/pqe-indol\.vercel\.app\/learn/);
    } else {
      expect(t).toMatch(/No algorithm matching/);
    }
  });

  it.skipIf(!hasFixtures)("scan_path on fixtures/vulnerable-app returns graded findings", async () => {
    const r = await client.callTool({ name: "scan_path", arguments: { path: fixtures } });
    const t = textOf(r);
    expect((r as Text).isError, t).toBeFalsy();
    expect(t).toMatch(/grade [A-F] \(\d+\/100\)/);
    expect(t).toMatch(/## Fix first/);
    expect(t).toMatch(/\.[a-z]+:\d+ (CRITICAL|HIGH) /);
    expect(t).toContain("## Next");
  }, 60_000);

  it("lists Learn resources when content is bundled", async () => {
    const res = await client.listResources();
    expect(res.resources.map((r) => r.uri)).toContain("pqe://algorithms");
    const learn = res.resources.filter((r) => r.uri.startsWith("pqe://learn/"));
    if (learn.length) {
      const r = await client.readResource({ uri: learn[0]!.uri });
      expect((r.contents[0] as { text: string }).text.length).toBeGreaterThan(50);
    }
  });
});
