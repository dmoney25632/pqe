import "server-only";
import { registerPqeTools, VERSION } from "@pqe/core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

export type ToolInfo = { name: string; description: string; localOnly: boolean };

const FALLBACK: ToolInfo[] = [
  { name: "scan_path", description: "Scan a folder or repository on your machine for quantum-vulnerable cryptography.", localOnly: true },
  { name: "scan_code", description: "Scan a snippet or file contents and explain every finding.", localOnly: false },
  { name: "check_domain", description: "Check a public website's TLS for post-quantum key exchange.", localOnly: false },
  { name: "explain_algorithm", description: "Explain an algorithm's quantum risk and what to replace it with.", localOnly: false },
  { name: "get_migration_guide", description: "Get step-by-step migration guidance for a language and library.", localOnly: false },
  { name: "generate_cbom", description: "Write a CycloneDX cryptographic bill of materials (CBOM) for a folder.", localOnly: true },
  { name: "pq_readiness_plan", description: "Turn scan results into a prioritised post-quantum migration plan.", localOnly: false },
];

async function listTools(allowFilesystem: boolean): Promise<{ name: string; description?: string }[]> {
  const server = new McpServer({ name: "pqe", version: VERSION });
  registerPqeTools(server, { allowFilesystem });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "pqe-web", version: VERSION });
  await Promise.all([server.connect(a), client.connect(b)]);
  try {
    return (await client.listTools()).tools;
  } finally {
    await client.close().catch(() => {});
    await server.close().catch(() => {});
  }
}

let cached: Promise<ToolInfo[]> | undefined;

/** The real tool list from @pqe/core, so the install page never drifts from the server. */
export function getToolList(): Promise<ToolInfo[]> {
  cached ??= (async () => {
    try {
      const [local, remote] = await Promise.all([listTools(true), listTools(false)]);
      if (!local.length) return FALLBACK;
      const remoteNames = new Set(remote.map((t) => t.name));
      return local.map((t) => ({
        name: t.name,
        description: (t.description ?? "").split(/(?<=\.)\s/)[0] ?? "",
        localOnly: !remoteNames.has(t.name),
      }));
    } catch {
      return FALLBACK;
    }
  })();
  return cached;
}
