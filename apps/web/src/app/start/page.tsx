import { ArrowRight, ArrowUpRight, BookOpen, Code2, Globe, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { CommandLine } from "@/components/copy-button";
import { FeedbackPrompt } from "@/components/feedback-prompt";
import { Reveal } from "@/components/motion/primitives";
import { PageHero } from "@/components/page-hero";
import { GITHUB_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Get started",
  description:
    "Where to start with post-quantum cryptography, by situation: check your website, scan your code, plan a migration, or learn the basics. Exact commands, what your results mean, and fixes for common problems.",
  alternates: { canonical: "/start" },
};

type Step = { title: string; body: React.ReactNode; command?: string; link?: { href: string; label: string } };

const PATHS: { id: string; icon: typeof Globe; who: string; title: string; time: string; steps: Step[] }[] = [
  {
    id: "website",
    icon: Globe,
    who: "I run a website, API or server",
    title: "Make your connections quantum-safe",
    time: "About 10 minutes",
    steps: [
      {
        title: "Check your site",
        body: "Type your domain on the checker. It connects the way a modern browser does and tells you whether your site already uses post-quantum key exchange.",
        link: { href: "/check", label: "Check a site" },
      },
      {
        title: "Turn on the hybrid key exchange",
        body: (
          <>
            If it says <em>not yet</em>, the result page gives you the exact setting for nginx, Apache, Caddy, HAProxy, Node.js,
            Go, Java, Cloudflare, AWS, Google Cloud and Azure. It&apos;s usually one line and a reload.
          </>
        ),
      },
      {
        title: "Check again from your terminal",
        body: "Run the same check yourself, for as many domains as you like. Add your SSH servers too: pqe reads their key-exchange offer without logging in.",
        command: "npx -y pqe-cli check example.com api.example.com",
      },
      { title: "Check SSH servers", body: "pqe looks for the post-quantum key exchanges mlkem768x25519 (OpenSSH 9.9+) and sntrup761x25519 (OpenSSH 9.0+) and tells you what to change.", command: "npx -y pqe-cli ssh your-server.example.com" },
    ],
  },
  {
    id: "developer",
    icon: Code2,
    who: "I'm a developer with a codebase",
    title: "Find and fix vulnerable crypto in your code",
    time: "About 5 minutes to the first result",
    steps: [
      {
        title: "Scan your project",
        body: (
          <>
            You need Node.js 20 or newer (check with <code>node -v</code>). Open a terminal in your project&apos;s folder. Nothing
            leaves your machine.
          </>
        ),
        command: "npx -y pqe-cli scan .",
      },
      {
        title: "See every finding",
        body: "The first report is short: a grade and the top issues. This lists every finding with its file, line, why it matters and what to use instead.",
        command: "npx -y pqe-cli scan . --details",
      },
      {
        title: "Fix it, with your AI if you like",
        body: "Ask pqe about any algorithm, or add it to Claude, Cursor or VS Code and ask your assistant to fix what it finds.",
        command: "npx -y pqe-cli explain rsa",
        link: { href: "/install", label: "Add pqe to your AI" },
      },
      {
        title: "Keep it fixed in CI",
        body: (
          <>
            Accept what you can&apos;t change yet with a baseline file (commit it), then fail builds only on new problems. On
            GitHub, use the Action: <code>uses: dmoney25632/pqe@v0</code>.
          </>
        ),
        command: "npx -y pqe-cli scan . --write-baseline",
        link: { href: "/install#github-action", label: "GitHub Action setup" },
      },
    ],
  },
  {
    id: "security",
    icon: ShieldCheck,
    who: "I'm responsible for security or compliance",
    title: "Build an inventory and a migration plan",
    time: "An afternoon to a first plan",
    steps: [
      {
        title: "Inventory the cryptography you use",
        body: "Produce a crypto bill of materials (CycloneDX 1.6 CBOM) for each repository: every algorithm, where it's used and its quantum risk.",
        command: "npx -y pqe-cli scan . --cbom -o cbom.json",
      },
      {
        title: "Share a readable report",
        body: "A Markdown report with the grade and findings, for tickets, wikis or a pull request.",
        command: "npx -y pqe-cli scan . --md -o pqe-report.md",
      },
      {
        title: "Know your deadlines",
        body: "NIST plans to deprecate RSA and elliptic curves by 2030 and disallow them by 2035. The US, EU and UK have their own dates.",
        link: { href: "/learn/deadlines-and-regulations", label: "Deadlines and regulations" },
      },
      {
        title: "Plan the work",
        body: "Fix key exchange first (harvest now, decrypt later), then signatures, then the rest. The playbook covers inventory, priorities, crypto-agility, hybrids and monitoring.",
        link: { href: "/learn/migration-playbook", label: "Migration playbook" },
      },
    ],
  },
  {
    id: "learn",
    icon: BookOpen,
    who: "I want to understand it first",
    title: "Learn the basics, without the physics",
    time: "Under an hour",
    steps: [
      { title: "What encryption does", body: "Keys, hashes, signatures, and what happens when your browser opens an HTTPS page.", link: { href: "/learn/what-is-encryption", label: "Start reading" } },
      { title: "What quantum computers change", body: "Which algorithms break, which survive, and how close the threat really is.", link: { href: "/learn/what-quantum-computers-change", label: "Read" } },
      { title: "Harvest now, decrypt later", body: "Why data sent today is already at risk, and how to judge your exposure.", link: { href: "/learn/harvest-now-decrypt-later", label: "Read" } },
      { title: "Look up any algorithm", body: "68 algorithms rated for quantum risk, with what replaces each one.", link: { href: "/learn/algorithms", label: "Algorithm guide" } },
    ],
  },
];

const GRADES = [
  { g: "A", label: "Quantum-ready", body: "Nothing quantum-vulnerable found, or only minor issues. Keep scanning as code changes." },
  { g: "B", label: "Nearly ready", body: "A few lower-risk items left, usually in tests or legacy paths." },
  { g: "C", label: "Some work to do", body: "Real issues, but no critical ones in production code." },
  { g: "D", label: "Needs work", body: "At least one critical issue in production code, such as RSA or ECDH key exchange." },
  { g: "F", label: "Not ready yet", body: "Many serious issues. Normal for code written before 2024: start with the Fix first list." },
];

const BUCKETS = [
  { icon: "✗", tone: "text-[#c2410c]", label: "Fix first", body: "Key exchange and encryption with RSA, Diffie-Hellman or elliptic curves. Data recorded today can be decrypted later, so this is the most urgent." },
  { icon: "!", tone: "text-[#c2410c]", label: "Fix now", body: "Already broken without any quantum computer: MD5, SHA-1, DES, RC4, TLS 1.0, small RSA keys." },
  { icon: "~", tone: "text-[#a16207]", label: "Plan to fix", body: "Signatures, certificates and keys. A future quantum computer could forge them, but can't unlock past data. Move them over time." },
  { icon: "✓", tone: "text-[#15803d]", label: "Good", body: "Already post-quantum (ML-KEM, ML-DSA, X25519MLKEM768) or quantum-safe (AES-256, SHA-256 and up)." },
];

const TROUBLE: { q: string; a: React.ReactNode }[] = [
  {
    q: "“command not found: npx”, or a Node.js error",
    a: (
      <>
        Install Node.js 20 or newer from nodejs.org, then open a new terminal. Check with <code>node -v</code>.
      </>
    ),
  },
  {
    q: "Does it work on Windows?",
    a: "Yes. Run the same commands in PowerShell or Windows Terminal. macOS and Linux work in any terminal.",
  },
  {
    q: "npx asks “Ok to proceed?”",
    a: (
      <>
        That&apos;s npx confirming the download. The <code>-y</code> in our commands answers yes for you. To skip the download
        each time, install it once: <code>npm install -g pqe-cli</code>, then run <code>pqe scan .</code>.
      </>
    ),
  },
  {
    q: "It flags something that's fine, or that I can't change yet",
    a: (
      <>
        Add a comment containing <code>pqe-ignore</code> with a reason on that line or the line above. To skip whole folders, list
        them in a <code>.pqeignore</code> file (gitignore syntax). Accepted findings still count towards the grade, on purpose.
      </>
    ),
  },
  {
    q: "The scan includes tests, examples or vendored code",
    a: (
      <>
        Those findings are already rated one step lower. To leave them out entirely, add <code>--no-tests</code>, or skip paths
        with <code>--exclude &quot;legacy/**&quot;</code>.
      </>
    ),
  },
  {
    q: "CI fails on problems we already know about",
    a: (
      <>
        Run <code>npx -y pqe-cli scan . --write-baseline</code> once and commit <code>.pqe-baseline.json</code>. After that,{" "}
        <code>--fail-on high</code> only fails on new findings.
      </>
    ),
  },
  {
    q: "The website check says it can't reach my site",
    a: "The checker connects to port 443 from the public internet. Sites behind a VPN, an IP allow-list or on an internal network can't be reached: run npx -y pqe-cli check from inside your network instead.",
  },
  {
    q: "A clean scan: am I done?",
    a: "It means pqe found nothing in your code. Crypto also lives in dependencies, TLS terminators, load balancers and cloud key services, so check your public sites and SSH servers too.",
  },
];

export default function StartPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-5 sm:px-8">
      <PageHero
        eyebrow="Get started"
        title={
          <>
            Where do <span className="italic">you</span> start?
          </>
        }
        lede="Pick what describes you. Each path takes minutes, uses free tools, and gives you the exact commands to run."
      />

      {/* Path picker */}
      <nav aria-label="Pick your situation" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {PATHS.map((p, i) => (
          <Reveal key={p.id} delay={0.15 + i * 0.05}>
            <a href={`#${p.id}`} className="sheet group flex h-full flex-col rounded-2xl p-5 transition-transform hover:-translate-y-0.5">
              <p.icon className="size-6 text-ink" />
              <span className="mt-4 text-[15.5px] font-medium text-ink">{p.who}</span>
              <span className="mt-auto inline-flex items-center gap-1 pt-3 text-[13.5px] text-ink/60 group-hover:text-ink">
                {p.time} <ArrowRight className="size-3.5" />
              </span>
            </a>
          </Reveal>
        ))}
      </nav>

      {/* Paths */}
      {PATHS.map((p) => (
        <section key={p.id} id={p.id} aria-labelledby={`${p.id}-h`} className="mt-24 scroll-mt-24">
          <Reveal inView className="max-w-2xl">
            <p className="font-mono text-[12px] tracking-[0.12em] text-ink/55 uppercase">{p.who}</p>
            <h2 id={`${p.id}-h`} className="display mt-3 text-[clamp(2.2rem,5vw,3.4rem)] text-ink">
              {p.title}
            </h2>
          </Reveal>
          <ol className="mt-8 grid gap-4 md:grid-cols-2">
            {p.steps.map((s, i) => (
              <Reveal key={s.title} inView delay={i * 0.06} className="sheet flex min-w-0 flex-col rounded-2xl p-6">
                <li className="flex h-full min-w-0 flex-col">
                  <div className="flex items-baseline gap-3">
                    <span className="display text-[1.9rem] leading-none text-qubit">{i + 1}</span>
                    <h3 className="text-[16px] font-medium text-ink">{s.title}</h3>
                  </div>
                  <p className="mt-2.5 text-[14.5px] leading-relaxed text-ink/75 [&_code]:rounded [&_code]:bg-ink/[0.06] [&_code]:px-1 [&_code]:font-mono [&_code]:text-[13px]">
                    {s.body}
                  </p>
                  {(s.command || s.link) && (
                    <div className="mt-auto space-y-3 pt-4">
                      {s.command && <CommandLine command={s.command} />}
                      {s.link && (
                        <Link
                          href={s.link.href}
                          className="inline-flex items-center gap-1.5 text-[14.5px] font-medium text-ink underline decoration-ink/30 underline-offset-4 hover:decoration-ink"
                        >
                          {s.link.label} <ArrowRight className="size-4" />
                        </Link>
                      )}
                    </div>
                  )}
                </li>
              </Reveal>
            ))}
          </ol>
        </section>
      ))}

      {/* Results */}
      <section id="results" aria-labelledby="results-h" className="mt-28 scroll-mt-24">
        <Reveal inView className="max-w-2xl">
          <p className="font-mono text-[12px] tracking-[0.12em] text-ink/55 uppercase">Reading your results</p>
          <h2 id="results-h" className="display mt-3 text-[clamp(2.2rem,5vw,3.4rem)] text-ink">
            What your grade <span className="italic">means.</span>
          </h2>
          <p className="mt-4 text-[16px] leading-relaxed text-ink/75">
            Every scan gives a score out of 100 and a grade. One critical issue in production code caps the grade at D, so the grade
            tracks what matters most, not just how many findings there are.
          </p>
        </Reveal>
        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {GRADES.map((g, i) => (
            <Reveal key={g.g} inView delay={i * 0.05} className="sheet rounded-2xl p-5">
              <p className="display text-[2.6rem] leading-none text-ink">{g.g}</p>
              <h3 className="mt-2 text-[15px] font-medium text-ink">{g.label}</h3>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink/70">{g.body}</p>
            </Reveal>
          ))}
        </div>

        <Reveal inView className="mt-14 max-w-2xl">
          <h3 className="display text-[2rem] text-ink">The four kinds of finding</h3>
          <p className="mt-2 text-[15.5px] leading-relaxed text-ink/75">The report sorts everything it finds into these, most urgent first.</p>
        </Reveal>
        <div className="mt-6 grid gap-3 md:grid-cols-2">
          {BUCKETS.map((b, i) => (
            <Reveal key={b.label} inView delay={i * 0.05} className="sheet flex gap-4 rounded-2xl p-5">
              <span aria-hidden className={`font-mono text-[1.6rem] leading-none font-bold ${b.tone}`}>
                {b.icon}
              </span>
              <div>
                <h4 className="text-[15.5px] font-medium text-ink">{b.label}</h4>
                <p className="mt-1 text-[14px] leading-relaxed text-ink/75">{b.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
        <Reveal inView>
          <p className="mt-5 max-w-3xl text-[14px] leading-relaxed text-ink/65">
            Findings in tests, examples, benchmarks and vendored code are rated one step lower. pqe matches patterns in your files and
            doesn&apos;t run your code, so a clean scan means nothing was found, not proof there&apos;s nothing there.{" "}
            <a href={`${GITHUB_URL}/blob/main/docs/ACCURACY.md`} className="inline-flex items-center gap-0.5 underline decoration-ink/30 underline-offset-4 hover:decoration-ink">
              How accurate pqe is <ArrowUpRight className="size-3.5" />
            </a>
          </p>
        </Reveal>
      </section>

      {/* Troubleshooting */}
      <section id="help" aria-labelledby="help-h" className="mt-28 scroll-mt-24">
        <Reveal inView className="max-w-2xl">
          <p className="font-mono text-[12px] tracking-[0.12em] text-ink/55 uppercase">If something&apos;s not right</p>
          <h2 id="help-h" className="display mt-3 text-[clamp(2.2rem,5vw,3.4rem)] text-ink">
            Common questions <span className="italic">and fixes.</span>
          </h2>
        </Reveal>
        <div className="mt-8 grid gap-3 md:grid-cols-2">
          {TROUBLE.map((t, i) => (
            <Reveal key={t.q} inView delay={(i % 2) * 0.05}>
              <details className="sheet group h-full rounded-2xl p-5 open:pb-6">
                <summary className="cursor-pointer list-none text-[15.5px] font-medium text-ink marker:hidden [&::-webkit-details-marker]:hidden">
                  <span className="mr-2 inline-block text-ink/40 transition-transform group-open:rotate-90">›</span>
                  {t.q}
                </summary>
                <p className="mt-3 text-[14.5px] leading-relaxed text-ink/75 [&_code]:rounded [&_code]:bg-ink/[0.06] [&_code]:px-1 [&_code]:font-mono [&_code]:text-[13px]">
                  {t.a}
                </p>
              </details>
            </Reveal>
          ))}
        </div>
        <FeedbackPrompt page="start" className="mt-8" />
        <Reveal inView>
          <p className="mt-6 text-[15px] text-ink/75">
            Still stuck, or found a bug?{" "}
            <a href={`${GITHUB_URL}/issues`} className="font-medium text-ink underline decoration-ink/30 underline-offset-4 hover:decoration-ink">
              Open an issue on GitHub
            </a>
            .
          </p>
        </Reveal>
      </section>
    </main>
  );
}
