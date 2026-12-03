import "server-only";
import { checkDomain, type DomainCheckResult } from "@pqe/core";
import { normalizeHost } from "@pqe/core/tls";
import type { CheckErrorKind, CheckResponse } from "./check-types";
import { TtlLru } from "./lru";

const TEN_MIN = 10 * 60 * 1000;
const cache = new TtlLru<CheckResponse>(500, TEN_MIN);
const inflight = new Map<string, Promise<CheckResponse>>();
/** Each check opens ~7 TLS connections; cap how many run at once on one instance. */
const MAX_INFLIGHT = 20;

export function classifyError(message: string): CheckErrorKind {
  // Ignore the quoted host name: "Couldn't find "internal-tools.com" in DNS" is a DNS error.
  const m = message.toLowerCase().replace(/"[^"]*"/g, '""');
  if (/^refusing to check|private|internal|reserved|loopback|link-local|not allowed|blocked|forbidden|disallowed|local address|non-public/.test(m)) return "blocked";
  if (/enotfound|eai_again|getaddrinfo|resolve|nxdomain|no address|dns/.test(m)) return "dns";
  if (/timeout|timed out|etimedout/.test(m)) return "timeout";
  if (/not implemented/.test(m)) return "unavailable";
  if (/invalid host|invalid hostname|invalid domain|isn't a valid|must be/.test(m)) return "invalid";
  return "unreachable";
}

function fromResult(result: DomainCheckResult): CheckResponse {
  if (!result.reachable) {
    const message = result.error ?? "The site could not be reached.";
    return { ok: false, kind: classifyError(message), message };
  }
  return { ok: true, result, cached: false };
}

/** One cache entry per target however it was typed: "Example.COM.", "https://example.com/x", "example.com". */
export function cacheKey(host: string, port: number): string {
  let h = host;
  try {
    h = normalizeHost(host);
  } catch {
    h = host.trim().toLowerCase();
  }
  return `${h}:${port}`;
}

/** A cached result, without ever starting a live check (for crawler-facing routes such as OG images). */
export function getCachedCheck(host: string, port = 443): CheckResponse | undefined {
  const hit = cache.get(cacheKey(host, port));
  return hit?.ok ? { ...hit, cached: true } : hit;
}

/** checkDomain with a 10-minute LRU and request coalescing, so repeat checks are instant. */
export async function runCheck(host: string, port = 443): Promise<CheckResponse> {
  const key = cacheKey(host, port);
  const hit = cache.get(key);
  if (hit) return hit.ok ? { ...hit, cached: true } : hit;
  const pending = inflight.get(key);
  if (pending) return pending;
  if (inflight.size >= MAX_INFLIGHT) {
    return { ok: false, kind: "rate-limited", message: "The checker is busy. Try again in a few seconds.", retryAfter: 5 };
  }

  const p = (async (): Promise<CheckResponse> => {
    try {
      const res = fromResult(await checkDomain(host, { port }));
      // Remember failures briefly so a broken host can't be used to hammer the checker.
      cache.set(key, res, res.ok ? TEN_MIN : 60_000);
      return res;
    } catch (err) {
      // Unexpected: checkDomain reports bad input and network failures in its result. Don't leak internals.
      console.error("[check]", err);
      return { ok: false, kind: "unavailable", message: "The checker isn't available right now." };
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, p);
  return p;
}

/** runCheck as a DomainCheckResult, for the remote MCP server's check_domain tool. */
export async function checkDomainCached(host: string, port: number): Promise<DomainCheckResult> {
  const res = await runCheck(host, port);
  if (res.ok) return res.result;
  return {
    host,
    port,
    checkedAt: new Date().toISOString(),
    reachable: false,
    error: res.message,
    pq: { x25519mlkem768: false, x25519kyber768Draft: false, otherGroups: [] },
    tls: { supportsTls13: false },
    score: 0,
    grade: "F",
    headline: "Couldn't check this site.",
    notes: [],
  };
}
