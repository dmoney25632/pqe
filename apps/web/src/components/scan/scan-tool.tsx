"use client";

import type { Finding } from "@pqe/core";
import { FeedbackPrompt } from "@/components/feedback-prompt";
import { ArrowRight, ChevronDown, FileCode2, Loader2, ScanSearch, ShieldCheck, Trash2, Wrench } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import type { ScanApiResponse } from "@/app/api/scan/route";
import { EASE_OUT } from "@/components/motion/primitives";
import { CopyButton } from "@/components/copy-button";
import { RiskBadge, SeverityBadge } from "@/components/risk-badge";
import { GRADE, PRIMITIVE_LABEL, SEVERITY } from "@/lib/risk";
import { filenameFor, LANGUAGE_OPTIONS, MAX_SCAN_BYTES } from "@/lib/scan-options";
import { cn } from "@/lib/utils";
import { type GuideFix, type GuidePart, matchGuide } from "./guide-match";
import { SAMPLES } from "./samples";

type State =
  | { phase: "idle" }
  | { phase: "scanning" }
  | { phase: "error"; message: string }
  | { phase: "done"; data: Extract<ScanApiResponse, { ok: true }> };

export function ScanTool({ knownAlgorithms, guides = [] }: { knownAlgorithms: Record<string, string>; guides?: GuideFix[] }) {
  const [langId, setLangId] = useState<string>("typescript");
  const [code, setCode] = useState("");
  const [state, setState] = useState<State>({ phase: "idle" });
  const [active, setActive] = useState<number | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const codeRef = useRef<HTMLDivElement>(null);

  const lang = LANGUAGE_OPTIONS.find((l) => l.id === langId) ?? LANGUAGE_OPTIONS[0];
  const bytes = useMemo(() => new TextEncoder().encode(code).length, [code]);
  const tooBig = bytes > MAX_SCAN_BYTES;

  async function scan() {
    if (!code.trim() || tooBig) return;
    setState({ phase: "scanning" });
    setActive(null);
    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, filename: filenameFor(lang) }),
      });
      const data = (await res.json()) as ScanApiResponse;
      if (!data.ok) setState({ phase: "error", message: data.error });
      else {
        setState({ phase: "done", data });
        requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
      }
    } catch {
      setState({ phase: "error", message: "We couldn't reach the scanner. Check your connection and try again." });
    }
  }

  function loadSample() {
    const sample = SAMPLES[langId] ?? SAMPLES.typescript!;
    if (!SAMPLES[langId]) setLangId("typescript");
    setCode(sample);
    setState({ phase: "idle" });
  }

  function jumpTo(line: number) {
    setActive(line);
    const el = codeRef.current?.querySelector<HTMLElement>(`[data-line="${line}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  const findings = state.phase === "done" ? [...state.data.result.findings].sort((a, b) => SEVERITY[a.severity].rank - SEVERITY[b.severity].rank || a.line - b.line) : [];

  return (
    <div>
      <div className="sheet overflow-hidden rounded-3xl">
        <div className="flex flex-wrap items-center gap-2 border-b border-ink/10 bg-paper-2/60 px-3 py-2.5 sm:px-4">
          <FileCode2 aria-hidden className="size-4 text-ink/50" />
          <label htmlFor="scan-lang" className="sr-only">
            Language
          </label>
          <div className="relative">
            <select
              id="scan-lang"
              value={langId}
              onChange={(e) => setLangId(e.target.value)}
              className="h-9 appearance-none rounded-lg border border-ink/15 bg-card pr-8 pl-3 text-[14px] text-ink outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {LANGUAGE_OPTIONS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
            <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-ink/50" />
          </div>
          <span className="hidden font-mono text-[12px] text-ink/45 sm:inline">{filenameFor(lang)}</span>
          <div className="ml-auto flex items-center gap-1">
            <button type="button" onClick={loadSample} className="h-9 rounded-lg px-3 text-[13.5px] text-ink/75 hover:bg-paper-3/60 hover:text-ink">
              Try a sample
            </button>
            {code && (
              <button
                type="button"
                onClick={() => {
                  setCode("");
                  setState({ phase: "idle" });
                }}
                aria-label="Clear code"
                className="grid size-9 place-items-center rounded-lg text-ink/60 hover:bg-paper-3/60 hover:text-ink"
              >
                <Trash2 className="size-4" />
              </button>
            )}
          </div>
        </div>
        <label htmlFor="scan-code" className="sr-only">
          Code to scan
        </label>
        <textarea
          id="scan-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") void scan();
          }}
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          placeholder={"Paste code, a config file or a package.json here…\n\nTip: press “Try a sample” to see an example."}
          className="block min-h-[18rem] w-full resize-y bg-transparent px-4 py-4 font-mono text-[13.5px] leading-relaxed text-ink outline-none placeholder:text-ink/35 sm:min-h-[22rem] sm:px-5"
        />
        <div className="flex flex-col gap-3 border-t border-ink/10 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
          <p className="flex items-center gap-2 text-[12.5px] text-ink/60">
            <ShieldCheck className="size-4 shrink-0 text-risk-pq" />
            Scanned in memory and never stored. Don&apos;t paste private keys or secrets.
          </p>
          <div className="flex items-center gap-3 sm:ml-auto">
            <span className={cn("font-mono text-[12px] tabular-nums", tooBig ? "text-risk-broken" : "text-ink/45")}>
              {(bytes / 1024).toFixed(1)} / 200 KB
            </span>
            <button
              type="button"
              onClick={scan}
              disabled={!code.trim() || tooBig || state.phase === "scanning"}
              className="ml-auto flex h-12 items-center gap-2 rounded-xl bg-ink-2 px-5 text-[15px] font-medium text-paper transition-transform active:scale-95 disabled:opacity-50 sm:ml-0"
            >
              {state.phase === "scanning" ? <Loader2 className="size-4 animate-spin" /> : <ScanSearch className="size-4" />}
              Scan code
            </button>
          </div>
        </div>
      </div>

      <div ref={resultsRef} className="scroll-mt-24" aria-live="polite">
        <AnimatePresence mode="wait">
          {state.phase === "error" && (
            <motion.p
              key="err"
              role="alert"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mt-4 rounded-2xl bg-risk-broken-bg px-5 py-4 text-[15px] text-risk-broken"
            >
              {state.message}
            </motion.p>
          )}
          {state.phase === "done" && (
            <motion.div
              key={state.data.result.startedAt}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease: EASE_OUT }}
              className="mt-8 space-y-4"
            >
              <Summary data={state.data} />
              {findings.length > 0 && (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
                  <div ref={codeRef} className="sheet codeframe numbered max-h-[38rem] overflow-auto rounded-3xl lg:sticky lg:top-24 lg:self-start">
                    <div
                      className="[&_.line]:cursor-default"
                      // Server-rendered by Shiki from the user's own code.
                      dangerouslySetInnerHTML={{
                        __html: active ? state.data.html.replace(`id="L${active}"`, `id="L${active}" data-active`) : state.data.html,
                      }}
                    />
                  </div>
                  <ol className="space-y-3">
                    {findings.map((f) => (
                      <FindingCard
                        key={f.id}
                        f={f}
                        names={knownAlgorithms}
                        guide={matchGuide(f, guides)}
                        active={active === f.line}
                        onJump={() => jumpTo(f.line)}
                      />
                    ))}
                  </ol>
                </div>
              )}
              <FeedbackPrompt key={state.data.result.startedAt} page="scan" grade={state.data.result.summary.grade} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function Summary({ data }: { data: Extract<ScanApiResponse, { ok: true }> }) {
  const s = data.result.summary;
  const g = GRADE[s.grade];
  return (
    <div className="sheet flex flex-col gap-5 rounded-3xl p-6 sm:flex-row sm:items-center sm:p-7">
      <div className={cn("display grid size-20 shrink-0 place-items-center rounded-[1.4rem] text-[3.6rem]", g.className)} aria-label={`Grade ${s.grade}`}>
        <span className="-mt-1">{s.grade}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="display text-[1.45rem] leading-snug text-ink text-pretty sm:text-[1.7rem]">{s.headline}</p>
        <p className="mt-1.5 font-mono text-[12px] text-ink/55">
          {s.findings} finding{s.findings === 1 ? "" : "s"} · score {s.score}/100 · {data.result.durationMs} ms
        </p>
      </div>
      {s.findings === 0 && (
        <p className="max-w-xs text-[14px] text-ink/70">
          Nothing quantum-vulnerable spotted. Pattern scanners can miss things, so for a whole project use the CLI.
        </p>
      )}
    </div>
  );
}

function FindingCard({
  f,
  names,
  guide,
  active,
  onJump,
}: {
  f: Finding;
  names: Record<string, string>;
  guide?: GuideFix;
  active: boolean;
  onJump: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [fixOpen, setFixOpen] = useState(false);
  const fixId = `fix-${f.id}`;
  return (
    <li className={cn("sheet rounded-2xl transition-shadow", active && "shadow-[0_0_0_2px_var(--ring)]")}>
      <button type="button" onClick={onJump} className="w-full p-5 text-left">
        <div className="flex flex-wrap items-center gap-2">
          <SeverityBadge severity={f.severity} />
          <RiskBadge risk={f.quantumRisk} />
          <span className="ml-auto font-mono text-[12px] text-ink/55">line {f.line}</span>
        </div>
        <h3 className="mt-3 text-[16px] font-medium text-ink">{f.title}</h3>
        <p className="mt-1 text-[14.5px] leading-relaxed text-ink/75">{f.message}</p>
        <code className="mt-3 block overflow-x-auto rounded-lg bg-paper-2 px-3 py-2 font-mono text-[12.5px] whitespace-pre text-ink/85 no-scrollbar">
          {f.snippet}
        </code>
      </button>
      <div className="border-t border-ink/10 px-5 py-4">
        <p className="text-[14px] leading-relaxed text-ink">
          <span className="font-medium">Fix: </span>
          <span className="text-ink/80">{f.remediation.summary}</span>
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          {guide ? (
            <button
              type="button"
              onClick={() => setFixOpen((o) => !o)}
              aria-expanded={fixOpen}
              aria-controls={fixId}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-qubit hover:text-ink"
            >
              <Wrench className="size-3.5" /> {fixOpen ? "Hide fix" : "Show fix"}
              <ChevronDown className={cn("size-3.5 transition-transform", fixOpen && "rotate-180")} />
            </button>
          ) : names[f.algorithmId] ? (
            <Link
              href={`/learn/algorithms/${f.algorithmId}`}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-qubit hover:text-ink"
            >
              <Wrench className="size-3.5" /> How to fix {names[f.algorithmId]}
              <ArrowRight className="size-3.5" />
            </Link>
          ) : null}
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="inline-flex items-center gap-1 text-[13px] text-ink/60 hover:text-ink"
          >
            Details <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
          </button>
        </div>
        <AnimatePresence initial={false}>
          {guide && fixOpen && (
            <motion.div
              id={fixId}
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <GuideFixView guide={guide} algorithmId={f.algorithmId} />
            </motion.div>
          )}
        </AnimatePresence>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
                <dt className="text-ink/55">Used for</dt>
                <dd className="text-ink">{PRIMITIVE_LABEL[f.primitive]}</dd>
                <dt className="text-ink/55">Confidence</dt>
                <dd className="text-ink capitalize">{f.confidence}</dd>
                <dt className="text-ink/55">Rule</dt>
                <dd className="font-mono text-[12px] break-all text-ink">{f.ruleId}</dd>
              </dl>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="mt-3 flex flex-wrap gap-2">
          {names[f.algorithmId] && (
            <Link
              href={`/learn/algorithms/${f.algorithmId}`}
              className="inline-flex items-center gap-1 rounded-full bg-paper-2 px-3 py-1.5 text-[13px] text-ink hover:bg-mint hover:text-mint-ink"
            >
              About {names[f.algorithmId]} <ArrowRight className="size-3.5" />
            </Link>
          )}
          {f.remediation.replaceWith.filter((id) => names[id]).slice(0, 2).map((id) => (
            <Link
              key={id}
              href={`/learn/algorithms/${id}`}
              className="inline-flex items-center gap-1 rounded-full border border-ink/12 px-3 py-1.5 text-[13px] text-ink/80 hover:bg-paper-2"
            >
              Use {names[id]}
            </Link>
          ))}
        </div>
      </div>
    </li>
  );
}

function GuideFixView({ guide, algorithmId }: { guide: GuideFix; algorithmId: string }) {
  return (
    <div className="mt-3 space-y-3">
      <p className="text-[13px] leading-snug text-ink/65">
        From the guide <span className="text-ink">{guide.title}</span>
        <span className="font-mono text-[11.5px] text-ink/50"> · {guide.library}</span>
      </p>
      {guide.before && <GuideCode part={guide.before} tone="before" />}
      {guide.after.map((p, i) => (
        <GuideCode key={i} part={p} tone="after" />
      ))}
      <Link
        href={`/learn/algorithms/${algorithmId}#${guide.id}`}
        className="inline-flex items-center gap-1 text-[13px] text-ink/70 underline-offset-4 hover:text-ink hover:underline"
      >
        Full guide: steps, gotchas and how to verify <ArrowRight className="size-3.5" />
      </Link>
    </div>
  );
}

function GuideCode({ part, tone }: { part: GuidePart; tone: "before" | "after" }) {
  const label = (
    <p className={cn("min-w-0 flex-1 truncate font-mono text-[11px] tracking-[0.1em] uppercase", tone === "before" ? "text-risk-broken" : "text-risk-pq")}>
      {part.heading}
    </p>
  );
  if (!part.code) {
    return (
      <div>
        <div className="mb-1">{label}</div>
        <p className="rounded-xl bg-paper-2/60 px-3 py-2 text-[13.5px] leading-relaxed text-ink/80">{part.text}</p>
      </div>
    );
  }
  return (
    <div className={cn("overflow-hidden rounded-xl border", tone === "before" ? "border-risk-broken/25" : "border-risk-pq/30")}>
      <div className={cn("flex items-center gap-2 py-0.5 pr-1 pl-3", tone === "before" ? "bg-risk-broken-bg/50" : "bg-risk-pq-bg/50")}>
        {label}
        <CopyButton text={part.code} label={`Copy ${tone} code`} className="h-8 text-ink/55 hover:text-ink" />
      </div>
      <div className="codeframe bg-paper-2/40">
        <pre className="max-h-80 text-[12px]!">
          <code>
            {part.code.split("\n").map((l, i) => (
              <span key={i} className="line">
                {l || " "}
              </span>
            ))}
          </code>
        </pre>
      </div>
    </div>
  );
}
