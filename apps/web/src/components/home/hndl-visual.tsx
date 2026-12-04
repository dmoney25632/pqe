"use client";

import { Lock, LockOpen } from "lucide-react";
import { AnimatePresence, motion, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * "Harvest now, decrypt later", animated:
 * 1. Messages flow between you and a server, locked.
 * 2. An eavesdropper quietly copies each one into storage.
 * 3. Years pass. A quantum computer arrives. Every stored lock opens.
 */
type Phase = "harvest" | "years" | "decrypt";

const PACKETS = 6;

export function HndlVisual() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: "-15% 0px" });
  const reduce = useReducedMotion();
  const [animPhase, setPhase] = useState<Phase>("harvest");
  const [animStored, setStored] = useState(0);
  const [animYear, setYear] = useState(2026);
  // Reduced motion: show the final frame (every stored message unlocked) and don't animate.
  const phase: Phase = reduce ? "decrypt" : animPhase;
  const stored = reduce ? PACKETS : animStored;
  const year = reduce ? 2035 : animYear;

  useEffect(() => {
    if (reduce || !inView) return;
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, fn: () => void) => timers.push(setTimeout(() => !cancelled && fn(), ms));

    function cycle(offset: number) {
      at(offset, () => {
        setPhase("harvest");
        setStored(0);
        setYear(2026);
      });
      for (let i = 1; i <= PACKETS; i++) at(offset + 400 + i * 700, () => setStored(i));
      const yearsStart = offset + 400 + PACKETS * 700 + 600;
      at(yearsStart, () => setPhase("years"));
      for (let y = 1; y <= 9; y++) at(yearsStart + y * 160, () => setYear(2026 + y));
      at(yearsStart + 1900, () => setPhase("decrypt"));
      at(yearsStart + 5200, () => cycle(0));
    }
    cycle(0);
    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [inView, reduce]);

  const harvesting = phase === "harvest";
  const decrypted = phase === "decrypt";

  return (
    <div
      ref={ref}
      role="img"
      aria-label="Animation: encrypted messages between you and a website are copied by an eavesdropper and stored. Years later a quantum computer arrives and unlocks every stored message."
      className="sheet relative overflow-hidden rounded-[2rem] p-5 sm:p-8"
    >
      <div aria-hidden className="lattice-soft pointer-events-none absolute inset-0 opacity-50" />
      <div aria-hidden className="relative">
        {/* Top lane: you ↔ server */}
        <div className="flex items-center justify-between gap-3">
          <Node label="You" color="pearl" />
          <div className="relative h-10 flex-1">
            <div className="absolute inset-x-0 top-1/2 h-px bg-ink/20" />
            {harvesting && !reduce && (
              <motion.div
                key={stored}
                className="absolute top-1/2 -mt-3.5 grid size-7 place-items-center rounded-lg bg-ink-2 text-paper shadow-md"
                initial={{ left: "0%", opacity: 0 }}
                animate={{ left: "calc(100% - 1.75rem)", opacity: [0, 1, 1, 0] }}
                transition={{ duration: 0.68, ease: "easeInOut" }}
              >
                <Lock className="size-3.5" />
              </motion.div>
            )}
            {/* The tap */}
            <div className="absolute top-1/2 left-1/2 h-[4.5rem] w-px -translate-x-1/2 border-l border-dashed border-risk-broken/60" />
          </div>
          <Node label="Bank" color="sage" />
        </div>

        {/* Eavesdropper storage */}
        <div className="mt-10 flex flex-col items-center">
          <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.12em] text-ink/55 uppercase">
            <span className={cn("size-1.5 rounded-full bg-risk-broken", harvesting && "animate-pulse")} />
            Recorded by an eavesdropper
          </div>
          <div className="mt-3 flex min-h-[3.25rem] flex-wrap justify-center gap-2 rounded-2xl border border-ink/10 bg-paper-2/80 p-2.5 sm:min-w-[22rem]">
            <AnimatePresence>
              {Array.from({ length: stored }).map((_, i) => (
                <motion.div
                  key={i}
                  initial={{ y: -24, opacity: 0, scale: 0.6 }}
                  animate={{ y: 0, opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.6 }}
                  transition={{ type: "spring", stiffness: 260, damping: 18 }}
                  className={cn(
                    "grid size-8 place-items-center rounded-lg transition-colors duration-500",
                    decrypted ? "bg-risk-broken-bg text-risk-broken" : "bg-ink-2 text-paper",
                  )}
                  style={{ transitionDelay: decrypted ? `${i * 120}ms` : "0ms" }}
                >
                  {decrypted ? <LockOpen className="size-4" /> : <Lock className="size-4" />}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </div>

        {/* Timeline */}
        <div className="mt-7 flex items-center gap-3">
          <span className="font-mono text-[12px] text-ink/60">Today</span>
          <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-paper-3">
            <motion.div
              className="absolute inset-y-0 left-0 rounded-full bg-qubit"
              animate={{ width: `${((year - 2026) / 9) * 100}%` }}
              transition={{ duration: 0.3 }}
            />
          </div>
          <span className="w-12 text-right font-mono text-[12px] text-ink tabular-nums">{year}</span>
        </div>

        <div className="mt-5 flex min-h-[3rem] items-center justify-center">
          <AnimatePresence mode="wait">
            {decrypted ? (
              <motion.div
                key="q"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="flex items-center gap-3"
              >
                <motion.span
                  className="size-9 rounded-full bg-[radial-gradient(circle_at_32%_28%,#e3e5fb_0%,#8e96de_46%,#3b45a8_100%)] shadow-[0_0_0_6px_var(--qubit-soft)]"
                  animate={reduce ? undefined : { scale: [1, 1.08, 1] }}
                  transition={{ duration: 1.4, repeat: Infinity }}
                />
                <span className="text-[15px] text-ink">
                  A quantum computer arrives. <span className="text-risk-broken">Every stored message opens.</span>
                </span>
              </motion.div>
            ) : (
              <motion.p key="h" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-[15px] text-ink/70">
                {phase === "years" ? "Years pass. The recordings wait." : "Encrypted today. Copied quietly."}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

function Node({ label, color }: { label: string; color: "pearl" | "sage" }) {
  return (
    <div className="flex w-14 flex-col items-center gap-1.5">
      <div
        className="size-11 rounded-full shadow-[0_14px_24px_-10px_rgb(40_30_20/0.4),inset_3px_4px_8px_rgb(255_255_255/0.5)]"
        style={{
          background:
            color === "pearl"
              ? "linear-gradient(160deg, #ffffff 0%, #f1efe8 45%, #cfccc2 100%)"
              : "radial-gradient(circle at 34% 30%, #c4ddd3 0%, #7fa597 45%, #557a6d 100%)",
        }}
      />
      <span className="font-mono text-[11px] text-ink/65">{label}</span>
    </div>
  );
}
