import { registerPqeTools, VERSION } from "@pqe/core";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { rateLimit } from "@/lib/rate-limit";

/**
 * Remote MCP server (Streamable HTTP, stateless). Every request gets a fresh server and
 * transport, so nothing is shared between clients. Filesystem tools are disabled here:
 * scanning a local folder needs the local server (`npx -y pqe mcp`).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, Mcp-Protocol-Version",
  "Access-Control-Max-Age": "86400",
};

function withCors(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  headers.set("Cache-Control", "no-store");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

function jsonRpcError(status: number, code: number, message: string, extra: Record<string, string> = {}) {
  return withCors(
    new Response(JSON.stringify({ jsonrpc: "2.0", error: { code, message }, id: null }), {
      status,
      headers: { "Content-Type": "application/json", ...extra },
    }),
  );
}

async function handle(req: Request): Promise<Response> {
  const retry = rateLimit(req, { name: "mcp", limit: 60, windowMs: 60_000 });
  if (retry) return jsonRpcError(429, -32000, `Rate limit exceeded. Retry in ${retry}s.`, { "Retry-After": String(retry) });

  const server = new McpServer(
    { name: "pqe", version: VERSION },
    {
      instructions:
        "pqe helps you find quantum-vulnerable cryptography and migrate to post-quantum algorithms. This is the remote server: it can check public websites, scan code you pass in, and explain algorithms. To scan a whole local repository, install the local server with `npx -y pqe mcp`.",
    },
  );
  try {
    registerPqeTools(server, { allowFilesystem: false });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return jsonRpcError(503, -32603, `pqe tools are unavailable right now (${msg}).`);
  }

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return withCors(await transport.handleRequest(req));
  } catch (err) {
    console.error("[mcp]", err);
    return jsonRpcError(500, -32603, "Internal error");
  } finally {
    // JSON responses are fully materialised before handleRequest resolves, so it's safe to close.
    void transport.close().catch(() => {});
    void server.close().catch(() => {});
  }
}

export const POST = handle;

/**
 * Stateless server: there is no standalone SSE stream to resume and no session to end,
 * so per the Streamable HTTP spec GET and DELETE answer 405 Method Not Allowed.
 */
function methodNotAllowed() {
  return jsonRpcError(405, -32000, "Method not allowed. This is a stateless MCP server: send JSON-RPC with POST.", {
    Allow: "POST, OPTIONS",
  });
}
export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
