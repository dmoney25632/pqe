import { isPublicTlsPort, PUBLIC_TLS_PORTS } from "@pqe/core/mcp";
import { z } from "zod";
import { readJsonBody } from "@/lib/body";
import { sameSiteJsonOnly } from "@/lib/guard";
import { runCheck } from "@/lib/check";
import { recordUsage } from "@/lib/usage";
import type { CheckResponse } from "@/lib/check-types";
import { parseHostInput } from "@/lib/host";
import { LIMITS, rateLimitAll } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({
  host: z.string().min(1).max(300),
  port: z.coerce.number().int().min(1).max(65535).optional(),
});

function json(body: CheckResponse, status = 200, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

export async function POST(req: Request) {
  const refused = sameSiteJsonOnly(req);
  if (refused) return refused;
  const retry = rateLimitAll(req, LIMITS.check);
  if (retry) {
    return json({ ok: false, kind: "rate-limited", message: "Too many checks. Try again in a moment.", retryAfter: retry }, 429, {
      "Retry-After": String(retry),
    });
  }

  // A real body is ~50 bytes; never buffer more than 4 KB.
  const raw = await readJsonBody(req, 4096);
  if (!raw.ok) {
    return json({ ok: false, kind: "invalid", message: raw.status === 413 ? "Request too large." : "Send JSON like {\"host\": \"example.com\"}." }, raw.status);
  }
  const body = Body.safeParse(raw.value);
  if (!body.success) return json({ ok: false, kind: "invalid", message: "Send a host, like example.com." }, 400);

  // Only a hostname (and optional port) is ever accepted — never a URL path or scheme other than https.
  const parsed = parseHostInput(body.data.host);
  if ("error" in parsed) return json({ ok: false, kind: "invalid", message: parsed.error }, 400);
  const port = body.data.port ?? parsed.port ?? 443;
  // A public checker must not double as a port scanner: standard TLS ports only.
  if (!isPublicTlsPort(port)) {
    return json(
      { ok: false, kind: "invalid", message: `Only standard TLS ports can be checked here (${PUBLIC_TLS_PORTS.join(", ")}). Use the CLI for others.` },
      400,
    );
  }

  const res = await runCheck(parsed.host, port);
  if (res.ok) recordUsage(["check", res.result.pq.x25519mlkem768 ? "pq" : "classical"], ["check:grade", res.result.grade]);
  else if (res.kind !== "invalid" && res.kind !== "rate-limited") recordUsage(["check", res.kind]);
  const status = res.ok ? 200 : res.kind === "invalid" ? 400 : res.kind === "blocked" ? 403 : res.kind === "unavailable" ? 503 : res.kind === "rate-limited" ? 429 : 200;
  return json(res, status, !res.ok && res.retryAfter ? { "Retry-After": String(res.retryAfter) } : {});
}

export function GET() {
  return Response.json(
    { usage: "POST {\"host\": \"example.com\", \"port\": 443}" },
    { status: 405, headers: { Allow: "POST", "Cache-Control": "no-store" } },
  );
}
