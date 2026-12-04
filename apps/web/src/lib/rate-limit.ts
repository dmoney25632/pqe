import "server-only";
import { createHash } from "node:crypto";
import { isIP } from "node:net";

/**
 * In-memory rate limiting (sliding-window counter: O(1) memory per client per window). Each serverless
 * instance keeps its own counters, so this is a second line of defence behind the Vercel Firewall
 * rules in docs/DEPLOYMENT.md, not a replacement for them. It still bounds what any one client, and
 * all clients together, can make one instance do.
 *
 * Client IP: we deploy on Vercel, whose edge sets `x-real-ip` (and overwrites `x-forwarded-for`)
 * to the connecting client's address, so a client can't spoof it. If this app is ever served
 * behind another proxy or directly, these headers are client-controlled: put it behind a proxy
 * that overwrites them, or set TRUSTED_IP_HEADER to the header that proxy sets.
 *
 * IPv6 clients are bucketed by /64 (one subscriber usually gets a whole /64), so rotating through
 * addresses in your own prefix doesn't reset the limit.
 *
 * Memory is bounded: at most MAX_CLIENTS clients per limiter, least recently seen evicted first.
 * IPs are only kept hashed, in memory.
 */
const MAX_CLIENTS = 10_000;
type Counter = { start: number; cur: number; prev: number };
const buckets = new Map<string, Map<string, Counter>>();

export type Limit = {
  /** Bucket name; limits with the same name share a budget. */
  name: string;
  limit: number;
  windowMs: number;
  /** "client" (default): one budget per IP or /64. "global": one budget for everyone on this instance. */
  scope?: "client" | "global";
};

/** Roll the counter forward to the window containing `now`. */
function roll(c: Counter, windowMs: number, now: number): Counter {
  const elapsedWindows = Math.floor((now - c.start) / windowMs);
  if (elapsedWindows <= 0) return c;
  return { start: c.start + elapsedWindows * windowMs, cur: 0, prev: elapsedWindows === 1 ? c.cur : 0 };
}

/** Seconds until `cost` more hits fit, or 0 if they fit now. */
function waitFor(c: Counter, l: Limit, cost: number, now: number): number {
  const elapsed = now - c.start;
  const weight = 1 - elapsed / l.windowMs;
  if (c.prev * weight + c.cur + cost <= l.limit) return 0;
  if (cost > l.limit) return Math.ceil(l.windowMs / 1000);
  let ms: number;
  if (c.cur + cost > l.limit) {
    // Wait for this window to end; the next one then still carries part of this one's count.
    const room = l.limit - cost;
    ms = l.windowMs - elapsed + (c.cur > 0 && room < c.cur ? l.windowMs * (1 - room / c.cur) : 0);
  } else {
    // Wait for the previous window's share to decay enough.
    ms = l.windowMs * (1 - (l.limit - c.cur - cost) / c.prev) - elapsed;
  }
  return Math.max(1, Math.ceil(ms / 1000));
}

/**
 * Count `cost` hits against every limit, all or nothing: if any limit is exceeded, nothing is
 * counted and the longest wait (seconds) is returned; otherwise every limit is charged and 0 returned.
 */
export function rateLimitAll(req: Request, limits: Limit[], cost = 1): number {
  const now = Date.now();
  const key = clientKey(req);
  let retry = 0;
  const staged: [Map<string, Counter>, string, Counter][] = [];
  for (const l of limits) {
    const bucketName = `${l.name}|${l.windowMs}|${l.scope ?? "client"}`;
    let hits = buckets.get(bucketName);
    if (!hits) buckets.set(bucketName, (hits = new Map()));
    const k = l.scope === "global" ? "*" : key;
    const c = roll(hits.get(k) ?? { start: now - (now % l.windowMs), cur: 0, prev: 0 }, l.windowMs, now);
    retry = Math.max(retry, waitFor(c, l, cost, now));
    staged.push([hits, k, c]);
  }
  for (const [hits, k, c] of staged) {
    // Re-insert so Map order is least-recently-seen first.
    hits.delete(k);
    hits.set(k, retry ? c : { ...c, cur: c.cur + cost });
    while (hits.size > MAX_CLIENTS) hits.delete(hits.keys().next().value!);
  }
  return retry;
}

/** One limit. Returns 0 when allowed, otherwise seconds until the client may retry. */
export function rateLimit(req: Request, { cost = 1, ...limit }: Limit & { cost?: number }): number {
  return rateLimitAll(req, [limit], cost);
}

const MIN = 60_000;
const DAY = 24 * 60 * MIN;

/**
 * Every budget in one place. A live TLS check opens ~7 outbound connections, so checks are the
 * tightest: the global cap stops a botnet using many IPs from turning the checker into a scanner.
 */
export const LIMITS = {
  check: [
    { name: "check", limit: 10, windowMs: MIN },
    { name: "check", limit: 150, windowMs: DAY },
    { name: "check", limit: 300, windowMs: MIN, scope: "global" },
  ],
  scan: [
    { name: "scan", limit: 20, windowMs: MIN },
    { name: "scan", limit: 500, windowMs: DAY },
    { name: "scan", limit: 600, windowMs: MIN, scope: "global" },
  ],
  feedback: [
    { name: "feedback", limit: 5, windowMs: MIN },
    { name: "feedback", limit: 30, windowMs: DAY },
    { name: "feedback", limit: 120, windowMs: MIN, scope: "global" },
  ],
  mcp: [
    { name: "mcp", limit: 60, windowMs: MIN },
    { name: "mcp", limit: 3000, windowMs: DAY },
    { name: "mcp", limit: 1500, windowMs: MIN, scope: "global" },
  ],
} satisfies Record<string, Limit[]>;

function v6Prefix64(ip: string): string {
  // Expand "::" to get the first four 16-bit groups.
  const [head = "", tail] = ip.split("::");
  const left = head ? head.split(":") : [];
  const right = tail !== undefined && tail ? tail.split(":") : [];
  const groups = tail !== undefined ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right] : left;
  return groups
    .slice(0, 4)
    .map((g) => (parseInt(g, 16) || 0).toString(16))
    .join(":") + "::/64";
}

/** The client's IP (or IPv6 /64), as trusted from the platform's headers. Exported for tests. */
export function clientIp(req: Request): string {
  const trusted = process.env.TRUSTED_IP_HEADER?.toLowerCase();
  const raw =
    (trusted ? req.headers.get(trusted) : null) ??
    req.headers.get("x-real-ip") ??
    req.headers.get("x-forwarded-for")?.split(",")[0] ??
    "";
  let ip = raw.trim().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  if (ip.toLowerCase().startsWith("::ffff:") && isIP(ip.slice(7)) === 4) ip = ip.slice(7);
  const kind = isIP(ip);
  if (kind === 4) return ip;
  if (kind === 6) return v6Prefix64(ip.toLowerCase());
  return "unknown";
}

export function clientKey(req: Request): string {
  return createHash("sha256").update(clientIp(req)).digest("base64url").slice(0, 16);
}

/** Tests only. */
export function resetRateLimits(): void {
  buckets.clear();
}
