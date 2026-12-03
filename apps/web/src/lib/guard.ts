import "server-only";

/**
 * For the website's own API routes (/api/check, /api/scan), which only our pages call.
 *
 * - Content-Type must be application/json. That makes a cross-origin browser request "non-simple",
 *   so the browser sends a CORS preflight first; these routes send no CORS headers, so the browser
 *   refuses. Another site can't make its visitors' browsers spend our checker.
 * - A browser that says the request is cross-site (Sec-Fetch-Site) is refused outright, as a
 *   second check. Non-browser clients (curl, scripts) don't send it and are covered by rate limits.
 *
 * Returns an error Response to send, or null to carry on.
 */
export function sameSiteJsonOnly(req: Request): Response | null {
  if (req.headers.get("sec-fetch-site") === "cross-site") {
    return Response.json({ ok: false, error: "Cross-site requests aren't allowed." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  const type = (req.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  if (type !== "application/json") {
    return Response.json(
      { ok: false, error: "Send JSON with Content-Type: application/json." },
      { status: 415, headers: { "Cache-Control": "no-store" } },
    );
  }
  return null;
}
