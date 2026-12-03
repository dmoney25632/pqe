import Link from "next/link";
import { LatticeMark } from "@/components/brand/logo";
import { GitHubIcon } from "@/components/icons";
import { GITHUB_URL } from "@/lib/site";

const COLS = [
  {
    title: "Tools",
    links: [
      { href: "/start", label: "Get started" },
      { href: "/check", label: "Website checker" },
      { href: "/scan", label: "Code scanner" },
      { href: "/install", label: "MCP server & skill" },
    ],
  },
  {
    title: "Learn",
    links: [
      { href: "/learn", label: "All articles" },
      { href: "/learn/algorithms", label: "Algorithm guide" },
    ],
  },
  {
    title: "Project",
    links: [
      { href: GITHUB_URL, label: "Source code" },
      { href: `${GITHUB_URL}/blob/main/LICENSE`, label: "Apache-2.0 licence" },
      { href: "/privacy", label: "Privacy" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="relative mt-24 border-t border-ink/10 pb-safe">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 pt-12 pb-10 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="max-w-xs">
          <div className="flex items-center gap-2.5 text-ink">
            <LatticeMark className="size-6" />
            <span className="display text-[1.8rem]">
              pq<span className="italic">e</span>
            </span>
          </div>
          <p className="mt-3 text-[14px] leading-relaxed text-ink/70">
            Free, open-source tools to get ready for post-quantum cryptography. No accounts, no tracking.
          </p>
          <a
            href={GITHUB_URL}
            className="mt-4 inline-flex items-center gap-2 rounded-full border border-ink/15 bg-paper-2 px-3.5 py-1.5 font-mono text-[12px] text-ink/80 transition-colors hover:bg-mint hover:text-mint-ink"
          >
            <GitHubIcon className="size-3.5" /> Star on GitHub
          </a>
        </div>
        {COLS.map((col) => (
          <nav key={col.title} aria-label={col.title}>
            <h2 className="font-mono text-[11px] tracking-[0.14em] text-ink/55 uppercase">{col.title}</h2>
            <ul className="mt-3 space-y-2">
              {col.links.map((l) => (
                <li key={l.href}>
                  {l.href.startsWith("http") ? (
                    <a href={l.href} className="text-[14px] text-ink/80 underline-offset-4 hover:text-ink hover:underline">
                      {l.label}
                    </a>
                  ) : (
                    <Link href={l.href} className="text-[14px] text-ink/80 underline-offset-4 hover:text-ink hover:underline">
                      {l.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="mx-auto flex max-w-6xl flex-col gap-2 border-t border-ink/10 px-5 py-6 font-mono text-[11px] leading-relaxed text-ink/55 sm:flex-row sm:justify-between sm:px-8">
        <p>Apache-2.0 · Independent, non-commercial project. Not affiliated with NIST or any vendor.</p>
        <p>Educational guidance, not a security audit.</p>
      </div>
    </footer>
  );
}
