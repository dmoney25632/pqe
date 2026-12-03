import { ALGORITHMS } from "@pqe/core/knowledge";
import { ArrowRight, ArrowUpRight, Table2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { LevelBadge } from "@/components/learn/level-badge";
import { Reveal } from "@/components/motion/primitives";
import { PageHero } from "@/components/page-hero";
import { RiskBadge } from "@/components/risk-badge";
import { getArticles } from "@/lib/learn";
import { readingMinutes } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Learn post-quantum cryptography",
  description:
    "Plain-English guides to post-quantum cryptography: what quantum computers break, what stays safe, the new NIST standards, and how to migrate.",
  alternates: { canonical: "/learn" },
};

export default function LearnIndex() {
  const articles = getArticles();
  const [first, ...rest] = articles;

  return (
    <main className="mx-auto w-full max-w-6xl px-5 sm:px-8">
      <PageHero
        eyebrow="Learn"
        title={
          <>
            Post-quantum, <span className="italic">in plain English.</span>
          </>
        }
        lede="Short, honest guides for developers, security teams and the curious. Start at the top, or jump to what you need."
      />

      {articles.length === 0 ? (
        <Reveal delay={0.3} className="sheet rounded-3xl p-8 text-center">
          <p className="display text-[2rem] text-ink">The guides are being written.</p>
          <p className="mt-2 text-ink/70">Check back soon, or browse the algorithm guide below.</p>
        </Reveal>
      ) : (
        <div className="grid gap-4">
          {first && (
            <Reveal delay={0.3}>
              <Link
                href={`/learn/${first.slug}`}
                className="sheet group relative grid overflow-hidden rounded-[2rem] p-7 transition-all duration-500 hover:-translate-y-1 sm:p-10 md:grid-cols-[auto_1fr] md:gap-10"
              >
                <div aria-hidden className="lattice pointer-events-none absolute inset-0 opacity-50 [mask-image:radial-gradient(ellipse_at_90%_10%,black,transparent_60%)]" />
                <span className="display relative text-[5.5rem] leading-none text-ink/15 md:text-[8rem]">01</span>
                <div className="relative">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="rounded-full bg-mint px-3 py-1 font-mono text-[12px] text-mint-ink">Start here</span>
                    <LevelBadge level={first.level} />
                    <span className="font-mono text-[11.5px] text-ink/55">{readingMinutes(first.body)} min read</span>
                  </div>
                  <h2 className="display mt-4 text-[clamp(2.2rem,5vw,3.4rem)] text-ink">{first.title}</h2>
                  <p className="mt-3 max-w-2xl text-[16.5px] leading-relaxed text-ink/75">{first.description}</p>
                  <span className="mt-6 inline-flex items-center gap-1.5 text-[15px] font-medium text-ink">
                    Read <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                  </span>
                </div>
              </Link>
            </Reveal>
          )}
          <ol className="grid gap-4 md:grid-cols-2">
            {rest.map((a, i) => (
              <Reveal key={a.slug} inView delay={(i % 2) * 0.06}>
                <li className="h-full">
                  <Link
                    href={`/learn/${a.slug}`}
                    className="sheet group flex h-full gap-5 rounded-3xl p-6 transition-all duration-500 hover:-translate-y-1 sm:p-7"
                  >
                    <span className="display text-[2.6rem] leading-none text-ink/20 tabular-nums">{String(i + 2).padStart(2, "0")}</span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="flex flex-wrap items-center gap-3">
                        <LevelBadge level={a.level} />
                        <span className="font-mono text-[11.5px] text-ink/55">{readingMinutes(a.body)} min</span>
                      </span>
                      <span className="display mt-2 text-[1.85rem] leading-tight text-ink">{a.title}</span>
                      <span className="mt-2 flex-1 text-[14.5px] leading-relaxed text-ink/70">{a.description}</span>
                      <ArrowUpRight className="mt-4 size-4 text-ink/40 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </span>
                  </Link>
                </li>
              </Reveal>
            ))}
          </ol>
        </div>
      )}

      <Reveal inView className="mt-16">
        <Link
          href="/learn/algorithms"
          className="group relative block overflow-hidden rounded-[2rem] bg-ink-2 p-7 text-paper sm:p-10 dark:bg-paper-3 dark:text-ink"
        >
          <div className="relative grid gap-6 md:grid-cols-[1fr_auto] md:items-end">
            <div>
              <Table2 className="size-7 opacity-80" />
              <h2 className="display mt-4 text-[clamp(2.2rem,5vw,3.4rem)]">
                The algorithm <span className="italic">guide</span>
              </h2>
              <p className="mt-3 max-w-xl text-[16px] leading-relaxed opacity-75">
                {ALGORITHMS.length > 0 ? `${ALGORITHMS.length} algorithms` : "Every common algorithm"}, rated for quantum risk, with what to
                replace each one with and code-level migration guides.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5 md:max-w-xs md:justify-end">
              <RiskBadge risk="broken" />
              <RiskBadge risk="weakened" />
              <RiskBadge risk="classically-broken" />
              <RiskBadge risk="safe" />
              <RiskBadge risk="pq-safe" />
            </div>
          </div>
          <span className="relative mt-6 inline-flex items-center gap-1.5 text-[15px] font-medium">
            Browse algorithms <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
          </span>
        </Link>
      </Reveal>
    </main>
  );
}
