"use client";

import { Check, ImageDown, Link2, RotateCcw, Share } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Dock } from "@/components/dock";
import { dockPrimary, dockSegment } from "@/components/dock-styles";
import { XLogo } from "@/components/icons";
import { EASE_OUT } from "@/components/motion/primitives";
import { CHECK_ERROR_COPY, type CheckResponse } from "@/lib/check-types";
import { cn } from "@/lib/utils";
import { DomainForm } from "./domain-form";
import { HandshakeLoader } from "./handshake-loader";
import { ResultCard, type NextStep } from "./result-card";

type State = { phase: "loading" } | { phase: "done"; res: CheckResponse };

export function CheckRunner({
  host,
  port,
  nextSteps,
  fixesHtml,
}: {
  host: string;
  port?: number;
  nextSteps: NextStep[];
  fixesHtml?: Record<string, string>;
}) {
  const [state, setState] = useState<State>({ phase: "loading" });
  const ran = useRef(false);

  const run = useCallback(async () => {
    setState({ phase: "loading" });
    const started = Date.now();
    let res: CheckResponse;
    try {
      const r = await fetch("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ host, port }),
      });
      res = (await r.json()) as CheckResponse;
      if (typeof res !== "object" || res === null || !("ok" in res)) throw new Error("bad response");
    } catch {
      res = { ok: false, kind: "unavailable", message: "We couldn't reach the checker." };
    }
    // Let the handshake animation breathe a little, even for cached results.
    const min = res.ok && res.cached ? 900 : 1800;
    const wait = min - (Date.now() - started);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    setState({ phase: "done", res });
  }, [host, port]);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    void run();
  }, [run]);

  return (
    <div className="pb-28">
      <AnimatePresence mode="wait">
        {state.phase === "loading" ? (
          <motion.div key="loading" exit={{ opacity: 0, y: -10, filter: "blur(6px)" }} transition={{ duration: 0.35 }}>
            <HandshakeLoader host={host} />
          </motion.div>
        ) : state.res.ok ? (
          <motion.div
            key="result"
            initial={{ opacity: 0, y: 18, filter: "blur(8px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)", transitionEnd: { filter: "none" } }}
            transition={{ duration: 0.7, ease: EASE_OUT }}
          >
            <ResultCard r={state.res.result} cached={state.res.cached} nextSteps={nextSteps} fixesHtml={fixesHtml} />
          </motion.div>
        ) : (
          <motion.div
            key="error"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: EASE_OUT }}
          >
            <CheckError res={state.res} host={host} onRetry={run} />
          </motion.div>
        )}
      </AnimatePresence>

      {state.phase === "done" && state.res.ok && (
        <ShareDock
          host={host}
          path={`/check/${encodeURIComponent(host)}`}
          text={`${host} got ${/^[AF]/.test(state.res.result.grade) ? "an" : "a"} ${state.res.result.grade} for post-quantum readiness. Check your site:`}
        />
      )}
    </div>
  );
}

function CheckError({ res, host, onRetry }: { res: Extract<CheckResponse, { ok: false }>; host: string; onRetry: () => void }) {
  const copy = CHECK_ERROR_COPY[res.kind];
  const canRetry = res.kind !== "invalid" && res.kind !== "blocked";
  return (
    <div role="alert" className="sheet rounded-3xl p-6 sm:p-9">
      <p className="font-mono text-[12px] tracking-[0.12em] text-ink/55 uppercase">{host}</p>
      <h2 className="display mt-2 text-[clamp(2rem,6vw,3rem)] text-ink">{copy.title}</h2>
      <p className="mt-3 max-w-xl text-[16px] leading-relaxed text-ink/75">{copy.hint}</p>
      {res.message && res.kind !== "unavailable" && (
        <p className="mt-3 inline-block rounded-lg bg-paper-2 px-3 py-1.5 font-mono text-[12.5px] text-ink/65">{res.message}</p>
      )}
      <div className="mt-6 flex flex-wrap gap-2">
        {canRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex h-12 items-center gap-2 rounded-xl bg-ink-2 px-5 text-[15px] text-paper transition-transform active:scale-95"
          >
            <RotateCcw className="size-4" /> Try again
          </button>
        )}
      </div>
      <div className="mt-8 border-t border-ink/10 pt-6">
        <p className="mb-3 text-[14px] text-ink/65">Or check another site</p>
        <DomainForm size="md" examples={false} />
      </div>
    </div>
  );
}

const iconKey = cn(dockSegment, "w-14 justify-center px-0");

function ShareDock({ host, path, text }: { host: string; path: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const url = () => new URL(path, window.location.origin).toString();

  async function copy() {
    try {
      await navigator.clipboard.writeText(url());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("Copy this link", url());
    }
  }
  async function nativeShare() {
    if (navigator.share) {
      try {
        await navigator.share({ title: `${host} · pqe`, text, url: url() });
        return;
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
      }
    }
    await copy();
  }
  function shareToX() {
    const intent = new URL("https://x.com/intent/post");
    intent.searchParams.set("text", text);
    intent.searchParams.set("url", url());
    window.open(intent.toString(), "_blank", "noopener,noreferrer");
  }

  return (
    <Dock delay={0.6}>
      <button type="button" className={cn(dockPrimary, "min-w-0 flex-1 px-4 whitespace-nowrap")} onClick={nativeShare}>
        <Share className="size-[18px]" /> Share result
      </button>
      <button type="button" className={iconKey} onClick={shareToX} aria-label="Post on X">
        <XLogo className="size-[18px]" />
      </button>
      <button type="button" className={iconKey} onClick={copy} aria-label={copied ? "Link copied" : "Copy link"}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={copied ? "ok" : "link"}
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.4, opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            {copied ? <Check className="size-[18px] text-[#9be7ad]" /> : <Link2 className="size-[18px]" />}
          </motion.span>
        </AnimatePresence>
      </button>
      <a href={`${path}/opengraph-image`} target="_blank" rel="noopener" className={iconKey} aria-label="Open share image">
        <ImageDown className="size-[18px]" />
      </a>
    </Dock>
  );
}
