import { ImageResponse } from "next/og";
import { getArticle, getArticles } from "@/lib/learn";
import { OG, OG_SIZE, OgLattice, ogFonts, OgWordmark } from "@/lib/og";

export const runtime = "nodejs";
export const alt = "pqe Learn article";
export const size = OG_SIZE;
export const contentType = "image/png";

export function generateStaticParams() {
  return getArticles().map((a) => ({ slug: a.slug }));
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = getArticle(slug);
  const fonts = await ogFonts();
  const title = a?.title ?? "Learn post-quantum cryptography";
  return new ImageResponse(
    (
      <div style={{ display: "flex", position: "relative", flexDirection: "column", width: "100%", height: "100%", background: OG.paper, color: OG.ink, padding: 64, fontFamily: OG.sans }}>
        <OgLattice left={900} top={70} cols={6} rows={6} gap={40} lit={[2, 3]} />
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <OgWordmark />
          <div style={{ display: "flex", background: OG.mint, color: OG.mintInk, borderRadius: 30, padding: "6px 16px", fontSize: 20 }}>Learn</div>
        </div>
        <div style={{ display: "flex", fontFamily: OG.serif, fontSize: title.length > 48 ? 70 : 86, lineHeight: 1, letterSpacing: -2, marginTop: "auto", maxWidth: 980 }}>{title}</div>
        {a?.description && <div style={{ display: "flex", fontSize: 26, color: OG.muted, marginTop: 22, maxWidth: 900 }}>{a.description}</div>}
      </div>
    ),
    { ...size, fonts },
  );
}
