"use client";

import { motion } from "motion/react";
import { EASE_OUT } from "@/components/motion/primitives";
import { cn } from "@/lib/utils";

/** Floating dark action bar pinned to the bottom of the screen. */
export function Dock({
  children,
  className,
  delay = 0.5,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-safe z-40 px-3 sm:px-6">
      <motion.div
        initial={{ y: 90, opacity: 0, scale: 0.96 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        transition={{ duration: 0.9, ease: EASE_OUT, delay }}
        className={cn("dock pointer-events-auto mx-auto flex max-w-xl gap-1.5 rounded-[1.15rem] p-1.5", className)}
      >
        {children}
      </motion.div>
    </div>
  );
}
