import { ImageResponse } from "next/og";

/** The points of the pqe mark, in app/icon.svg's 64×64 coordinates: [x, y, radius, highlighted]. */
const POINTS: [number, number, number, boolean][] = [
  [12.7, 18.7, 3.3, false],
  [27.1, 18.7, 3.3, false],
  [41.4, 18.7, 3.3, false],
  [17.7, 32.0, 3.3, false],
  [32.0, 32.0, 3.3, false],
  [46.3, 32.0, 5.6, true],
  [22.6, 45.3, 3.3, false],
  [36.9, 45.3, 3.3, false],
  [51.3, 45.3, 3.3, false],
];

/**
 * The pqe mark as a PNG, for home-screen icons on phones. `maskable` shrinks the mark into Android's
 * safe zone (the middle 80%) so a circle or squircle crop never cuts it.
 */
export function appIcon(size: number, { maskable = false } = {}) {
  const k = maskable ? 0.78 : 1;
  const s = (size / 64) * k;
  const off = (size - 64 * s) / 2;
  return new ImageResponse(
    (
      <div style={{ width: size, height: size, display: "flex", position: "relative", background: "#f5f4eb" }}>
        {POINTS.map(([x, y, r, hi]) => (
          <div
            key={`${x}-${y}`}
            style={{
              position: "absolute",
              left: off + (x - r) * s,
              top: off + (y - r) * s,
              width: 2 * r * s,
              height: 2 * r * s,
              borderRadius: 2 * r * s,
              background: hi ? "#3b45a8" : "rgba(51,51,52,0.62)",
            }}
          />
        ))}
      </div>
    ),
    { width: size, height: size },
  );
}
