import { ArrowLeft, ArrowRight, ChevronDown, Clock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LevelBadge } from "@/components/learn/level-badge";
import { MarkdownBody } from "@/components/learn/markdown";
import { Toc } from "@/components/learn/toc";
import { Reveal } from "@/components/motion/primitives";
import { getArticle, getArticles, stripLeadingH1, tableOfContents } from "@/lib/learn";
import { GITHUB_URL } from "@/lib/site";
import { readingMinutes } from "@/lib/utils";

export const dynamicParams = false;

export function generateStaticParams() {
  return getArticles().map((a) => ({ slug: a.slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const a = getArticle((await params).slug);
  if (!a) return {};
  return {
    title: a.title,
    description: a.description,
    alternates: { canonical: `/learn/${a.slug}` },
    openGraph: { type: "article", title: a.title, description: a.description },
  };
}

export default async function ArticlePage({ params }: Props) {
  const { slug } = await params;
  const article = getArticle(slug);
  if (!article) notFound();
  const all = getArticles();
  const idx = all.findIndex((a) => a.slug === slug);
  const prev = all[idx - 1];
  const next = all[idx + 1];
  const body = stripLeadingH1(article.body);
  const toc = tableOfContents(body);
  const minutes = readingMinutes(body);

  return (
    <main className="mx-auto w-full max-w-6xl px-5 sm:px-8">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_14rem] lg:gap-16">
        <article className="min-w-0">
          <header className="max-w-[44rem] pt-8 pb-8 sm:pt-12">
            <Reveal>
              <Link href="/learn" className="inline-flex items-center gap-1.5 font-mono text-[13px] text-ink/60 hover:text-ink">
                <ArrowLeft className="size-3.5" /> Learn
              </Link>
            </Reveal>
            <Reveal delay={0.08}>
              <h1 className="display mt-6 text-[clamp(2.7rem,7.5vw,4.8rem)] text-ink text-balance">{article.title}</h1>
            </Reveal>
            <Reveal delay={0.16}>
              <p className="mt-5 text-[19px] leading-relaxed text-ink/75 text-pretty sm:text-[20px]">{article.description}</p>
              <div className="mt-6 flex flex-wrap items-center gap-4 border-y border-ink/10 py-3">
                <span className="font-mono text-[11.5px] text-ink/55">Part {String(idx + 1).padStart(2, "0")} of {String(all.length).padStart(2, "0")}</span>
                <LevelBadge level={article.level} />
                <span className="inline-flex items-center gap-1.5 font-mono text-[11.5px] text-ink/60">
                  <Clock className="size-3.5" /> {minutes} min read
                </span>
              </div>
            </Reveal>
          </header>

          {toc.length > 2 && (
            <details className="group mb-8 max-w-[44rem] rounded-2xl border border-ink/12 bg-paper-2/50 lg:hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-3.5 text-[14px] text-ink [&::-webkit-details-marker]:hidden">
                On this page
                <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
              </summary>
              <ul className="space-y-1 px-5 pb-4">
                {toc.map((t) => (
                  <li key={t.id} className={t.depth === 3 ? "pl-4" : ""}>
                    <a href={`#${t.id}`} className="block py-1 text-[14px] text-ink/70 hover:text-ink">
                      {t.text}
                    </a>
                  </li>
                ))}
              </ul>
            </details>
          )}

          <Reveal delay={0.24}>
            <MarkdownBody source={body} className="prose-pqe max-w-[44rem]" />
          </Reveal>

          <footer className="mt-16 max-w-[44rem]">
            <p className="font-mono text-[12px] text-ink/55">
              Spotted a mistake?{" "}
              <a href={`${GITHUB_URL}/blob/main/content/learn/${article.slug}.md`} className="underline underline-offset-4 hover:text-ink">
                Edit this page on GitHub
              </a>
              .
            </p>
            <nav aria-label="More articles" className="mt-8 grid gap-3 sm:grid-cols-2">
              {prev ? (
                <Link href={`/learn/${prev.slug}`} className="sheet group rounded-2xl p-5 transition-all hover:-translate-y-0.5">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[11.5px] text-ink/55">
                    <ArrowLeft className="size-3.5 transition-transform group-hover:-translate-x-0.5" /> Previous
                  </span>
                  <span className="display mt-2 block text-[1.6rem] leading-tight text-ink">{prev.title}</span>
                </Link>
              ) : (
                <span />
              )}
              {next ? (
                <Link href={`/learn/${next.slug}`} className="sheet group rounded-2xl p-5 text-right transition-all hover:-translate-y-0.5">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[11.5px] text-ink/55">
                    Next <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                  <span className="display mt-2 block text-[1.6rem] leading-tight text-ink">{next.title}</span>
                </Link>
              ) : (
                <Link href="/learn/algorithms" className="sheet group rounded-2xl p-5 text-right transition-all hover:-translate-y-0.5">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[11.5px] text-ink/55">
                    Keep going <ArrowRight className="size-3.5" />
                  </span>
                  <span className="display mt-2 block text-[1.6rem] leading-tight text-ink">The algorithm guide</span>
                </Link>
              )}
            </nav>
          </footer>
        </article>

        {toc.length > 2 && (
          <aside className="hidden pt-48 lg:block">
            <div className="sticky top-28">
              <Toc items={toc} />
            </div>
          </aside>
        )}
      </div>
    </main>
  );
}
