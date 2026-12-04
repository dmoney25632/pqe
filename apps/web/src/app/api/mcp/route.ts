import { registerPqeTools, VERSION } from "@pqe/core";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { readJsonBody } from "@/lib/body";
import { checkDomainCached } from "@/lib/check";
import { LIMITS, rateLimitAll } from "@/lib/rate-limit";
import { mcpUsageEvents, recordUsage } from "@/lib/usage";

/**
 * Remote MCP server (Streamable HTTP, stateless). Every request gets a fresh server and
 * transport, so nothing is shared between clients. Filesystem tools are disabled here:
 * scanning a local folder needs the local server (`npx -y pqe-cli mcp`).
 *
 * CORS is `*` on purpose: browser-based MCP clients must be able to call it, there is no
 * authentication, and we never read cookies or send `Access-Control-Allow-Credentials`, so a
 * cross-origin page can do nothing here that it couldn't do with curl.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Remote scan_code accepts up to 2 MB of code; JSON escaping adds some overhead on top. */
const MAX_BODY_BYTES = 3 * 1024 * 1024;
/** The SDK allows batches of 100; that many live TLS checks in one request is too much. */
const MAX_BATCH = 10;

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, Mcp-Protocol-Version",
  "Access-Control-Max-Age": "86400",
};

function withCors(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  headers.delete("Access-Control-Allow-Credentials");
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

/** How many calls to tool `name` a JSON-RPC message (or batch) makes. */
function countToolCalls(msg: unknown, name: string): number {
  const one = (m: unknown) => {
    const r = m as { method?: unknown; params?: { name?: unknown } } | null;
    return r && typeof r === "object" && r.method === "tools/call" && r.params?.name === name ? 1 : 0;
  };
  return Array.isArray(msg) ? msg.reduce<number>((n, m) => n + one(m), 0) : one(msg);
}

async function handle(req: Request): Promise<Response> {
  const retry = rateLimitAll(req, LIMITS.mcp);
  if (retry) return jsonRpcError(429, -32000, `Rate limit exceeded. Retry in ${retry}s.`, { "Retry-After": String(retry) });

  // Read the body ourselves (bounded, even for chunked or mislabelled bodies) so we can look at it
  // before the SDK does, then hand the parsed value over.
  const body = await readJsonBody(req, MAX_BODY_BYTES);
  if (!body.ok) {
    return body.status === 413
      ? jsonRpcError(413, -32000, `Request body too large (limit ${MAX_BODY_BYTES} bytes).`)
      : jsonRpcError(400, -32700, "Parse error: Invalid JSON");
  }
  if (Array.isArray(body.value) && body.value.length > MAX_BATCH) {
    return jsonRpcError(400, -32600, `Invalid Request: batches are limited to ${MAX_BATCH} messages.`);
  }
  // check_domain and scan_code share the website's budgets, so MCP can't be used to get around them.
  for (const [tool, limits, what] of [
    ["check_domain", LIMITS.check, "domain checks"],
    ["scan_code", LIMITS.scan, "code scans"],
  ] as const) {
    const n = countToolCalls(body.value, tool);
    if (n === 0) continue;
    const r = rateLimitAll(req, limits, n);
    if (r) return jsonRpcError(429, -32000, `Too many ${what}. Retry in ${r}s.`, { "Retry-After": String(r) });
  }

  recordUsage(...mcpUsageEvents(body.value));

  const server = new McpServer(
    { name: "pqe", version: VERSION },
    {
      instructions:
        "pqe helps you find quantum-vulnerable cryptography and migrate to post-quantum algorithms. This is the remote server: it can check public websites, scan code you pass in, and explain algorithms. To scan a whole local repository, install the local server with `npx -y pqe-cli mcp`.",
    },
  );
  try {
    registerPqeTools(server, { allowFilesystem: false, checkDomain: checkDomainCached });
  } catch (err) {
    console.error("[mcp] tool registration failed", err);
    return jsonRpcError(503, -32603, "pqe tools are unavailable right now.");
  }

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless
    enableJsonResponse: true,
    maxRequestBodySize: MAX_BODY_BYTES,
  });
  try {
    await server.connect(transport);
    return withCors(await transport.handleRequest(req, { parsedBody: body.value }));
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
