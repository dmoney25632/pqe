import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SshCheckResult } from "../../src/types";

const RESULT: SshCheckResult = {
  host: "ssh.example.com",
  port: 22,
  checkedAt: "2026-12-01T00:00:00.000Z",
  reachable: true,
  banner: "SSH-2.0-OpenSSH_8.9p1 Ubuntu-3ubuntu0.10",
  software: "OpenSSH_8.9p1 Ubuntu-3ubuntu0.10",
  pq: { mlkem768x25519: false, sntrup761x25519: true, otherPqKex: [], offered: true },
  kexAlgorithms: ["sntrup761x25519-sha512@openssh.com", "curve25519-sha256"],
  hostKeyAlgorithms: ["ssh-ed25519"],
  ciphers: ["aes256-gcm@openssh.com"],
  macs: ["hmac-sha2-256-etm@openssh.com"],
  strictKex: true,
  weak: [],
  score: 95,
  grade: "A",
  headline: "Offers post-quantum key exchange (sntrup761x25519-sha512), but not ML-KEM yet.",
  notes: [{ level: "good", title: "Post-quantum key exchange: yes (sntrup761x25519)", detail: "..." }],
  fix: { summary: "Upgrade OpenSSH to 10.0 or later.", sshdConfig: "KexAlgorithms mlkem768x25519-sha256,curve25519-sha256", verify: ["ssh -Q kex"] },
};

vi.mock("../../src/ssh", async (orig) => ({ ...(await orig<typeof import("../../src/ssh")>()), checkSsh: vi.fn() }));

import { registerPqeTools } from "../../src/mcp";
import { checkSsh as checkSshImport } from "../../src/ssh";

const checkSsh = vi.mocked(checkSshImport);
beforeEach(() => {
  checkSsh.mockImplementation(async (host: string, o?: { port?: number }) => ({ ...RESULT, host, port: o?.port ?? 22 }));
});

async function connect(opts: { allowFilesystem: boolean; allowNetworkProbe?: boolean }) {
  const server = new McpServer({ name: "pqe-test", version: "0.0.0" });
  registerPqeTools(server, opts);
  const client = new Client({ name: "t", version: "0.0.0" });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(st), client.connect(ct)]);
  return client;
}

describe("check_ssh", () => {
  it("is not registered on the hosted server (allowFilesystem: false)", async () => {
    const c = await connect({ allowFilesystem: false });
    expect((await c.listTools()).tools.map((t) => t.name)).not.toContain("check_ssh");
  });

  it("is registered locally and gives compact, actionable output", async () => {
    const c = await connect({ allowFilesystem: true });
    const tool = (await c.listTools()).tools.find((t) => t.name === "check_ssh");
    expect(tool?.annotations?.openWorldHint).toBe(true);
    const res = await c.callTool({ name: "check_ssh", arguments: { host: "git@ssh.example.com:2222" } });
    const out = (res.content as { text: string }[]).map((x) => x.text).join("\n");
    expect(checkSsh).toHaveBeenLastCalledWith("ssh.example.com", { port: 2222 });
    expect(out).toMatch(/# ssh\.example\.com:2222 \(SSH\): grade A/);
    expect(out).toContain("Post-quantum key exchange offered: yes (sntrup761x25519-sha512)");
    expect(out).toContain("## Fix");
    expect(out).toContain("KexAlgorithms mlkem768x25519-sha256");
    expect(out).toContain("## Next");
    expect(out.length).toBeLessThan(4000);
  });

  it("an explicit port argument wins over host:port", async () => {
    const c = await connect({ allowFilesystem: true });
    await c.callTool({ name: "check_ssh", arguments: { host: "ssh.example.com:2222", port: 22 } });
    expect(checkSsh).toHaveBeenLastCalledWith("ssh.example.com", { port: 22 });
  });

  it("allowNetworkProbe: false hides it even locally", async () => {
    const c = await connect({ allowFilesystem: true, allowNetworkProbe: false });
    expect((await c.listTools()).tools.map((t) => t.name)).not.toContain("check_ssh");
  });
});
