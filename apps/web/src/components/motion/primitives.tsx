"use client";

import { animate, motion, useInView, useMotionValue, useTransform, type HTMLMotionProps } from "motion/react";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export const EASE_OUT = [0.16, 1, 0.3, 1] as const;

/**
 * Fade + rise + un-blur. On mount it is pure CSS (so it never waits for hydration and
 * content shows even without JavaScript); with `inView` it animates when scrolled into view.
 */
export function Reveal({
  delay = 0,
  y = 16,
  inView = false,
  className,
  children,
  style,
  ...rest
}: { delay?: number; y?: number; inView?: boolean } & HTMLMotionProps<"div">) {
  if (!inView) {
    return (
      <div
        className={cn("reveal", className)}
        style={{ animationDelay: `${delay}s`, ["--reveal-y" as string]: `${y}px`, ...(style as React.CSSProperties) }}
        {...(rest as React.HTMLAttributes<HTMLDivElement>)}
      >
        {children as React.ReactNode}
      </div>
    );
  }
  return (
    <motion.div
      data-reveal
      initial={{ opacity: 0, y, filter: "blur(8px)" }}
      whileInView={{ opacity: 1, y: 0, filter: "blur(0px)", transitionEnd: { filter: "none" } }}
      viewport={{ once: true, margin: "0px 0px -12% 0px" }}
      transition={{ duration: 0.8, ease: EASE_OUT, delay }}
      className={className}
      style={style}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

type Word = string | { text: string; italic?: boolean };

/**
 * Editorial word-by-word headline reveal (CSS only). Each word rises out of a mask.
 * Pass `{ text, italic: true }` for the serif-italic accent words.
 */
export function SplitWords({
  words,
  delay = 0,
  stagger = 0.08,
  className,
  as: Tag = "h1",
  lineBreakAfter = [],
}: {
  words: Word[];
  delay?: number;
  stagger?: number;
  className?: string;
  as?: "h1" | "h2" | "p";
  lineBreakAfter?: number[];
}) {
  const label = words.map((w) => (typeof w === "string" ? w : w.text)).join(" ");
  return (
    <Tag className={className} aria-label={label}>
      {words.map((w, i) => {
        const text = typeof w === "string" ? w : w.text;
        const italic = typeof w !== "string" && w.italic;
        return (
          <span key={i} aria-hidden>
            <span className="inline-block overflow-hidden pb-[0.12em] align-bottom">
              <span className={cn("split-word inline-block", italic && "italic")} style={{ animationDelay: `${delay + i * stagger}s` }}>
                {text}
              </span>
            </span>
            {lineBreakAfter.includes(i) ? <br /> : i < words.length - 1 ? " " : null}
          </span>
        );
      })}
    </Tag>
  );
}

/** Number that counts up when it scrolls into view. */
export function CountUp({
  value,
  delay = 0,
  duration = 1.2,
  suffix = "",
  className,
}: {
  value: number;
  delay?: number;
  duration?: number;
  suffix?: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const mv = useMotionValue(0);
  const rounded = useTransform(mv, (v) => `${Math.round(v)}${suffix}`);

  useEffect(() => {
    if (!inView) return;
    const controls = animate(mv, value, { duration, delay, ease: EASE_OUT });
    return () => controls.stop();
  }, [inView, mv, value, delay, duration]);

  return (
    <motion.span ref={ref} className={cn("tabular-nums", className)}>
      {rounded}
    </motion.span>
  );
}

/** Horizontal bar that grows from 0 when in view. */
export function GrowBar({
  value,
  delay = 0,
  className,
  barClassName,
}: {
  value: number;
  delay?: number;
  className?: string;
  barClassName?: string;
}) {
  return (
    <div className={cn("overflow-hidden rounded-full bg-paper-3", className)}>
      <motion.div
        className={cn("h-full origin-left rounded-full", barClassName)}
        style={{ width: `${Math.max(value, 2)}%` }}
        initial={{ scaleX: 0 }}
        whileInView={{ scaleX: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 1.1, ease: EASE_OUT, delay }}
      />
    </div>
  );
}
