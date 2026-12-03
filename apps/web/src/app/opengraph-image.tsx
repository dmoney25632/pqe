import { ImageResponse } from "next/og";
import { OG, OG_SIZE, OgLattice, ogFonts, OgWordmark } from "@/lib/og";

export const runtime = "nodejs";
export const alt = "pqe — get ready for post-quantum cryptography";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image() {
  const fonts = await ogFonts();
  return new ImageResponse(
    (
      <div style={{ display: "flex", position: "relative", width: "100%", height: "100%", background: OG.paper, color: OG.ink, padding: 64, flexDirection: "column", fontFamily: OG.sans }}>
        <OgLattice left={760} top={90} cols={9} rows={13} gap={46} lit={[4, 5]} />
        <OgWordmark />
        <div style={{ display: "flex", flexDirection: "column", fontFamily: OG.serif, fontSize: 104, lineHeight: 0.95, letterSpacing: -3, marginTop: 56 }}>
          <span>Get ready for</span>
          <span style={{ fontStyle: "italic" }}>post-quantum.</span>
        </div>
        <div style={{ display: "flex", fontSize: 28, color: OG.muted, marginTop: 28, maxWidth: 720 }}>
          Check any website. Scan your code. Add it to your AI.
        </div>
        <div style={{ display: "flex", marginTop: "auto", gap: 12 }}>
          {["Free", "Open source", "No sign-up"].map((t) => (
            <div key={t} style={{ display: "flex", background: OG.mint, color: OG.mintInk, borderRadius: 30, padding: "8px 18px", fontSize: 22 }}>{t}</div>
          ))}
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
