"use client";

import { motion, useMotionValue, useSpring, useTransform, type MotionValue } from "motion/react";
import { useEffect } from "react";
import { cn } from "@/lib/utils";

type Shape = "sphere" | "cube" | "capsule" | "pill" | "disc";

type Pebble = {
  shape: Shape;
  color: "amber" | "lilac" | "sage" | "pearl" | "rose" | "qubit";
  /** position in % of the container */
  x: number;
  y: number;
  size: number;
  rotate?: number;
  depth: number; // parallax strength
  float: number; // seconds per float cycle
};

const GRADIENTS: Record<Pebble["color"], string> = {
  amber: "radial-gradient(circle at 32% 28%, #f8d39a 0%, #e49a3d 42%, #b46b1d 100%)",
  lilac: "linear-gradient(145deg, #efe4f2 0%, #d5c3dc 45%, #b9a2c4 100%)",
  sage: "radial-gradient(circle at 34% 30%, #c4ddd3 0%, #7fa597 45%, #557a6d 100%)",
  pearl: "linear-gradient(160deg, #ffffff 0%, #f1efe8 45%, #cfccc2 100%)",
  rose: "radial-gradient(circle at 32% 28%, #f3c9bf 0%, #c9877a 50%, #8b4c42 100%)",
  qubit: "radial-gradient(circle at 32% 28%, #e3e5fb 0%, #8e96de 46%, #3b45a8 100%)",
};

const SHAPES: Record<Shape, (s: number) => React.CSSProperties> = {
  sphere: (s) => ({ width: s, height: s, borderRadius: "9999px" }),
  disc: (s) => ({ width: s, height: s * 0.86, borderRadius: "9999px" }),
  cube: (s) => ({ width: s, height: s, borderRadius: s * 0.22 }),
  capsule: (s) => ({ width: s * 0.5, height: s * 1.25, borderRadius: "9999px" }),
  pill: (s) => ({ width: s * 1.35, height: s * 0.62, borderRadius: "9999px" }),
};

export type { Pebble };

export const HERO_PEBBLES: Pebble[] = [
  { shape: "sphere", color: "qubit", x: 12, y: 18, size: 42, depth: 26, float: 6.5 },
  { shape: "cube", color: "lilac", x: 5, y: 44, size: 34, rotate: -8, depth: 18, float: 7.5 },
  { shape: "capsule", color: "pearl", x: 88, y: 16, size: 40, rotate: 8, depth: 30, float: 6 },
  { shape: "sphere", color: "sage", x: 93, y: 46, size: 24, depth: 14, float: 8 },
  { shape: "pill", color: "amber", x: 84, y: 70, size: 30, rotate: -14, depth: 22, float: 7 },
  { shape: "disc", color: "rose", x: 9, y: 74, size: 20, depth: 12, float: 9 },
];

/** Soft 3D shapes that drift, float and follow the pointer a little. */
export function Pebbles({
  pebbles = HERO_PEBBLES,
  className,
  delay = 0.2,
}: {
  pebbles?: Pebble[];
  className?: string;
  delay?: number;
}) {
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const sx = useSpring(px, { stiffness: 60, damping: 20 });
  const sy = useSpring(py, { stiffness: 60, damping: 20 });

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      px.set(e.clientX / window.innerWidth - 0.5);
      py.set(e.clientY / window.innerHeight - 0.5);
    };
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      px.set(Math.max(-0.5, Math.min(0.5, e.gamma / 60)));
      py.set(Math.max(-0.5, Math.min(0.5, (e.beta - 45) / 60)));
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("deviceorientation", onTilt, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("deviceorientation", onTilt);
    };
  }, [px, py]);

  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      {pebbles.map((p, i) => (
        <PebbleItem key={i} p={p} i={i} sx={sx} sy={sy} delay={delay} />
      ))}
    </div>
  );
}

function PebbleItem({
  p,
  i,
  sx,
  sy,
  delay,
}: {
  p: Pebble;
  i: number;
  sx: MotionValue<number>;
  sy: MotionValue<number>;
  delay: number;
}) {
  const x = useTransform(sx, (v) => v * p.depth);
  const y = useTransform(sy, (v) => v * p.depth);
  return (
    <motion.div className="absolute" style={{ left: `${p.x}%`, top: `${p.y}%`, x, y }}>
      <motion.div
        initial={{ opacity: 0, scale: 0.4, y: 30 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 120, damping: 14, delay: delay + i * 0.08 }}
      >
        <motion.div
          animate={{ y: [0, -10, 0], rotate: [p.rotate ?? 0, (p.rotate ?? 0) + 6, p.rotate ?? 0] }}
          transition={{ duration: p.float, repeat: Infinity, ease: "easeInOut", delay: i * 0.4 }}
          style={{
            ...SHAPES[p.shape](p.size),
            background: GRADIENTS[p.color],
            boxShadow:
              "0 18px 30px -12px rgb(40 30 20 / 0.35), inset -3px -5px 10px rgb(0 0 0 / 0.12), inset 3px 4px 8px rgb(255 255 255 / 0.5)",
            marginLeft: -p.size / 2,
            marginTop: -p.size / 2,
          }}
        />
      </motion.div>
    </motion.div>
  );
}
