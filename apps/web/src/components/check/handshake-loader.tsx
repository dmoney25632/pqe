"use client";

import { Check } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const STEPS = (host: string) => [
  { title: `Looking up ${host}`, detail: "Resolving its public address" },
  { title: "Saying hello over TLS", detail: "Opening a connection like a browser would" },
  { title: "Offering post-quantum keys", detail: "X25519MLKEM768, the hybrid browsers use" },
  { title: "Reading the certificate", detail: "Who signed it, and with which algorithm" },
  { title: "Grading", detail: "Turning the handshake into plain English" },
];

/** A living handshake: two endpoints exchanging packets while the steps tick by. */
export function HandshakeLoader({ host }: { host: string }) {
  const steps = STEPS(host);
  const [step, setStep] = useState(0);
  const reduce = useReducedMotion();

  useEffect(() => {
    const t = setInterval(() => setStep((s) => Math.min(s + 1, steps.length - 1)), 1500);
    return () => clearInterval(t);
  }, [steps.length]);

  return (
    <div role="status" aria-live="polite" className="sheet relative overflow-hidden rounded-3xl p-6 sm:p-9">
      <div aria-hidden className="lattice-soft pointer-events-none absolute inset-0 opacity-60" />
      <div className="relative">
        {/* The wire */}
        <div aria-hidden className="relative mx-auto flex h-20 max-w-md items-center justify-between">
          <Endpoint label="pqe" />
          <div className="relative mx-3 h-px flex-1 bg-ink/20">
            {!reduce &&
              [0, 1, 2].map((i) => (
                <motion.span
                  key={i}
                  className={cn("absolute -top-[5px] size-[11px] rounded-[3px] rotate-45", i === 1 ? "bg-qubit" : "bg-ink/70")}
                  initial={{ left: i % 2 ? "100%" : "0%", opacity: 0 }}
                  animate={{ left: i % 2 ? ["100%", "0%"] : ["0%", "100%"], opacity: [0, 1, 1, 0] }}
                  transition={{ duration: 1.6, repeat: Infinity, delay: i * 0.55, ease: "easeInOut" }}
                />
              ))}
          </div>
          <Endpoint label={host} wide />
        </div>

        <ol className="mx-auto mt-6 max-w-md space-y-1">
          {steps.map((s, i) => {
            const state = i < step ? "done" : i === step ? "active" : "todo";
            return (
              <motion.li
                key={s.title}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: state === "todo" ? 0.4 : 1, y: 0 }}
                transition={{ delay: i * 0.06 }}
                className="flex items-start gap-3 rounded-xl px-3 py-2"
              >
                <span
                  className={cn(
                    "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border",
                    state === "done" && "border-transparent bg-mint text-mint-ink",
                    state === "active" && "border-qubit",
                    state === "todo" && "border-ink/25",
                  )}
                >
                  {state === "done" ? (
                    <Check className="size-3" />
                  ) : state === "active" ? (
                    <motion.span
                      className="size-2 rounded-full bg-qubit"
                      animate={reduce ? undefined : { scale: [1, 1.5, 1], opacity: [1, 0.6, 1] }}
                      transition={{ duration: 1, repeat: Infinity }}
                    />
                  ) : null}
                </span>
                <span>
                  <span className="block text-[15px] text-ink">{s.title}</span>
                  <span className="block text-[13px] text-ink/60">{s.detail}</span>
                </span>
              </motion.li>
            );
          })}
        </ol>
        <span className="sr-only">Checking {host}. This usually takes a few seconds.</span>
      </div>
    </div>
  );
}

function Endpoint({ label, wide }: { label: string; wide?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="size-11 rounded-full bg-[radial-gradient(circle_at_32%_28%,#e3e5fb_0%,#8e96de_46%,#3b45a8_100%)] shadow-[0_14px_24px_-10px_rgb(40_30_20/0.4),inset_3px_4px_8px_rgb(255_255_255/0.5)]" />
      <span className={cn("truncate font-mono text-[11px] text-ink/60", wide ? "max-w-[9rem]" : "")}>{label}</span>
    </div>
  );
}
