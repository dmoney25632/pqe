"use client";

import { ArrowUpRight, Cloud, Download, Laptop } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Tabs } from "radix-ui";
import { useEffect, useState } from "react";
import { CommandLine, CopyButton } from "@/components/copy-button";
import { EASE_OUT } from "@/components/motion/primitives";
import type { Client } from "@/lib/install";
import { cn } from "@/lib/utils";

export function InstallTabs({ clients, highlighted }: { clients: Client[]; highlighted: Record<string, string> }) {
  const [value, setValue] = useState(clients[0]!.id);

  // Deep-link to a client with #cursor, #vscode, …
  useEffect(() => {
    const fromHash = () => {
      const id = window.location.hash.slice(1);
      if (clients.some((c) => c.id === id)) setValue(id);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, [clients]);

  function select(id: string) {
    setValue(id);
    history.replaceState(null, "", `#${id}`);
  }

  const groups = [...new Set(clients.map((c) => c.group))];

  return (
    <Tabs.Root value={value} onValueChange={select} orientation="vertical" className="grid gap-4 lg:grid-cols-[15rem_1fr] lg:gap-6">
      <Tabs.List
        aria-label="Choose your AI tool"
        className="-mx-5 flex gap-1.5 overflow-x-auto px-5 pb-1 no-scrollbar lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0"
      >
        {groups.map((group) => (
          <div key={group} className="contents lg:block lg:pb-3">
            <p className="hidden px-3 pb-1.5 font-mono text-[11px] tracking-[0.12em] text-ink/50 uppercase lg:block">{group}</p>
            {clients
              .filter((c) => c.group === group)
              .map((c) => (
                <Tabs.Trigger
                  key={c.id}
                  value={c.id}
                  className={cn(
                    "relative shrink-0 rounded-full border border-ink/12 bg-paper-2/60 px-4 py-2 text-left text-[14px] whitespace-nowrap text-ink/75 transition-colors outline-none hover:text-ink focus-visible:ring-2 focus-visible:ring-ring",
                    "data-[state=active]:border-transparent data-[state=active]:bg-ink-2 data-[state=active]:text-paper",
                    "lg:flex lg:w-full lg:items-center lg:justify-between lg:rounded-xl lg:border-transparent lg:bg-transparent lg:py-2.5",
                    "lg:data-[state=active]:bg-card lg:data-[state=active]:text-ink lg:data-[state=active]:shadow-[0_1px_2px_rgb(0_0_0/0.06),0_0_0_1px_var(--border)]",
                  )}
                >
                  {c.name}
                  {c.remote ? <Cloud aria-label="hosted" className="ml-2 hidden size-3.5 opacity-50 lg:block" /> : null}
                </Tabs.Trigger>
              ))}
          </div>
        ))}
      </Tabs.List>

      {clients.map((c) => (
        <Tabs.Content key={c.id} value={c.id} className="min-w-0 rounded-3xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <AnimatePresence mode="wait">
            <motion.div
              key={c.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: EASE_OUT }}
              className="sheet rounded-3xl p-5 sm:p-8"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="display text-[2.4rem] leading-none text-ink">{c.name}</h3>
                  <p className="mt-2 text-[15px] text-ink/65">{c.tagline}</p>
                </div>
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[11.5px]",
                    c.remote ? "bg-qubit-soft text-qubit" : "bg-mint text-mint-ink",
                  )}
                >
                  {c.remote ? <Cloud className="size-3.5" /> : <Laptop className="size-3.5" />}
                  {c.remote ? "No install needed" : c.group === "Other ways" ? "Runs locally" : "Local server"}
                </span>
              </div>
              <div className="mt-6 space-y-4">
                {c.blocks.map((b, i) => (
                  <BlockView key={i} b={b} html={highlighted[`${c.id}:${i}`]} />
                ))}
              </div>
            </motion.div>
          </AnimatePresence>
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}

function BlockView({ b, html }: { b: Client["blocks"][number]; html?: string }) {
  switch (b.kind) {
    case "heading":
      return (
        <p
          className={cn(
            "flex items-center gap-2 pt-2 font-mono text-[12px] tracking-[0.1em] uppercase first:pt-0",
            b.tone === "local" ? "text-mint-ink" : "text-qubit",
          )}
        >
          {b.tone === "local" ? <Laptop className="size-3.5" /> : <Cloud className="size-3.5" />}
          {b.text}
        </p>
      );
    case "text":
      return <p className="max-w-2xl text-[15px] leading-relaxed text-ink/80">{withCode(b.text)}</p>;
    case "command":
      return (
        <div>
          {b.label && <p className="mb-1.5 text-[13px] text-ink/60">{b.label}</p>}
          <CommandLine command={b.command} />
        </div>
      );
    case "button":
      return (
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={b.href}
            {...(b.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            {...(b.download ? { download: "" } : {})}
            className="inline-flex h-12 items-center gap-2 rounded-xl bg-ink-2 px-5 text-[15px] font-medium text-paper shadow-[inset_0_1px_0_rgb(255_255_255/0.08)] transition-transform active:scale-95"
          >
            {b.label} {b.download ? <Download className="size-4" /> : <ArrowUpRight className="size-4" />}
          </a>
          {b.secondary && (
            <a
              href={b.secondary.href}
              className="inline-flex h-12 items-center rounded-xl border border-ink/15 px-4 text-[14px] text-ink/80 transition-colors hover:bg-paper-2"
            >
              {b.secondary.label}
            </a>
          )}
          {!b.external && !b.download && (
            <span className="text-[12.5px] text-ink/55">Opens the app and asks you to confirm.</span>
          )}
        </div>
      );
    case "file":
      return (
        <figure className="overflow-hidden rounded-2xl border border-ink/12 bg-card">
          <figcaption className="flex items-center gap-2 border-b border-ink/10 bg-paper-2/60 py-1 pr-1.5 pl-4">
            <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-ink/70">{b.path}</span>
            <CopyButton text={b.code} label="Copy" showLabel className="text-ink/70 hover:bg-paper-3/70" />
          </figcaption>
          {html ? (
            <div className="codeframe" dangerouslySetInnerHTML={{ __html: html }} />
          ) : (
            <pre className="overflow-x-auto p-4 font-mono text-[13px]">{b.code}</pre>
          )}
          {b.note && <p className="border-t border-ink/10 px-4 py-2.5 text-[12.5px] leading-relaxed text-ink/60">{b.note}</p>}
        </figure>
      );
  }
}

/** Renders `backtick` spans as inline code. */
function withCode(text: string) {
  return text.split(/(`[^`]+`)/g).map((part, i) =>
    part.startsWith("`") && part.endsWith("`") ? (
      <code key={i} className="rounded-md border border-ink/10 bg-paper-2 px-1.5 py-0.5 font-mono text-[0.86em] break-words text-ink">
        {part.slice(1, -1)}
      </code>
    ) : (
      part
    ),
  );
}
