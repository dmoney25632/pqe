"use client";

import { Check, Copy } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { cn } from "@/lib/utils";

export function CopyButton({
  text,
  label = "Copy",
  className,
  showLabel = false,
}: {
  text: string;
  label?: string;
  className?: string;
  showLabel?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      window.prompt("Copy this", text);
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? "Copied" : label}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 font-mono text-[12px] transition-all active:scale-90",
        className,
      )}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={copied ? "ok" : "copy"}
          initial={{ scale: 0.5, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.5, opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="inline-flex"
        >
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        </motion.span>
      </AnimatePresence>
      {showLabel && <span>{copied ? "Copied" : label}</span>}
      <span role="status" className="sr-only">{copied ? "Copied to clipboard" : ""}</span>
    </button>
  );
}

/** A dark, terminal-like one-liner with a copy key. */
export function CommandLine({ command, className, prompt = "$" }: { command: string; className?: string; prompt?: string }) {
  return (
    <div className={cn("flex items-center gap-2 rounded-xl bg-ink-2 py-1.5 pr-1.5 pl-4 text-paper dark:bg-[#0f0f0e] dark:text-ink", className)}>
      <code className="min-w-0 flex-1 overflow-x-auto py-1.5 font-mono text-[13.5px] whitespace-nowrap no-scrollbar">
        <span aria-hidden className="mr-2 select-none opacity-45">{prompt}</span>
        {command}
      </code>
      <CopyButton text={command} label="Copy command" className="text-paper/80 hover:bg-white/10 dark:text-ink/80" />
    </div>
  );
}
