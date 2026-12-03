import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { createZip, type ZipEntry } from "@/lib/zip";

// Built once at build time from skills/post-quantum-readiness and served as a static file.
export const dynamic = "force-static";

const SKILL = "post-quantum-readiness";

function skillDir(): string {
  const candidates = [path.resolve(process.cwd(), "../../skills", SKILL), path.resolve(process.cwd(), "skills", SKILL)];
  return process.env.PQE_SKILL_DIR ?? candidates[0]!;
}

async function collect(dir: string, prefix: string): Promise<ZipEntry[]> {
  const out: ZipEntry[] = [];
  const items = (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
  for (const it of items) {
    if (it.name.startsWith(".")) continue;
    const full = path.join(dir, it.name);
    const name = `${prefix}/${it.name}`;
    if (it.isDirectory()) out.push(...(await collect(full, name)));
    else if (it.isFile()) out.push({ name, data: new Uint8Array(await readFile(full)) });
  }
  return out;
}

export async function GET() {
  const entries = await collect(skillDir(), SKILL);
  const zip = createZip(entries);
  return new Response(zip as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${SKILL}.zip"`,
      "Cache-Control": "public, max-age=3600",
    },
  });
}
