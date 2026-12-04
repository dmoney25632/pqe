import { ArrowRight, ArrowUpRight, BookOpen, Code2, Compass, Globe, Download, GitBranch, Lock, Sparkles, Terminal } from "lucide-react";
import Link from "next/link";
import { DomainForm } from "@/components/check/domain-form";
import { CommandLine } from "@/components/copy-button";
import { HndlVisual } from "@/components/home/hndl-visual";
import { GitHubIcon } from "@/components/icons";
import { Pebbles } from "@/components/motion/pebbles";
import { Reveal, SplitWords } from "@/components/motion/primitives";
import { GITHUB_URL, REMOTE_MCP_URL, SITE_URL } from "@/lib/site";

const WAYS = [
  {
    href: "/check",
    Icon: Globe,
    kicker: "30 seconds",
    title: "Check a website",
    body: "See if a site already uses post-quantum encryption, with a grade you can share.",
    cta: "Check a site",
  },
  {
    href: "/start#developer",
    Icon: Terminal,
    kicker: "5 minutes",
    title: "Scan your project",
    body: "One command grades your whole codebase and shows the top issues, how to fix them, and where they are. Runs on your machine.",
    cta: "See the steps",
  },
  {
    href: "/install",
    Icon: Sparkles,
    kicker: "For developers",
    title: "Add pqe to your AI",
    body: "One line gives Claude, Cursor, VS Code or ChatGPT the tools to find and fix vulnerable crypto in your code.",
    cta: "Install the MCP server",
  },
  {
    href: "/learn",
    Icon: BookOpen,
    kicker: "Plain English",
    title: "Learn what to do",
    body: "Short, honest guides: what breaks, what doesn't, and what to switch to — no physics degree needed.",
    cta: "Start reading",
  },
] as const;

/** The four ways to install pqe, shown in "Get pqe where you work". */
const GET = [
  {
    Icon: Terminal,
    kicker: "Command line · Node.js 20+",
    title: "In your terminal",
    body: "Grade your project and see the top issues in seconds. Nothing leaves your machine. Works on macOS, Linux and Windows.",
    commands: [{ c: "npx -y pqe-cli scan ." }, { c: "npm install -g pqe-cli" }],
    href: "/start#developer",
    cta: "Step-by-step guide",
  },
  {
    Icon: Sparkles,
    kicker: "MCP server · hosted or local",
    title: "In your AI assistant",
    body: "Claude, Cursor, VS Code, Codex, Gemini, Windsurf and ChatGPT can find vulnerable crypto and write the fix. Add this URL as a connector, or run it locally.",
    commands: [{ c: REMOTE_MCP_URL, p: "URL" }, { c: "claude mcp add pqe -- npx -y pqe-cli mcp" }],
    href: "/install",
    cta: "Setup for every assistant",
  },
  {
    Icon: GitBranch,
    kicker: "GitHub Action · SARIF",
    title: "In your CI",
    body: "Findings show up in GitHub code scanning on every pull request, and builds fail only on new problems.",
    commands: [{ c: "uses: dmoney25632/pqe@v0", p: "yml" }],
    href: "/install#github-action",
    cta: "Full workflow file",
  },
  {
    Icon: Download,
    kicker: "Agent Skill · zip",
    title: "As a Claude skill",
    body: "Teach Claude a post-quantum migration playbook: upload the zip in Claude.ai, or unzip it into ~/.claude/skills.",
    commands: [{ c: `curl -fsSLO ${SITE_URL}/downloads/post-quantum-readiness.zip` }],
    href: "/install#skill",
    cta: "Install the skill",
  },
] as const;

/** From docs/ACCURACY.md (v0.1.2). Keep in step with it. */
const ACCURACY = [
  {
    stat: "99%",
    title: "of serious findings were real",
    body: "About 200 critical, high and medium findings read line by line: one false alarm.",
  },
  {
    stat: "30 / 35",
    title: "hand-found misses now caught",
    body: "We searched each project ourselves for crypto pqe missed, then taught it those patterns. The rest are listed openly.",
  },
  {
    stat: "0",
    title: "findings on clean code",
    body: "On a web framework with no cryptography of its own, pqe stayed quiet. A clean scan means nothing was found, not proof.",
  },
];

const TIMELINE = [
  { year: "2024", title: "The new standards are final", body: "NIST publishes ML-KEM, ML-DSA and SLH-DSA (FIPS 203, 204, 205).", done: true },
  { year: "Now", title: "Browsers switch on hybrid keys", body: "Chrome, Edge, Firefox and Safari already use X25519MLKEM768 with sites that support it.", done: true },
  { year: "2030", title: "RSA and ECC deprecated", body: "NIST plans to deprecate 112-bit RSA and elliptic-curve crypto. High-risk systems in the EU and UK should be migrated.", done: false },
  { year: "2035", title: "Quantum-vulnerable crypto disallowed", body: "NIST disallows RSA, ECDSA, ECDH and friends entirely. The UK and EU target full migration.", done: false },
] as const;

export default function Home() {
  return (
    <main>
      {/* ---------- Hero ---------- */}
      <section className="relative overflow-hidden">
        <div aria-hidden className="lattice pointer-events-none absolute -inset-x-20 -top-24 bottom-0 opacity-80" />
        <Pebbles />
        <div className="relative z-10 mx-auto flex max-w-4xl flex-col items-center px-5 pt-10 pb-20 text-center sm:px-8 sm:pt-16 sm:pb-28">
          <Reveal delay={0.1} className="flex flex-wrap items-center justify-center gap-2">
            <span className="rounded-full bg-mint px-3.5 py-1.5 font-mono text-[13px] tracking-tight text-mint-ink">
              Free · Open source · No sign-up
            </span>
          </Reveal>

          <SplitWords
            className="display mt-7 text-[clamp(2.7rem,7.6vw,5.6rem)] text-ink text-balance"
            delay={0.2}
            stagger={0.045}
            words={[
              "Quantum",
              "computers",
              "will",
              { text: "break", italic: true },
              "the",
              "encryption",
              "that",
              "protects",
              "almost",
              "everything",
              "online.",
            ]}
          />

          <Reveal delay={0.75} className="mt-6 max-w-xl text-[17px] leading-relaxed text-ink/80 text-balance sm:text-[19px]">
            Recorded data is <em className="font-serif text-[1.15em] italic">already</em> at risk. pqe shows you where your
            cryptography is vulnerable and how to fix it, before it matters.
          </Reveal>

          <Reveal delay={0.95} className="mt-10 w-full max-w-2xl text-left">
            <p className="mb-2.5 px-1 text-center font-mono text-[12px] tracking-[0.12em] text-ink/60 uppercase">
              Is your website quantum-ready?
            </p>
            <DomainForm />
          </Reveal>

          <Reveal delay={1.1} className="mt-6 w-full max-w-2xl text-left">
            <p className="mb-2.5 px-1 text-center font-mono text-[12px] tracking-[0.12em] text-ink/60 uppercase">
              Or scan your code, on your machine
            </p>
            <CommandLine command="npx -y pqe-cli scan ." />
          </Reveal>
        </div>
      </section>

      {/* ---------- Four ways in ---------- */}
      <section aria-labelledby="ways-h" className="mx-auto max-w-6xl px-5 sm:px-8">
        <Reveal inView>
          <h2 id="ways-h" className="display text-center text-[clamp(2.3rem,6vw,3.6rem)] text-ink">
            Four ways <span className="italic">in</span>
          </h2>
        </Reveal>
        <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {WAYS.map((w, i) => (
            <Reveal key={w.href} inView delay={i * 0.08}>
              <Link
                href={w.href}
                className="sheet group relative flex h-full flex-col overflow-hidden rounded-3xl p-6 transition-all duration-500 hover:-translate-y-1 hover:shadow-[0_30px_60px_-30px_rgb(40_30_20/0.45)] sm:p-7"
              >
                <div className="flex items-center justify-between">
                  <span className="grid size-12 place-items-center rounded-2xl bg-paper-2 text-ink transition-colors group-hover:bg-mint group-hover:text-mint-ink">
                    <w.Icon className="size-5" />
                  </span>
                  <span className="font-mono text-[11px] tracking-[0.12em] text-ink/50 uppercase">{w.kicker}</span>
                </div>
                <h3 className="display mt-6 text-[2.1rem] text-ink">{w.title}</h3>
                <p className="mt-2 flex-1 text-[15px] leading-relaxed text-ink/75">{w.body}</p>
                <span className="mt-6 inline-flex items-center gap-1.5 text-[14px] font-medium text-ink">
                  {w.cta}
                  <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                </span>
              </Link>
            </Reveal>
          ))}
        </div>
        <Reveal inView className="mt-4 grid gap-3 md:grid-cols-2">
          <Link
            href="/start"
            className="group flex flex-col gap-1 rounded-2xl border border-dashed border-ink/20 px-5 py-4 text-[14.5px] text-ink/75 transition-colors hover:bg-paper-2 sm:flex-row sm:items-center sm:gap-3"
          >
            <span className="flex items-center gap-2 text-ink">
              <Compass className="size-4" /> Not sure where to start?
            </span>
            <span>Pick your situation and follow the steps.</span>
            <ArrowRight className="ml-auto hidden size-4 transition-transform group-hover:translate-x-0.5 sm:block" />
          </Link>
          <Link
            href="/scan"
            className="group flex flex-col gap-1 rounded-2xl border border-dashed border-ink/20 px-5 py-4 text-[14.5px] text-ink/75 transition-colors hover:bg-paper-2 sm:flex-row sm:items-center sm:gap-3"
          >
            <span className="flex items-center gap-2 text-ink">
              <Code2 className="size-4" /> Just want to try it on a snippet?
            </span>
            <span>Paste code and see what pqe finds, right in the browser.</span>
            <ArrowUpRight className="ml-auto hidden size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 sm:block" />
          </Link>
        </Reveal>
      </section>

      {/* ---------- Get pqe ---------- */}
      <section id="get" aria-labelledby="get-h" className="mx-auto mt-28 max-w-6xl scroll-mt-24 px-5 sm:px-8">
        <Reveal inView className="max-w-2xl">
          <p className="font-mono text-[12px] tracking-[0.12em] text-ink/55 uppercase">Free · open source · no account</p>
          <h2 id="get-h" className="display mt-3 text-[clamp(2.4rem,6vw,4rem)] text-ink">
            Get pqe <span className="italic">where you work.</span>
          </h2>
          <p className="mt-4 text-[16.5px] leading-relaxed text-ink/75">
            The same scanner and checker in four forms. Pick one, copy the line, and you&apos;re running.
          </p>
        </Reveal>
        <div className="mt-10 grid gap-4 md:grid-cols-2">
          {GET.map((g, i) => (
            <Reveal key={g.title} inView delay={i * 0.06} className="sheet flex min-w-0 flex-col rounded-3xl p-6 sm:p-7">
              <div className="flex items-center justify-between">
                <span className="grid size-11 place-items-center rounded-2xl bg-paper-2 text-ink">
                  <g.Icon className="size-5" />
                </span>
                <span className="font-mono text-[11px] tracking-[0.12em] text-ink/50 uppercase">{g.kicker}</span>
              </div>
              <h3 className="display mt-5 text-[1.9rem] text-ink">{g.title}</h3>
              <p className="mt-1.5 text-[14.5px] leading-relaxed text-ink/75">{g.body}</p>
              <div className="mt-auto min-w-0 space-y-2.5 pt-5">
                {g.commands.map((cmd) => (
                  <CommandLine key={cmd.c} command={cmd.c} prompt={"p" in cmd ? cmd.p : "$"} />
                ))}
                <Link
                  href={g.href}
                  className="inline-flex items-center gap-1.5 pt-1 text-[14.5px] font-medium text-ink underline decoration-ink/30 underline-offset-4 hover:decoration-ink"
                >
                  {g.cta} <ArrowRight className="size-4" />
                </Link>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ---------- HNDL ---------- */}
      <section aria-labelledby="hndl-h" className="mx-auto mt-28 grid max-w-6xl items-center gap-10 px-5 sm:px-8 lg:grid-cols-[1fr_1.15fr] lg:gap-16">
        <Reveal inView>
          <p className="font-mono text-[12px] tracking-[0.12em] text-ink/55 uppercase">Why now, not later</p>
          <h2 id="hndl-h" className="display mt-3 text-[clamp(2.4rem,6vw,4rem)] text-ink">
            Harvest now, <span className="italic">decrypt later.</span>
          </h2>
          <div className="mt-5 space-y-4 text-[16.5px] leading-relaxed text-ink/80">
            <p>
              Nobody has a quantum computer big enough to break encryption yet. But anyone can <b className="font-medium text-ink">record</b>{" "}
              encrypted traffic today and keep it until they do.
            </p>
            <p>
              Medical records, contracts, trade secrets, private messages: anything that must stay secret for years is already
              exposed if it travels with RSA or elliptic-curve key exchange.
            </p>
            <p>
              The fix exists. <b className="font-medium text-ink">Post-quantum key exchange</b> (ML-KEM) is standardised, fast, and
              already in your browser. The work is finding every place that still needs it.
            </p>
          </div>
          <Link
            href="/learn"
            className="mt-6 inline-flex items-center gap-1.5 text-[15px] font-medium text-qubit underline decoration-1 underline-offset-4 hover:decoration-2"
          >
            Read the plain-English guide <ArrowRight className="size-4" />
          </Link>
        </Reveal>
        <Reveal inView delay={0.1}>
          <HndlVisual />
        </Reveal>
      </section>

      {/* ---------- Deadlines ---------- */}
      <section aria-labelledby="deadlines-h" className="mx-auto mt-28 max-w-6xl px-5 sm:px-8">
        <Reveal inView className="max-w-2xl">
          <p className="font-mono text-[12px] tracking-[0.12em] text-ink/55 uppercase">The deadlines are set</p>
          <h2 id="deadlines-h" className="display mt-3 text-[clamp(2.4rem,6vw,4rem)] text-ink">
            2030 is closer than <span className="italic">your last migration.</span>
          </h2>
          <p className="mt-4 text-[16.5px] leading-relaxed text-ink/75">
            Big cryptographic migrations take years. Governments have already set the dates.
          </p>
        </Reveal>
        <ol className="relative mt-12 grid gap-4 md:grid-cols-4">
          <div aria-hidden className="absolute top-[1.35rem] right-6 left-6 hidden h-px bg-ink/15 md:block" />
          {TIMELINE.map((t, i) => (
            <Reveal key={t.year} inView delay={i * 0.08}>
              <li className="relative">
                <span
                  aria-hidden
                  className={`relative z-10 mb-5 hidden size-[0.85rem] rotate-45 rounded-[3px] md:mt-[0.95rem] md:block ${
                    t.done ? "bg-ink" : "border-2 border-qubit bg-paper"
                  }`}
                />
                <div className="sheet h-full rounded-2xl p-5">
                  <p className={`display text-[2.6rem] leading-none ${t.done ? "text-ink" : "text-qubit"}`}>{t.year}</p>
                  <h3 className="mt-3 text-[15.5px] font-medium text-ink">{t.title}</h3>
                  <p className="mt-1.5 text-[14px] leading-relaxed text-ink/70">{t.body}</p>
                </div>
              </li>
            </Reveal>
          ))}
        </ol>
        <Reveal inView>
          <p className="mt-5 font-mono text-[11.5px] text-ink/50">
            Sources: NIST FIPS 203–205, NIST IR 8547 (draft), UK NCSC PQC migration timelines, EU PQC roadmap.
          </p>
        </Reveal>
      </section>

      {/* ---------- Accuracy ---------- */}
      <section aria-labelledby="accuracy-h" className="mx-auto mt-28 max-w-6xl px-5 sm:px-8">
        <Reveal inView className="max-w-2xl">
          <p className="font-mono text-[12px] tracking-[0.12em] text-ink/55 uppercase">Tested on real code</p>
          <h2 id="accuracy-h" className="display mt-3 text-[clamp(2.4rem,6vw,4rem)] text-ink">
            When pqe flags it, <span className="italic">it&apos;s real.</span>
          </h2>
          <p className="mt-4 text-[16.5px] leading-relaxed text-ink/75">
            We ran it on 13 open-source projects, from JWT libraries and SSH clients to TLS stacks and nginx configs, and checked
            every serious finding by hand.
          </p>
        </Reveal>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {ACCURACY.map((a, i) => (
            <Reveal key={a.stat} inView delay={i * 0.08} className="sheet rounded-2xl p-6">
              <p className="display text-[2.6rem] leading-none text-ink">{a.stat}</p>
              <h3 className="mt-3 text-[15.5px] font-medium text-ink">{a.title}</h3>
              <p className="mt-1.5 text-[14px] leading-relaxed text-ink/70">{a.body}</p>
            </Reveal>
          ))}
        </div>
        <Reveal inView>
          <a
            href={`${GITHUB_URL}/blob/main/docs/ACCURACY.md`}
            className="mt-6 inline-flex items-center gap-1.5 text-[15px] font-medium text-ink underline decoration-ink/30 underline-offset-4 hover:decoration-ink"
          >
            See every project, result and known gap <ArrowUpRight className="size-4" />
          </a>
        </Reveal>
      </section>

      {/* ---------- Open source + privacy ---------- */}
      <section aria-labelledby="open-h" className="mx-auto mt-28 max-w-6xl px-5 sm:px-8">
        <div className="grid gap-4 md:grid-cols-2">
          <Reveal inView className="sheet rounded-3xl p-7 sm:p-9">
            <GitHubIcon className="size-7 text-ink" />
            <h2 id="open-h" className="display mt-5 text-[2.3rem] text-ink">
              Open source, <span className="italic">all of it.</span>
            </h2>
            <p className="mt-3 text-[15.5px] leading-relaxed text-ink/75">
              The scanner, the website checker, the MCP server and every guide are Apache-2.0 on GitHub. Read the rules, check our
              work, suggest a fix.
            </p>
            <a
              href={GITHUB_URL}
              className="mt-5 inline-flex items-center gap-1.5 text-[15px] font-medium text-ink underline decoration-ink/30 underline-offset-4 hover:decoration-ink"
            >
              View the source <ArrowUpRight className="size-4" />
            </a>
          </Reveal>
          <Reveal inView delay={0.08} className="sheet rounded-3xl p-7 sm:p-9">
            <Lock className="size-7 text-ink" />
            <h2 className="display mt-5 text-[2.3rem] text-ink">
              Private <span className="italic">by design.</span>
            </h2>
            <p className="mt-3 text-[15.5px] leading-relaxed text-ink/75">
              No accounts, no cookies, no profiles: we only count visits, anonymously. Code you paste is scanned in memory and thrown away. The CLI and local MCP server
              run entirely on your machine — your code never leaves it.
            </p>
            <Link
              href="/privacy"
              className="mt-5 inline-flex items-center gap-1.5 text-[15px] font-medium text-ink underline decoration-ink/30 underline-offset-4 hover:decoration-ink"
            >
              Privacy details <ArrowRight className="size-4" />
            </Link>
          </Reveal>
        </div>
      </section>

      {/* ---------- CTA ---------- */}
      <section className="mx-auto mt-28 max-w-6xl px-5 sm:px-8">
        <Reveal inView>
          <div className="relative overflow-hidden rounded-[2rem] bg-ink-2 px-6 py-12 text-paper sm:px-12 sm:py-16 dark:bg-[#26261f] dark:text-ink">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 opacity-[0.18] [background-image:radial-gradient(circle,currentColor_1px,transparent_1.6px)] [background-size:26px_22px] [mask-image:radial-gradient(ellipse_at_80%_20%,black,transparent_65%)]"
            />
            <div className="relative grid items-center gap-8 lg:grid-cols-[1.2fr_1fr]">
              <div>
                <h2 className="display text-[clamp(2.4rem,6vw,4rem)]">
                  Find your vulnerable crypto <span className="italic">in one command.</span>
                </h2>
                <p className="mt-4 max-w-lg text-[16px] leading-relaxed opacity-75">
                  Scan a whole repository locally, get a crypto inventory, a readiness grade and SARIF for GitHub code scanning.
                </p>
              </div>
              <div className="space-y-3">
                <CommandLine command="npx -y pqe-cli scan ." className="bg-white/10 dark:bg-black/30" />
                <Link
                  href="/install"
                  className="flex h-14 items-center justify-center gap-2 rounded-xl bg-paper text-[15px] font-medium text-ink-2 transition-transform active:scale-95 dark:bg-ink dark:text-paper"
                >
                  Or add pqe to your AI <ArrowRight className="size-4" />
                </Link>
              </div>
            </div>
          </div>
        </Reveal>
      </section>
    </main>
  );
}
