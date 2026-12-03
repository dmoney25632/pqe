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
  { name: "check_ssh", description: "Check an SSH server for post-quantum key exchange and weak algorithms.", localOnly: true },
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

/** Abbreviations whose trailing period does not end a sentence. */
const ABBREVIATIONS = /(?:\b(?:e\.g|i\.e|etc|vs|cf|approx|incl|resp|no|fig)|\b[A-Z])\.$/i;
const MAX_SUMMARY = 160;

/**
 * The first sentence of a tool description, for a card. Abbreviation-safe ("e.g." and "i.e." don't
 * end a sentence, nor do dots inside "node.js" or "v1.2"), and never longer than ~160 characters:
 * longer text is cut at a word boundary with an ellipsis.
 */
export function summarize(description: string): string {
  const text = description.replace(/\s+/g, " ").trim();
  let end = -1;
  const re = /[.!?](?=\s+[A-Z0-9(`"“]|\s*$)/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m[0] === "." && ABBREVIATIONS.test(text.slice(0, m.index + 1))) continue;
    end = m.index + 1;
    break;
  }
  const first = end > 0 ? text.slice(0, end) : text;
  if (first.length <= MAX_SUMMARY) return first;
  const cut = first.slice(0, MAX_SUMMARY - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > 80 ? cut.slice(0, space) : cut).replace(/[\s,;:(–—-]+$/, "")}…`;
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
        description: summarize(t.description ?? ""),
        localOnly: !remoteNames.has(t.name),
      }));
    } catch {
      return FALLBACK;
    }
  })();
  return cached;
}
