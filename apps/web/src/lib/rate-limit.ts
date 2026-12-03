import "server-only";
import { createHash } from "node:crypto";
import { isIP } from "node:net";

/**
 * Small in-memory sliding-window limiter. Each serverless instance keeps its own window, so this
 * is a speed bump, not a wall. For real protection add a Vercel Firewall rate-limit rule on /api/*.
 *
 * Client IP: we deploy on Vercel, whose edge sets `x-real-ip` (and overwrites `x-forwarded-for`)
 * to the connecting client's address, so a client can't spoof it. If this app is ever served
 * behind another proxy or directly, these headers are client-controlled: put it behind a proxy
 * that overwrites them, or set TRUSTED_IP_HEADER to the header that proxy sets.
 *
 * IPv6 clients are bucketed by /64 (one subscriber usually gets a whole /64), so rotating through
 * addresses in your own prefix doesn't reset the limit.
 *
 * Memory is bounded: each window holds at most `limit` timestamps per client and at most
 * MAX_CLIENTS clients per limiter; the least recently seen client is evicted first. IPs are only
 * kept hashed, in memory, for the window.
 */
const MAX_CLIENTS = 10_000;
const buckets = new Map<string, Map<string, number[]>>();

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

/**
 * Count one hit (or `cost` hits) for this client. Returns 0 when allowed, otherwise seconds until
 * the client may retry.
 */
export function rateLimit(
  req: Request,
  { name, limit, windowMs, cost = 1 }: { name: string; limit: number; windowMs: number; cost?: number },
): number {
  let hits = buckets.get(name);
  if (!hits) buckets.set(name, (hits = new Map()));
  const key = clientKey(req);
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  // Re-insert so Map order is least-recently-seen first.
  hits.delete(key);
  if (recent.length + cost > limit) {
    hits.set(key, recent);
    const oldest = recent[0] ?? now;
    return Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
  }
  for (let i = 0; i < cost; i++) recent.push(now);
  hits.set(key, recent);
  while (hits.size > MAX_CLIENTS) hits.delete(hits.keys().next().value!);
  return 0;
}

/** Tests only. */
export function resetRateLimits(): void {
  buckets.clear();
}
