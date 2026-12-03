// OWNER: interfaces agent.
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

export interface PqeToolOptions {
  /**
   * true for the local stdio server (`npx pqe mcp`): enables scan_path, which reads the user's disk.
   * false for the remote HTTP server on the website: only tools that take content/hosts as input.
   */
  allowFilesystem: boolean;
}

/** Registers every pqe tool, resource and prompt on a server. Shared by the local and remote MCP servers. */
export function registerPqeTools(_server: McpServer, _opts: PqeToolOptions): void {
  throw new Error("not implemented");
}
