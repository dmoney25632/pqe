import "server-only";
import { neon } from "@neondatabase/serverless";
import { after } from "next/server";

/**
 * Anonymous usage counts: how many website checks, code scans and MCP tool calls happen each day.
 *
 * What is stored: the day, a fixed event name (like "check" or "mcp:scan_code") and a count. Nothing
 * else: no IP address, no domain, no code, no user agent. It only runs when DATABASE_URL is set (a
 * Postgres database such as Neon); without it, every call is a no-op.
 *
 * Writes happen after the response is sent (next/server `after`), so they never slow a request down,
 * and failures are swallowed: counting must never break the tool.
 */

/** The event names we count. Anything else is dropped, so request data can't end up as a name. */
const EVENTS = new Set([
  "check",
  "scan",
  "mcp:session",
  "mcp:scan_code",
  "mcp:check_domain",
  "mcp:explain_algorithm",
  "mcp:get_migration_guide",
  "mcp:pq_readiness_plan",
  "mcp:other",
]);

const SCHEMA = `CREATE TABLE IF NOT EXISTS usage_daily (
  day   date   NOT NULL,
  event text   NOT NULL,
  n     bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (day, event)
)`;

let sql: ReturnType<typeof neon> | null | undefined;
let schemaReady: Promise<unknown> | undefined;

function db() {
  if (sql === undefined) {
    const url = process.env.DATABASE_URL?.trim();
    sql = url ? neon(url) : null;
  }
  return sql;
}

async function write(counts: Map<string, number>) {
  const q = db();
  if (!q || counts.size === 0) return;
  schemaReady ??= q.query(SCHEMA).catch((e) => {
    schemaReady = undefined; // try again next time
    throw e;
  });
  await schemaReady;
  for (const [event, n] of counts) {
    await q.query(
      `INSERT INTO usage_daily (day, event, n) VALUES ((now() AT TIME ZONE 'utc')::date, $1, $2)
       ON CONFLICT (day, event) DO UPDATE SET n = usage_daily.n + EXCLUDED.n`,
      [event, n],
    );
  }
}

/** Count events once the response has been sent. Safe to call from any route handler. */
export function recordUsage(...events: string[]) {
  if (!db()) return;
  const counts = new Map<string, number>();
  for (const e of events) {
    const name = EVENTS.has(e) ? e : e.startsWith("mcp:") ? "mcp:other" : null;
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  if (counts.size === 0) return;
  try {
    after(() => write(counts).catch((e) => console.warn("[usage] not recorded:", (e as Error).message)));
  } catch {
    // Outside a request (tests): skip.
  }
}

/** The usage events in one MCP JSON-RPC message or batch: a new session, and each tool called. */
export function mcpUsageEvents(msg: unknown): string[] {
  const list = Array.isArray(msg) ? msg : [msg];
  const out: string[] = [];
  for (const m of list) {
    const r = m as { method?: unknown; params?: { name?: unknown } } | null;
    if (!r || typeof r !== "object") continue;
    if (r.method === "initialize") out.push("mcp:session");
    else if (r.method === "tools/call") out.push(`mcp:${typeof r.params?.name === "string" ? r.params.name : "other"}`);
  }
  return out;
}
