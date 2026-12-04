import { randomBytes } from "node:crypto";
import { z } from "zod";
import { readJsonBody } from "@/lib/body";
import { sameSiteJsonOnly } from "@/lib/guard";
import { LIMITS, rateLimitAll } from "@/lib/rate-limit";
import { db, ensureSchema, recordUsage } from "@/lib/usage";

/**
 * "Was this helpful?" answers from the website. Stores exactly what the person sent (thumbs up or down,
 * the grade on screen, and an optional note and contact they chose to type) with a timestamp.
 * No IP address, user agent or cookie is stored. See /privacy.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGES = ["check", "scan", "start", "install", "learn"] as const;

const Note = {
  comment: z.string().trim().max(1000).optional(),
  contact: z.string().trim().max(200).optional(),
};
/** A thumbs up or down (sent as soon as it's clicked), or a note added to it afterwards. */
const Body = z.union([
  z.object({ page: z.enum(PAGES), helpful: z.boolean(), grade: z.enum(["A", "B", "C", "D", "F"]).optional(), ...Note }),
  z.object({ id: z.number().int().positive(), token: z.string().regex(/^[a-f0-9]{32}$/), ...Note }),
]);

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

export async function POST(req: Request) {
  const blocked = sameSiteJsonOnly(req);
  if (blocked) return blocked;
  const retry = rateLimitAll(req, LIMITS.feedback);
  if (retry) return json({ ok: false, error: "Thanks! That's plenty of feedback for now." }, 429, { "Retry-After": String(retry) });

  const raw = await readJsonBody(req, 8 * 1024);
  if (!raw.ok) return json({ ok: false, error: "Invalid request." }, raw.status);
  const body = Body.safeParse(raw.value);
  if (!body.success) return json({ ok: false, error: "Invalid request." }, 400);

  const q = db();
  if (!q) return json({ ok: false, error: "Feedback isn't switched on yet." }, 503);
  const data = body.data;
  try {
    await ensureSchema();
    if ("id" in data) {
      // Add a note to the answer this browser just gave; the token proves it's the same person.
      await q.query(
        `UPDATE feedback SET comment = COALESCE($3, comment), contact = COALESCE($4, contact), edit_token = NULL
         WHERE id = $1 AND edit_token = $2 AND created_at > now() - interval '1 hour'`,
        [data.id, data.token, data.comment || null, data.contact || null],
      );
      return json({ ok: true });
    }
    const token = randomBytes(16).toString("hex");
    const rows = (await q.query(
      `INSERT INTO feedback (page, helpful, grade, comment, contact, edit_token) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [data.page, data.helpful, data.grade ?? null, data.comment || null, data.contact || null, token],
    )) as { id: string | number }[];
    recordUsage(["feedback", `${data.page}:${data.helpful ? "up" : "down"}`]);
    return json({ ok: true, id: Number(rows[0]?.id), token });
  } catch (e) {
    console.error("[feedback]", (e as Error).message);
    return json({ ok: false, error: "Couldn't save that right now." }, 503);
  }
}
