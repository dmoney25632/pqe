import { appIcon } from "@/lib/app-icon";

// Home-screen icons for the web app manifest: /app-icon/192, /app-icon/512, /app-icon/maskable-512.
const SIZES = { "192": { size: 192 }, "512": { size: 512 }, "maskable-512": { size: 512, maskable: true } } as const;

export const dynamic = "force-static";

export function generateStaticParams() {
  return Object.keys(SIZES).map((size) => ({ size }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const spec = SIZES[(await params).size as keyof typeof SIZES];
  if (!spec) return new Response("Not found", { status: 404 });
  return appIcon(spec.size, { maskable: "maskable" in spec });
}
