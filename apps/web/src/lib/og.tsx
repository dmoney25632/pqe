/* Shared pieces for next/og ImageResponse renders (Satori: flexbox only, hex colours). */
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const OG_SIZE = { width: 1200, height: 630 };

export const OG = {
  paper: "#f5f4eb",
  paper2: "#eceadd",
  paper3: "#e0ddcf",
  card: "#fbfaf4",
  ink: "#333334",
  ink2: "#1e1e1c",
  muted: "#77766f",
  border: "#dcd9cc",
  mint: "#d0f6d8",
  mintInk: "#1d4a2b",
  qubit: "#3b45a8",
  serif: "Instrument Serif",
  sans: "Geist",
};

type OgFont = { name: string; data: Buffer; weight: 400 | 600; style: "normal" | "italic" };
let fonts: Promise<OgFont[]> | undefined;

/** Fonts for OG images (Satori needs TTF/OTF/WOFF; files live in /assets/fonts). */
export function ogFonts(): Promise<OgFont[]> {
  fonts ??= Promise.all(
    (
      [
        ["Geist", "Geist-Regular.ttf", 400, "normal"],
        ["Geist", "Geist-SemiBold.ttf", 600, "normal"],
        ["Instrument Serif", "InstrumentSerif-Regular.woff", 400, "normal"],
        ["Instrument Serif", "InstrumentSerif-Italic.woff", 400, "italic"],
      ] as const
    ).map(async ([name, file, weight, style]) => ({
      name,
      data: await readFile(join(process.cwd(), "assets/fonts", file)),
      weight,
      style,
    })),
  );
  return fonts;
}

/** The slanted dot lattice, drawn as absolutely-positioned dots (Satori has no CSS patterns). */
export function OgLattice({ left, top, cols, rows, gap = 34, lit }: { left: number; top: number; cols: number; rows: number; gap?: number; lit?: [number, number] }) {
  const dots: React.ReactNode[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const isLit = lit && lit[0] === r && lit[1] === c;
      const size = isLit ? 18 : 6;
      dots.push(
        <div
          key={`${r}-${c}`}
          style={{
            position: "absolute",
            left: left + c * gap + r * gap * 0.34 - size / 2,
            top: top + r * gap * 0.9 - size / 2,
            width: size,
            height: size,
            borderRadius: size,
            background: isLit ? OG.qubit : OG.ink,
            opacity: isLit ? 1 : 0.16 + 0.1 * Math.sin((r + c) * 0.9) ** 2,
          }}
        />,
      );
    }
  }
  return <>{dots}</>;
}

export function OgWordmark({ size = 34 }: { size?: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, fontFamily: OG.serif, fontSize: size, color: OG.ink, border: `1.5px solid ${OG.border}`, borderRadius: 40, background: OG.paper2, padding: "2px 20px 4px 18px" }}>
      <div style={{ display: "flex", width: 12, height: 12, borderRadius: 12, background: OG.qubit }} />
      <span>pq</span>
      <span style={{ fontStyle: "italic", marginLeft: -10 }}>e</span>
    </div>
  );
}
