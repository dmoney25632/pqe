import "server-only";
import { createHash } from "node:crypto";

/**
 * Small in-memory sliding-window limiter. Each serverless instance keeps its
 * own window, so this is a speed bump, not a wall. For real protection add a
 * Vercel Firewall rate-limit rule on /api/*.
 *
 * IPs are hashed and only held in memory for the window; nothing is stored.
 */
const buckets = new Map<string, Map<string, number[]>>();

export function clientKey(req: Request): string {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
  return createHash("sha256").update(ip).digest("base64url").slice(0, 16);
}

/** Returns 0 when allowed, otherwise seconds until the client may retry. */
export function rateLimit(
  req: Request,
  { name, limit, windowMs }: { name: string; limit: number; windowMs: number },
): number {
  let hits = buckets.get(name);
  if (!hits) buckets.set(name, (hits = new Map()));
  const key = clientKey(req);
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return Math.max(1, Math.ceil((windowMs - (now - recent[0]!)) / 1000));
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  }
  return 0;
}
