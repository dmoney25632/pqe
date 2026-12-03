import { VERSION } from "@pqe/core";
import { registerPqeTools, REMOTE_MCP_URL } from "@pqe/core/mcp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

export const MCP_HELP = `Usage: pqe mcp

Run the pqe MCP server over stdio, for AI assistants (Claude Code, Claude Desktop,
Cursor, VS Code, Windsurf, Codex, Gemini CLI, ...). Scans run locally; nothing leaves
your machine.

  claude mcp add pqe -- npx -y pqe-cli mcp

Hosted (no filesystem access) for ChatGPT / Claude.ai connectors: ${REMOTE_MCP_URL}`;

export const SERVER_INSTRUCTIONS = `pqe finds quantum-vulnerable cryptography and helps migrate it to post-quantum algorithms.
Typical flow: scan_path (or scan_code for pasted code) -> explain_algorithm for anything the user doesn't know ->
get_migration_guide to propose concrete diffs -> pq_readiness_plan for prioritisation -> generate_cbom for an inventory.
check_domain checks a live TLS endpoint. Key exchange is the most urgent (harvest-now-decrypt-later).
Never claim code is quantum-safe without evidence, and never "fix" quantum risk by increasing RSA/ECC key sizes.`;

export async function runMcp(argv: string[]): Promise<number> {
  if (argv.includes("--help") || argv.includes("-h")) {
    // Help is the one case where printing to stdout is fine: no client is attached.
    console.log(MCP_HELP);
    return 0;
  }
  // stdout belongs to the MCP protocol. Route any stray logging to stderr.
  console.log = console.error;
  console.info = console.error;
  console.debug = console.error;
  console.warn = console.error;

  const server = new McpServer(
    { name: "pqe", title: "pqe: post-quantum readiness", version: VERSION, websiteUrl: REMOTE_MCP_URL.replace(/\/api\/mcp$/, "") },
    { instructions: SERVER_INSTRUCTIONS },
  );
  registerPqeTools(server, { allowFilesystem: true });
  const transport = new StdioServerTransport();
  await server.connect(transport);
  process.stderr.write(`pqe MCP server v${VERSION} running on stdio (cwd: ${process.cwd()})\n`);
  // Stay alive until the client closes stdin.
  await new Promise<void>((resolve) => {
    transport.onclose = () => resolve();
    process.stdin.on("end", () => resolve());
    process.stdin.on("close", () => resolve());
  });
  return 0;
}
