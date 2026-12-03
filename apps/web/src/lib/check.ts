import "server-only";
import { checkDomain, type DomainCheckResult } from "@pqe/core";
import type { CheckErrorKind, CheckResponse } from "./check-types";
import { TtlLru } from "./lru";

const TEN_MIN = 10 * 60 * 1000;
const cache = new TtlLru<CheckResponse>(500, TEN_MIN);
const inflight = new Map<string, Promise<CheckResponse>>();

export function classifyError(message: string): CheckErrorKind {
  const m = message.toLowerCase();
  if (/private|internal|reserved|loopback|link-local|not allowed|blocked|forbidden|disallowed|local address/.test(m)) return "blocked";
  if (/enotfound|eai_again|getaddrinfo|resolve|nxdomain|no address|dns/.test(m)) return "dns";
  if (/timeout|timed out|etimedout/.test(m)) return "timeout";
  if (/not implemented/.test(m)) return "unavailable";
  if (/invalid host|invalid hostname|invalid domain/.test(m)) return "invalid";
  return "unreachable";
}

function fromResult(result: DomainCheckResult): CheckResponse {
  if (!result.reachable) {
    const message = result.error ?? "The site could not be reached.";
    return { ok: false, kind: classifyError(message), message };
  }
  return { ok: true, result, cached: false };
}

/** checkDomain with a 10-minute LRU and request coalescing, so repeat checks are instant. */
export async function runCheck(host: string, port = 443): Promise<CheckResponse> {
  const key = `${host}:${port}`;
  const hit = cache.get(key);
  if (hit) return hit.ok ? { ...hit, cached: true } : hit;
  const pending = inflight.get(key);
  if (pending) return pending;

  const p = (async (): Promise<CheckResponse> => {
    try {
      const res = fromResult(await checkDomain(host, { port }));
      // Remember failures briefly so a broken host can't be used to hammer the checker.
      cache.set(key, res, res.ok ? TEN_MIN : 60_000);
      return res;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const kind = classifyError(message);
      const res: CheckResponse = { ok: false, kind, message: kind === "unavailable" ? "The checker isn't available right now." : message };
      if (kind !== "unavailable") cache.set(key, res, 60_000);
      return res;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, p);
  return p;
}
