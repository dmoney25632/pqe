import "server-only";
import { neon } from "@neondatabase/serverless";
import { after } from "next/server";

/**
 * Anonymous product metrics: how often each tool is used per day, and what the results look like.
 *
 * Stored per row: the day (UTC), an event name from the fixed list below, one short detail (a grade
 * letter, a language, an outcome, an MCP client's name) and a count. Never stored: IP addresses,
 * domains checked, code scanned, tool arguments, user agents or cookies.
 *
 * It runs only when DATABASE_URL is set (Neon Postgres); otherwise every call is a no-op. Writes happen
 * after the response is sent, and failures are swallowed: metrics must never slow down or break a tool.
 * docs/ANALYTICS.md and the /privacy page describe this in plain words. Keep them in step.
 */

/** Event names we count. Anything else is dropped. */
const EVENTS = new Set([
  "check", //          detail: "pq" (uses post-quantum key exchange), "classical", or why it failed
  "check:grade", //    detail: A–F
  "scan", //           detail: file extension of the pasted snippet (ts, py, go, conf…)
  "scan:grade", //     detail: A–F
  "scan:findings", //  detail: "0", "1-5", "6-20", "21+"
  "mcp:session", //    detail: the MCP client's self-reported name (claude-ai, cursor, vscode…)
  "mcp:tool", //       detail: tool name (scan_code, check_domain…)
  "feedback", //       detail: "check:up", "scan:down"… (the comment itself goes in the feedback table)
]);

export type UsageEvent = readonly [event: string, detail?: string];

/** Lowercase, safe characters only, at most 40: a label, never free text. */
export function cleanDetail(detail: string | undefined): string {
  if (!detail) return "";
  const d = detail.toLowerCase().replace(/[^a-z0-9._:+-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return d || "other";
}

export function findingsBucket(n: number): string {
  return n === 0 ? "0" : n <= 5 ? "1-5" : n <= 20 ? "6-20" : "21+";
}

export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS usage_daily (
    day    date   NOT NULL,
    event  text   NOT NULL,
    detail text   NOT NULL DEFAULT '',
    n      bigint NOT NULL DEFAULT 0,
    PRIMARY KEY (day, event, detail)
  )`,
  `CREATE TABLE IF NOT EXISTS feedback (
    id         bigserial   PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    page       text        NOT NULL,
    helpful    boolean     NOT NULL,
    grade      text,
    comment    text,
    contact    text,
    edit_token text
  )`,
];

let sql: ReturnType<typeof neon> | null | undefined;
let schemaReady: Promise<unknown> | undefined;

export function db() {
  if (sql === undefined) {
    const url = process.env.DATABASE_URL?.trim();
    sql = url ? neon(url) : null;
  }
  return sql;
}

/** Creates the tables on first use (once per server instance). */
export async function ensureSchema() {
  const q = db();
  if (!q) return;
  schemaReady ??= (async () => {
    for (const stmt of SCHEMA) await q.query(stmt);
  })().catch((e) => {
    schemaReady = undefined;
    throw e;
  });
  await schemaReady;
}

async function write(counts: Map<string, number>) {
  const q = db();
  if (!q || counts.size === 0) return;
  await ensureSchema();
  for (const [key, n] of counts) {
    const [event, detail] = JSON.parse(key) as [string, string];
    await q.query(
      `INSERT INTO usage_daily (day, event, detail, n) VALUES ((now() AT TIME ZONE 'utc')::date, $1, $2, $3)
       ON CONFLICT (day, event, detail) DO UPDATE SET n = usage_daily.n + EXCLUDED.n`,
      [event, detail, n],
    );
  }
}

/** Run a database write after the response is sent; outside a request (tests), skip. */
export function later(task: () => Promise<unknown>, what: string) {
  try {
    after(() => task().catch((e) => console.warn(`[${what}] not recorded:`, (e as Error).message)));
  } catch {
    // Not in a request scope.
  }
}

/** Count events once the response has been sent. Safe to call from any route handler. */
export function recordUsage(...events: UsageEvent[]) {
  if (!db()) return;
  const counts = new Map<string, number>();
  for (const [event, detail] of events) {
    if (!EVENTS.has(event)) continue;
    const key = JSON.stringify([event, cleanDetail(detail)]);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  if (counts.size) later(() => write(counts), "usage");
}

/** The usage events in one MCP JSON-RPC message or batch: new sessions (by client) and tool calls. */
export function mcpUsageEvents(msg: unknown): UsageEvent[] {
  const list = Array.isArray(msg) ? msg : [msg];
  const out: UsageEvent[] = [];
  for (const m of list) {
    const r = m as { method?: unknown; params?: { name?: unknown; clientInfo?: { name?: unknown } } } | null;
    if (!r || typeof r !== "object") continue;
    if (r.method === "initialize") {
      const client = r.params?.clientInfo?.name;
      out.push(["mcp:session", typeof client === "string" ? client : "unknown"]);
    } else if (r.method === "tools/call") {
      out.push(["mcp:tool", typeof r.params?.name === "string" ? r.params.name : "other"]);
    }
  }
  return out;
}
