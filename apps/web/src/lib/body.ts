import "server-only";

export type BodyResult = { ok: true; text: string } | { ok: false; status: 400 | 413; error: string };

/**
 * Read a request body as UTF-8 text, stopping as soon as it exceeds `maxBytes`. A Content-Length
 * over the limit is refused without reading, but the header is never trusted on its own: chunked
 * bodies and bodies longer than their declared length are cut off while streaming, so a client
 * can't make the function buffer more than `maxBytes` (plus one chunk).
 */
export async function readBodyText(req: Request, maxBytes: number): Promise<BodyResult> {
  const declared = req.headers.get("content-length");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > maxBytes)) {
    return { ok: false, status: 413, error: "Request body too large." };
  }
  if (!req.body) return { ok: true, text: "" };
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false, status: 413, error: "Request body too large." };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400, error: "Couldn't read the request body." };
  }
  const buf = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    buf.set(c, off);
    off += c.byteLength;
  }
  try {
    return { ok: true, text: new TextDecoder("utf-8", { fatal: true }).decode(buf) };
  } catch {
    return { ok: false, status: 400, error: "Request body must be UTF-8." };
  }
}

/** readBodyText + JSON.parse. */
export async function readJsonBody(
  req: Request,
  maxBytes: number,
): Promise<{ ok: true; value: unknown } | { ok: false; status: 400 | 413; error: string }> {
  const body = await readBodyText(req, maxBytes);
  if (!body.ok) return body;
  try {
    return { ok: true, value: JSON.parse(body.text) as unknown };
  } catch {
    return { ok: false, status: 400, error: "Request body must be JSON." };
  }
}
