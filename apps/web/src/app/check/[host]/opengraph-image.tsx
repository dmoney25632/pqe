import { ImageResponse } from "next/og";
import { getCachedCheck } from "@/lib/check";
import { parseHostInput } from "@/lib/host";
import { OG, OG_SIZE, OgLattice, ogFonts, OgWordmark } from "@/lib/og";
import { pqStatus } from "@/lib/pq-status";
import { GRADE } from "@/lib/risk";
import { SITE_URL } from "@/lib/site";

export const runtime = "nodejs";
export const alt = "Post-quantum readiness result";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ host: string }> }) {
  const { host: raw } = await params;
  const parsed = parseHostInput(decodeURIComponent(raw));
  const host = "error" in parsed ? "your website" : parsed.host;
  // Crawlers fetch this for any /check/<anything> URL with no rate limit, so it never starts a live
  // TLS check: it shows the grade only if someone checked the site recently on this instance.
  const res = "error" in parsed ? null : (getCachedCheck(parsed.host, 443) ?? null);
  const fonts = await ogFonts();
  const r = res?.ok ? res.result : null;
  const g = r ? GRADE[r.grade] : null;
  const pq = r ? pqStatus(r) : "no";
  const hostSize = host.length > 26 ? 62 : host.length > 18 ? 78 : 96;

  return new ImageResponse(
    (
      <div style={{ display: "flex", position: "relative", width: "100%", height: "100%", background: OG.paper, color: OG.ink, padding: 64, fontFamily: OG.sans }}>
        <OgLattice left={430} top={470} cols={8} rows={4} gap={40} />
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <OgWordmark />
            <div style={{ display: "flex", background: OG.mint, color: OG.mintInk, borderRadius: 30, padding: "6px 16px", fontSize: 20 }}>Post-quantum check</div>
          </div>
          <div style={{ display: "flex", fontFamily: OG.serif, fontSize: hostSize, letterSpacing: -2, lineHeight: 1, marginTop: 56, maxWidth: 700 }}>{host}</div>
          {r ? (
            <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 28 }}>
              <div style={{ display: "flex", fontSize: 30, color: OG.muted }}>Post-quantum key exchange:</div>
              <div style={{ display: "flex", fontFamily: OG.serif, fontSize: 52, color: pq === "yes" ? "#1d4a2b" : pq === "partial" ? "#7a4d00" : "#a3261b" }}>{pq === "yes" ? "Yes" : pq === "partial" ? "Partly" : "No"}</div>
            </div>
          ) : (
            <div style={{ display: "flex", fontSize: 30, color: OG.muted, marginTop: 28, maxWidth: 640 }}>
              Does it protect visitors from “harvest now, decrypt later”?
            </div>
          )}
          <div style={{ display: "flex", marginTop: "auto", fontSize: 22, color: OG.muted }}>Check yours free at {SITE_URL.replace(/^https?:\/\//, "")}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: 330 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 300,
              height: 300,
              borderRadius: 72,
              background: g ? g.hexBg : OG.paper2,
              color: g ? g.hex : OG.ink,
              border: `10px solid ${OG.card}`,
              fontFamily: OG.serif,
              fontSize: r ? 240 : 180,
              lineHeight: 1,
              paddingBottom: 24,
            }}
          >
            {r ? r.grade : "?"}
          </div>
          <div style={{ display: "flex", fontSize: 26, marginTop: 18, color: OG.ink }}>{g ? g.word : "Find out in seconds"}</div>
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
