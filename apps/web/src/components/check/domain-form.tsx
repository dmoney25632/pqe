"use client";

import { ArrowRight, Globe, Loader2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { hostToPath, parseHostInput } from "@/lib/host";
import { cn } from "@/lib/utils";

const EXAMPLES = ["cloudflare.com", "google.com", "github.com", "wikipedia.org"];

/** The big "check a website" input. Validates locally, then routes to /check/<host>. */
export function DomainForm({
  size = "lg",
  initial = "",
  autoFocus = false,
  examples = true,
  className,
}: {
  size?: "lg" | "md";
  initial?: string;
  autoFocus?: boolean;
  examples?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const id = useId();

  function go(raw: string) {
    const parsed = parseHostInput(raw);
    if ("error" in parsed) {
      setError(parsed.error);
      return;
    }
    setError(null);
    start(() => router.push(hostToPath(parsed.host, parsed.port)));
  }

  const lg = size === "lg";
  return (
    <div className={cn("w-full", className)}>
      <form
        role="search"
        aria-label="Check a website"
        onSubmit={(e) => {
          e.preventDefault();
          go(value);
        }}
        className={cn(
          "sheet group/form relative flex items-center gap-2 rounded-2xl p-1.5 transition-shadow focus-within:shadow-[0_0_0_3px_var(--ring)]",
          error && "shadow-[0_0_0_2px_var(--risk-broken)]",
        )}
      >
        <label htmlFor={id} className="sr-only">
          Website address
        </label>
        <span aria-hidden className={cn("flex items-center gap-1.5 pl-3 text-ink/45", lg ? "sm:pl-4" : "")}>
          <Globe className={cn(lg ? "size-5" : "size-4")} />
          <span className="hidden font-mono text-[14px] sm:inline">https://</span>
        </span>
        <input
          id={id}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (error) setError(null);
          }}
          autoFocus={autoFocus}
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="url"
          placeholder="yourbank.com"
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-err` : undefined}
          className={cn(
            "min-w-0 flex-1 bg-transparent font-mono text-ink outline-none placeholder:text-ink/35",
            lg ? "h-14 text-[17px] sm:text-[19px]" : "h-12 text-[16px]",
          )}
        />
        <button
          type="submit"
          disabled={pending}
          className={cn(
            "flex shrink-0 items-center justify-center gap-2 rounded-xl bg-ink-2 font-medium text-paper shadow-[inset_0_1px_0_rgb(255_255_255/0.08)] transition-transform active:scale-95 disabled:opacity-70",
            lg ? "h-14 px-5 text-[15px] sm:px-6" : "h-12 px-4 text-[14px]",
          )}
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : null}
          <span className="hidden sm:inline">Check</span>
          {!pending && <ArrowRight className="size-4" />}
          <span className="sr-only sm:hidden">Check</span>
        </button>
      </form>
      <AnimatePresence>
        {error && (
          <motion.p
            id={`${id}-err`}
            role="alert"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mt-2.5 px-2 text-left text-[14px] text-risk-broken"
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>
      {examples && (
        <div className="mt-3.5 flex flex-wrap items-center gap-1.5 px-1 text-[13px]">
          <span className="mr-1 text-ink/55">Try</span>
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => {
                setValue(ex);
                go(ex);
              }}
              className="rounded-full border border-ink/12 bg-paper-2/70 px-3 py-1 font-mono text-[12.5px] text-ink/75 transition-colors hover:bg-mint hover:text-mint-ink"
            >
              {ex}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
