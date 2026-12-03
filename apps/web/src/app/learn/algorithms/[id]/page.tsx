import { ALGORITHMS, findMigrationGuides, getAlgorithm, MIGRATION_GUIDES } from "@pqe/core/knowledge";
import type { MigrationGuide } from "@pqe/core";
import { ArrowLeft, ArrowRight, BookOpen, ChevronDown } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MarkdownBody } from "@/components/learn/markdown";
import { Reveal } from "@/components/motion/primitives";
import { RiskBadge } from "@/components/risk-badge";
import { getArticle } from "@/lib/learn";
import { PRIMITIVE_LABEL, RISK } from "@/lib/risk";
import { cn } from "@/lib/utils";

export const dynamicParams = false;

export function generateStaticParams() {
  return ALGORITHMS.map((a) => ({ id: a.id }));
}

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const a = getAlgorithm((await params).id);
  if (!a) return {};
  return {
    title: `${a.name}: quantum risk and migration`,
    description: `${a.summary} ${RISK[a.quantumRisk].description}`,
    alternates: { canonical: `/learn/algorithms/${a.id}` },
  };
}

const MATURITY: Record<MigrationGuide["maturity"], { label: string; className: string }> = {
  ready: { label: "Production-ready", className: "bg-risk-pq-bg text-risk-pq" },
  "available-experimental": { label: "Experimental", className: "bg-risk-weak-bg text-risk-weak" },
  "not-yet": { label: "Not yet available", className: "bg-risk-broken-bg text-risk-broken" },
};

export default async function AlgorithmPage({ params }: Props) {
  const { id } = await params;
  const a = getAlgorithm(id);
  if (!a) notFound();

  const guides = findMigrationGuides({ algorithmId: a.id });
  // Guides that move *to* this algorithm are useful on pq-safe pages.
  const toGuides = guides.length ? [] : MIGRATION_GUIDES.filter((g) => g.to.includes(a.id));
  const replacements = a.replacements.map((r) => getAlgorithm(r)).filter((x): x is NonNullable<typeof x> => !!x);
  const article = a.learnSlug ? getArticle(a.learnSlug) : undefined;
  const shownGuides = guides.length ? guides : toGuides;

  const facts: [string, React.ReactNode][] = [
    ["Used for", PRIMITIVE_LABEL[a.primitive]],
    ["Family", a.family],
    ...(a.classicalBits != null ? ([["Classical security", `${a.classicalBits} bits`]] as [string, string][]) : []),
    ...(a.quantumBits != null
      ? ([["Against a quantum computer", a.quantumBits === 0 ? "Broken" : `~${a.quantumBits} bits`]] as [string, string][])
      : []),
    ...(a.standards.length ? ([["Standards", a.standards.join(", ")]] as [string, string][]) : []),
  ];

  return (
    <main className="mx-auto w-full max-w-5xl px-5 sm:px-8">
      <header className="pt-8 pb-8 sm:pt-12">
        <Reveal>
          <Link href="/learn/algorithms" className="inline-flex items-center gap-1.5 font-mono text-[13px] text-ink/60 hover:text-ink">
            <ArrowLeft className="size-3.5" /> All algorithms
          </Link>
        </Reveal>
        <Reveal delay={0.08} className="mt-6 flex flex-wrap items-center gap-3">
          <RiskBadge risk={a.quantumRisk} long className="text-[13px]" />
          <span className="font-mono text-[12px] text-ink/50">{a.id}</span>
        </Reveal>
        <Reveal delay={0.12}>
          <h1 className="display mt-4 text-[clamp(2.9rem,9vw,5.5rem)] text-ink">{a.name}</h1>
          <p className="mt-4 max-w-2xl text-[19px] leading-relaxed text-ink/75">{a.summary}</p>
        </Reveal>
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Reveal delay={0.2} className="sheet min-w-0 rounded-3xl p-6 sm:p-8">
          <h2 className="display text-[2rem] text-ink">
            Why it&apos;s <span className="italic">{a.quantumRisk === "safe" || a.quantumRisk === "pq-safe" ? "safe" : "at risk"}</span>
          </h2>
          <p className="mt-3 text-[16px] leading-relaxed text-ink/80">{a.whyAtRisk}</p>
          {replacements.length > 0 && (
            <div className="mt-6 border-t border-ink/10 pt-5">
              <h3 className="font-mono text-[11.5px] tracking-[0.12em] text-ink/55 uppercase">Move to</h3>
              <ul className="mt-3 space-y-2">
                {replacements.map((r, i) => (
                  <li key={r.id}>
                    <Link
                      href={`/learn/algorithms/${r.id}`}
                      className="group flex items-center gap-3 rounded-2xl border border-ink/10 bg-paper-2/40 p-3.5 transition-colors hover:bg-mint/40"
                    >
                      <span className="font-mono text-[12px] text-ink/45">{i === 0 ? "Best" : `Or`}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium text-ink">{r.name}</span>
                        <span className="block truncate text-[13px] text-ink/60">{r.summary}</span>
                      </span>
                      <RiskBadge risk={r.quantumRisk} className="hidden sm:inline-flex" />
                      <ArrowRight className="size-4 shrink-0 text-ink/40 transition-transform group-hover:translate-x-0.5" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Reveal>
        <Reveal delay={0.26} className="space-y-4">
          <dl className="sheet divide-y divide-ink/10 rounded-3xl px-6 py-2">
            {facts.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 py-3">
                <dt className="text-[13.5px] text-ink/60">{k}</dt>
                <dd className="text-right text-[14px] text-ink">{v}</dd>
              </div>
            ))}
          </dl>
          {article && (
            <Link href={`/learn/${article.slug}`} className="group flex items-start gap-3 rounded-3xl border border-ink/10 bg-paper-2/60 p-5 transition-colors hover:bg-paper-2">
              <BookOpen className="mt-0.5 size-5 text-qubit" />
              <span className="flex-1">
                <span className="block text-[12px] text-ink/55">Read the guide</span>
                <span className="display block text-[1.5rem] leading-tight text-ink">{article.title}</span>
              </span>
            </Link>
          )}
        </Reveal>
      </div>

      {shownGuides.length > 0 && (
        <section aria-labelledby="guides-h" className="mt-16">
          <Reveal inView>
            <h2 id="guides-h" className="display text-[clamp(2.2rem,5vw,3.2rem)] text-ink">
              Migration <span className="italic">guides</span>
            </h2>
            <p className="mt-2 text-[15.5px] text-ink/70">
              {guides.length ? `Concrete code changes to move off ${a.name}.` : `How to adopt ${a.name}.`} Pick your stack.
            </p>
          </Reveal>
          <div className="mt-6 space-y-3">
            {shownGuides.map((g, i) => (
              <Reveal key={g.id} inView delay={Math.min(i, 4) * 0.04}>
                <details id={g.id} className="sheet group overflow-hidden rounded-3xl" open={shownGuides.length === 1}>
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 p-5 sm:p-6 [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12.5px] text-ink/55">
                        {g.library} · <span className="capitalize">{g.language}</span>
                      </span>
                      <span className="mt-0.5 block text-[17px] font-medium text-ink">{g.title}</span>
                    </span>
                    <span className={cn("rounded-full px-2.5 py-1 text-[12px]", MATURITY[g.maturity].className)}>{MATURITY[g.maturity].label}</span>
                    <ChevronDown className="size-5 text-ink/50 transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="border-t border-ink/10 px-5 pt-2 pb-6 sm:px-8">
                    <MarkdownBody source={g.body} className="prose-pqe prose-compact pt-4" />
                  </div>
                </details>
              </Reveal>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
