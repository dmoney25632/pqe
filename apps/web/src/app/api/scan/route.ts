import { scanFiles, type Finding, type ScanResult } from "@pqe/core";
import type { ShikiTransformer } from "shiki";
import { z } from "zod";
import { readJsonBody } from "@/lib/body";
import { sameSiteJsonOnly } from "@/lib/guard";
import { highlight } from "@/lib/highlight";
import { LIMITS, rateLimitAll } from "@/lib/rate-limit";
import { findingsBucket, recordUsage } from "@/lib/usage";
import { LANGUAGE_OPTIONS, MAX_SCAN_BYTES } from "@/lib/scan-options";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const Body = z.object({
  code: z.string().min(1),
  filename: z.string().min(1).max(200).regex(/^[\w.\-/ ]+$/, "Use a simple file name, like app.ts"),
});

export type ScanApiResponse =
  | { ok: true; result: ScanResult; html: string }
  | { ok: false; error: string };

function lineClass(f: Finding) {
  if (f.quantumRisk === "broken" || f.quantumRisk === "classically-broken") return "hit";
  if (f.quantumRisk === "weakened") return "hit-weak";
  return "hit-info";
}

export async function POST(req: Request) {
  const refused = sameSiteJsonOnly(req);
  if (refused) return refused;
  const retry = rateLimitAll(req, LIMITS.scan);
  if (retry) {
    return Response.json({ ok: false, error: `Too many scans. Try again in ${retry}s.` } satisfies ScanApiResponse, {
      status: 429,
      headers: { "Retry-After": String(retry) },
    });
  }
  // JSON escaping can grow the code up to 6x (\uXXXX), but real editors send far less; allow 2x.
  // The reader stops at the cap even for chunked bodies or a lying Content-Length.
  const raw = await readJsonBody(req, MAX_SCAN_BYTES * 2 + 2048);
  if (!raw.ok) {
    return Response.json(
      { ok: false, error: raw.status === 413 ? "That's more than 200 KB. Use the CLI for big files." : "Invalid request." } satisfies ScanApiResponse,
      { status: raw.status },
    );
  }
  const body = Body.safeParse(raw.value);
  if (!body.success) {
    return Response.json({ ok: false, error: body.error.issues[0]?.message ?? "Invalid request." } satisfies ScanApiResponse, { status: 400 });
  }
  const { code, filename } = body.data;
  if (new TextEncoder().encode(code).length > MAX_SCAN_BYTES) {
    return Response.json({ ok: false, error: "That's more than 200 KB. Use the CLI for big files." } satisfies ScanApiResponse, { status: 413 });
  }

  let result: ScanResult;
  try {
    // In memory only: nothing is written to disk or kept after the response.
    result = scanFiles([{ path: filename.replace(/^\/+/, ""), content: code }]);
    recordUsage(
      ["scan", /\.([a-z0-9]{1,10})$/i.exec(filename)?.[1] ?? "none"],
      ["scan:grade", result.summary.grade],
      ["scan:findings", findingsBucket(result.findings.filter((f) => f.quantumRisk !== "safe" && f.quantumRisk !== "pq-safe").length)],
    );
  } catch (err) {
    console.error("[scan]", err);
    const msg = err instanceof Error ? err.message : "";
    return Response.json(
      { ok: false, error: /not implemented/i.test(msg) ? "The scanner is still being set up. Try again soon." : "The scanner hit a problem with this input." } satisfies ScanApiResponse,
      { status: 503 },
    );
  }

  const byLine = new Map<number, Finding[]>();
  for (const f of result.findings) byLine.set(f.line, [...(byLine.get(f.line) ?? []), f]);
  const marker: ShikiTransformer = {
    line(node, line) {
      const hits = byLine.get(line);
      node.properties["data-line"] = line;
      if (!hits) return;
      this.addClassToHast(node, lineClass(hits[0]!));
      node.properties.id = `L${line}`;
    },
  };
  const lang = LANGUAGE_OPTIONS.find((l) => filename.toLowerCase().endsWith(l.ext))?.shiki ?? filename.split(".").pop();
  const html = await highlight(code, lang, [marker]);
  return Response.json({ ok: true, result, html } satisfies ScanApiResponse, { headers: { "Cache-Control": "no-store" } });
}
