"use client";

import { ArrowUpRight, Check, Info, MessageSquareShare, Wrench } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Tabs } from "radix-ui";
import { useState } from "react";
import { CommandLine, CopyButton } from "@/components/copy-button";
import { EASE_OUT } from "@/components/motion/primitives";
import type { PqStatus } from "@/lib/pq-status";
import { LEGACY_TLS_FIXES, opensslVerify, PQ_GROUP, SERVER_FIXES, type ServerFix } from "@/lib/server-fixes";
import { cn } from "@/lib/utils";

/** "How to fix it" for site owners: copy-paste config per server or platform. */
export function ServerFixes({
  host,
  port,
  pq,
  legacyTls,
  highlighted = {},
}: {
  host: string;
  port: number;
  pq: PqStatus;
  legacyTls: boolean;
  highlighted?: Record<string, string>;
}) {
  const needsPq = pq !== "yes";
  if (!needsPq && !legacyTls) return null;

  return (
    <section aria-labelledby="fix-h" className="sheet rounded-3xl p-6 sm:p-8">
      <div className="flex items-start gap-3">
        <Wrench aria-hidden className="mt-2 size-5 shrink-0 text-qubit" />
        <div className="min-w-0">
          <h3 id="fix-h" className="display text-[2rem] text-ink">
            How to <span className="italic">fix it</span>
          </h3>
          <p className="mt-1.5 max-w-2xl text-[15px] leading-relaxed text-ink/75">
            {pq === "no" ? (
              <>
                For site owners. Turn on the hybrid key exchange <Mono>{PQ_GROUP}</Mono> wherever TLS ends for this site: your web server,
                load balancer or CDN. Pick yours below.
              </>
            ) : pq === "partial" ? (
              <>
                For site owners. Your server already supports <Mono>{PQ_GROUP}</Mono>, but when a browser offers both, it picks a classical
                group. The fix is to put <Mono>{PQ_GROUP}</Mono> <b className="font-medium text-ink">first</b> in the server&apos;s group
                order.
              </>
            ) : (
              <>Post-quantum key exchange is already on. One thing left: switch off TLS 1.0 and 1.1.</>
            )}
          </p>
        </div>
      </div>

      {needsPq && <FixTabs host={host} port={port} partly={pq === "partial"} highlighted={highlighted} />}

      {legacyTls && <LegacyTls compact={needsPq} />}
    </section>
  );
}

function FixTabs({ host, port, partly, highlighted }: { host: string; port: number; partly: boolean; highlighted: Record<string, string> }) {
  const [value, setValue] = useState(SERVER_FIXES[0]!.id);
  return (
    <Tabs.Root value={value} onValueChange={setValue} className="mt-6">
      <Tabs.List aria-label="Choose your server or platform" className="-mx-6 flex gap-1.5 overflow-x-auto px-6 pb-1 no-scrollbar sm:-mx-8 sm:flex-wrap sm:px-8">
        {SERVER_FIXES.map((f) => (
          <Tabs.Trigger
            key={f.id}
            value={f.id}
            className={cn(
              "shrink-0 rounded-full border border-ink/12 bg-paper-2/60 px-3.5 py-1.5 text-[13.5px] whitespace-nowrap text-ink/75 transition-colors outline-none hover:text-ink focus-visible:ring-2 focus-visible:ring-ring",
              "data-[state=active]:border-transparent data-[state=active]:bg-ink-2 data-[state=active]:text-paper",
            )}
          >
            {f.name}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {SERVER_FIXES.map((f) => (
        <Tabs.Content key={f.id} value={f.id} className="mt-4 min-w-0 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <AnimatePresence mode="wait">
            <motion.div key={f.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE_OUT }}>
              <FixPanel f={f} host={host} port={port} partly={partly} html={highlighted[f.id]} />
            </motion.div>
          </AnimatePresence>
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}

function FixPanel({ f, host, port, partly, html }: { f: ServerFix; host: string; port: number; partly: boolean; html?: string }) {
  return (
    <div className="space-y-4">
      <p className="inline-flex max-w-full items-start gap-2 rounded-xl bg-mint/60 px-3 py-2 text-[13.5px] leading-snug text-mint-ink">
        <Check aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span className="min-w-0 break-words">
          <span className="font-medium">Requires: </span>
          {f.requires}
        </span>
      </p>

      {partly && (
        <p className="flex items-start gap-2 rounded-xl bg-risk-weak-bg/70 px-3 py-2 text-[13.5px] leading-snug text-risk-weak">
          <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            <span className="font-medium">Supported, but not preferred: </span>
            {f.partly}
          </span>
        </p>
      )}

      <p className="max-w-2xl text-[15px] leading-relaxed text-ink/80">{f.intro}</p>

      <CodeBlock code={f.code} html={html} label={f.where} />

      {f.notes && f.notes.length > 0 && (
        <ul className="space-y-1.5 text-[14px] leading-relaxed text-ink/70">
          {f.notes.map((n) => (
            <li key={n} className="flex gap-2">
              <span aria-hidden className="mt-[0.6em] size-1 shrink-0 rounded-full bg-ink/40" />
              <span>{n}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="rounded-2xl border border-ink/10 bg-paper-2/50 p-4">
        <p className="text-[14px] text-ink">
          <span className="font-medium">Verify: </span>
          <span className="text-ink/75">{f.verify}</span>
        </p>
        <CommandLine className="mt-3" command={opensslVerify(host, port)} />
        <p className="mt-2 text-[12.5px] text-ink/55">
          Success prints <span className="font-mono">Negotiated TLS1.3 group: {PQ_GROUP}</span>. Needs OpenSSL 3.5+ on your machine.
        </p>
      </div>

      <p className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-ink/55">
        <span>Sources:</span>
        {f.sources.map((s) => (
          <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 underline-offset-4 hover:text-ink hover:underline">
            {s.label}
            <ArrowUpRight aria-hidden className="size-3" />
          </a>
        ))}
      </p>
    </div>
  );
}

function CodeBlock({ code, html, label }: { code: string; html?: string; label?: string }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-ink/10 bg-card">
      <div className="flex items-center gap-2 border-b border-ink/10 bg-paper-2/60 py-0.5 pr-1 pl-4">
        <p className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-ink/55">{label ?? "Config"}</p>
        <CopyButton text={code} label="Copy config" showLabel className="h-8 text-ink/60 hover:bg-paper-3/60 hover:text-ink" />
      </div>
      <div className="codeframe">
        {html ? (
          // Server-rendered by Shiki from our own static snippets.
          <div dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <pre>
            <code>
              {code.split("\n").map((l, i) => (
                <span key={i} className="line">
                  {l || " "}
                </span>
              ))}
            </code>
          </pre>
        )}
      </div>
    </div>
  );
}

function LegacyTls({ compact }: { compact: boolean }) {
  return (
    <div className={cn(compact ? "mt-6 border-t border-ink/10 pt-6" : "mt-5")}>
      <p className="text-[15px] font-medium text-ink">Also: switch off TLS 1.0 and 1.1</p>
      <p className="mt-1 max-w-2xl text-[14px] leading-relaxed text-ink/70">
        Every current browser supports TLS 1.2 or later, so the old versions only help attackers. One line, depending on your server:
      </p>
      <dl className="mt-3 grid gap-2 sm:grid-cols-2">
        {LEGACY_TLS_FIXES.map((l) => (
          <div key={l.name} className="flex min-w-0 items-center gap-2 rounded-xl border border-ink/10 bg-card py-1 pr-1 pl-3">
            <dt className="w-16 shrink-0 text-[12.5px] text-ink/55">{l.name}</dt>
            <dd className="min-w-0 flex-1 overflow-x-auto font-mono text-[12.5px] whitespace-nowrap text-ink no-scrollbar">{l.code}</dd>
            <CopyButton text={l.code} label={`Copy ${l.name} setting`} className="h-8 text-ink/55 hover:bg-paper-2 hover:text-ink" />
          </div>
        ))}
      </dl>
    </div>
  );
}

/** "Not your site?" box: what the result means for a visitor, and a polite message to send the owner. */
export function VisitorBox({ host, path, pq }: { host: string; path: string; pq: PqStatus }) {
  const [copied, setCopied] = useState(false);
  if (pq === "yes") return null;

  function message() {
    const url = new URL(path, window.location.origin).toString();
    const what =
      pq === "partial"
        ? `supports post-quantum key exchange (${PQ_GROUP}) but doesn't use it by default`
        : `doesn't use post-quantum key exchange (${PQ_GROUP}) yet`;
    return `Hi! I noticed ${host} ${what}. Chrome, Firefox and Safari already support it, and it protects today's traffic from being decrypted later by a quantum computer. It's usually a small config change or upgrade. Details and copy-paste fixes: ${url}\n\nThanks!`;
  }

  async function copy() {
    const text = message();
    if (await copyText(text)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else {
      try {
        window.prompt("Copy this message", text);
      } catch {
        // No clipboard and no prompt (some embedded browsers): nothing more we can do.
      }
    }
  }

  return (
    <section aria-labelledby="visitor-h" className="flex flex-col gap-4 rounded-3xl border border-ink/10 bg-paper-2/60 p-6 sm:flex-row sm:items-center sm:p-7">
      <div className="min-w-0 flex-1">
        <h3 id="visitor-h" className="display text-[1.6rem] leading-tight text-ink">
          Not <span className="italic">your</span> site?
        </h3>
        <p className="mt-1.5 max-w-xl text-[14.5px] leading-relaxed text-ink/75">
          Your connection to {host} is still encrypted and safe today. But someone recording it now could decrypt it once large quantum
          computers exist. There&apos;s nothing to change on your side; only the site owner can turn it on.
        </p>
      </div>
      <button
        type="button"
        onClick={copy}
        className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-ink-2 px-5 text-[15px] font-medium text-paper transition-transform active:scale-95"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={copied ? "ok" : "ask"}
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.5, opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="inline-flex"
          >
            {copied ? <Check className="size-4 text-[#9be7ad]" /> : <MessageSquareShare className="size-4" />}
          </motion.span>
        </AnimatePresence>
        {copied ? "Message copied" : "Ask them to upgrade"}
        <span role="status" className="sr-only">
          {copied ? "A message for the site owner was copied to your clipboard" : ""}
        </span>
      </button>
    </section>
  );
}

/** Clipboard API first, then the old textarea + execCommand route for browsers that block it. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

function Mono({ children }: { children: React.ReactNode }) {
  return <span className="font-mono text-[13.5px] text-ink">{children}</span>;
}
