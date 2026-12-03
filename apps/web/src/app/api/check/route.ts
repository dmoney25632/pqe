import { z } from "zod";
import { runCheck } from "@/lib/check";
import type { CheckResponse } from "@/lib/check-types";
import { parseHostInput } from "@/lib/host";
import { rateLimit } from "@/lib/rate-limit";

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
  const retry = rateLimit(req, { name: "check", limit: 10, windowMs: 60_000 });
  if (retry) {
    return json({ ok: false, kind: "rate-limited", message: "Too many checks. Try again in a moment.", retryAfter: retry }, 429, {
      "Retry-After": String(retry),
    });
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return json({ ok: false, kind: "invalid", message: "Send JSON like {\"host\": \"example.com\"}." }, 400);
  }
  const body = Body.safeParse(raw);
  if (!body.success) return json({ ok: false, kind: "invalid", message: "Send a host, like example.com." }, 400);

  // Only a hostname (and optional port) is ever accepted — never a URL path or scheme other than https.
  const parsed = parseHostInput(body.data.host);
  if ("error" in parsed) return json({ ok: false, kind: "invalid", message: parsed.error }, 400);
  const port = body.data.port ?? parsed.port ?? 443;

  const res = await runCheck(parsed.host, port);
  const status = res.ok ? 200 : res.kind === "invalid" ? 400 : res.kind === "blocked" ? 403 : res.kind === "unavailable" ? 503 : 200;
  return json(res, status);
}

export function GET() {
  return Response.json(
    { usage: "POST {\"host\": \"example.com\", \"port\": 443}" },
    { status: 405, headers: { Allow: "POST", "Cache-Control": "no-store" } },
  );
}
