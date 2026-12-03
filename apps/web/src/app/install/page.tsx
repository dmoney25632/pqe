import { ArrowUpRight, Cloud, GitBranch, Laptop, MessageSquareText, Rocket, Wrench } from "lucide-react";
import type { Metadata } from "next";
import { CommandLine, CopyButton } from "@/components/copy-button";
import { InstallTabs } from "@/components/install/install-tabs";
import { Reveal } from "@/components/motion/primitives";
import { PageHero } from "@/components/page-hero";
import { highlight } from "@/lib/highlight";
import { buildClients, EXAMPLE_PROMPTS, FROM_SOURCE, isOnNpm } from "@/lib/install";
import { getToolList } from "@/lib/mcp-tools";
import { GITHUB_URL, REMOTE_MCP_URL, VERCEL_DEPLOY_URL } from "@/lib/site";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Add pqe to your AI",
  description:
    "Give Claude, Cursor, VS Code, Devin Desktop (Windsurf), Codex, Gemini or ChatGPT the tools to find quantum-vulnerable cryptography and fix it. One command or one click.",
  alternates: { canonical: "/install" },
};

// Re-checked hourly, so local (npx) instructions switch on by themselves once pqe-cli is on npm.
export const revalidate = 3600;

export default async function InstallPage() {
  const npmLive = await isOnNpm();
  const CLIENTS = buildClients(npmLive);
  const highlighted: Record<string, string> = {};
  await Promise.all(
    CLIENTS.flatMap((c) =>
      c.blocks.map(async (b, i) => {
        if (b.kind === "file") highlighted[`${c.id}:${i}`] = await highlight(b.code, b.lang);
      }),
    ),
  );
  const tools = await getToolList();
  const fromSourceConfig = await highlight(FROM_SOURCE.config, "json");

  return (
    <main className="mx-auto w-full max-w-6xl px-5 sm:px-8">
      <PageHero
        eyebrow="MCP server · Agent Skill · CLI"
        title={
          <>
            Add pqe to <span className="italic">your AI.</span>
          </>
        }
        lede="Your coding assistant already reads your code. Give it pqe and it can find quantum-vulnerable cryptography, explain the risk, and write the fix — with the same rules as our scanner."
      />

      <Reveal delay={0.2} className="sheet mb-8 flex flex-col gap-4 rounded-3xl p-5 sm:flex-row sm:items-center sm:p-6">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[12px] tracking-[0.12em] text-ink/55 uppercase">Fastest way · works in any MCP client</p>
          <p className="mt-1.5 text-[15px] leading-relaxed text-ink/80">
            Add this URL as a connector or remote MCP server. Nothing to install, no account, no key.
          </p>
        </div>
        <div className="min-w-0 sm:w-[min(100%,30rem)]">
          <CommandLine command={REMOTE_MCP_URL} />
        </div>
      </Reveal>

      <Reveal delay={0.3}>
        <InstallTabs clients={CLIENTS} highlighted={highlighted} />
      </Reveal>

      <section aria-labelledby="tools-h" className="mt-24 grid gap-10 lg:grid-cols-[1fr_1.3fr]">
        <Reveal inView>
          <Wrench className="size-7 text-ink" />
          <h2 id="tools-h" className="display mt-4 text-[clamp(2.2rem,5vw,3.2rem)] text-ink">
            What your AI <span className="italic">gets</span>
          </h2>
          <p className="mt-3 max-w-md text-[16px] leading-relaxed text-ink/75">
            The hosted server at <span className="font-mono text-[14px] break-all">{REMOTE_MCP_URL}</span> works in any app, with
            nothing to install. The local server runs on your machine and can also read whole folders.</p>
          <div className="mt-5 flex flex-wrap gap-2 text-[12.5px]">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-mint px-3 py-1 font-mono text-mint-ink">
              <Laptop className="size-3.5" /> local
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-qubit-soft px-3 py-1 font-mono text-qubit">
              <Cloud className="size-3.5" /> local + hosted
            </span>
          </div>
        </Reveal>
        <Reveal inView delay={0.08}>
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {tools.map((t) => (
              <li key={t.name} className="sheet rounded-2xl p-4">
                <div className="flex items-center justify-between gap-2">
                  <code className="font-mono text-[13.5px] text-ink">{t.name}</code>
                  <span
                    aria-label={t.localOnly ? "Local only" : "Local and hosted"}
                    className={cn("grid size-6 place-items-center rounded-full", t.localOnly ? "bg-mint text-mint-ink" : "bg-qubit-soft text-qubit")}
                  >
                    {t.localOnly ? <Laptop className="size-3.5" /> : <Cloud className="size-3.5" />}
                  </span>
                </div>
                <p className="mt-1.5 text-[13.5px] leading-snug text-ink/70">{t.description}</p>
              </li>
            ))}
          </ul>
        </Reveal>
      </section>

      <section aria-labelledby="prompts-h" className="mt-24">
        <Reveal inView>
          <MessageSquareText className="size-7 text-ink" />
          <h2 id="prompts-h" className="display mt-4 text-[clamp(2.2rem,5vw,3.2rem)] text-ink">
            Then just <span className="italic">ask.</span>
          </h2>
        </Reveal>
        <ul className="mt-6 grid gap-3 md:grid-cols-2">
          {EXAMPLE_PROMPTS.map((p, i) => (
            <Reveal key={p} inView delay={i * 0.05}>
              <li className="group flex items-start gap-3 rounded-2xl rounded-bl-md bg-ink-2 px-5 py-4 text-paper dark:bg-paper-3 dark:text-ink">
                <p className="flex-1 text-[15.5px] leading-relaxed">“{p}”</p>
                <CopyButton text={p} label="Copy prompt" className="-mt-1 -mr-2 text-paper/60 hover:bg-white/10 dark:text-ink/60" />
              </li>
            </Reveal>
          ))}
        </ul>
      </section>

      {!npmLive && (
      <section id="source" aria-labelledby="source-h" className="mt-24 grid scroll-mt-24 grid-cols-1 gap-10 lg:grid-cols-[1fr_1.3fr]">
        <Reveal inView className="min-w-0">
          <GitBranch className="size-7 text-ink" />
          <h2 id="source-h" className="display mt-4 text-[clamp(2.2rem,5vw,3.2rem)] text-ink">
            Run it from <span className="italic">source</span>
          </h2>
          <p className="mt-3 max-w-md text-[16px] leading-relaxed text-ink/75">
            The hosted server needs no setup. To let your AI scan whole folders before the{" "}
            <code className="font-mono text-[14px]">pqe</code> package is on npm, build it from a clone (Node.js 20+) and add it
            with the commands here. This section disappears once the npm release is out.</p>
        </Reveal>
        <Reveal inView delay={0.08} className="grid min-w-0 grid-cols-1 gap-3">
          <CommandLine command={FROM_SOURCE.build} />
          <CommandLine command={FROM_SOURCE.claudeCode} />
          <figure className="min-w-0 overflow-hidden rounded-2xl border border-ink/12 bg-card">
            <figcaption className="flex items-center gap-2 border-b border-ink/10 bg-paper-2/60 py-1 pr-1.5 pl-4">
              <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-ink/70">mcpServers config (Claude Desktop, Cursor, Gemini…)</span>
              <CopyButton text={FROM_SOURCE.config} label="Copy" showLabel className="text-ink/70 hover:bg-paper-3/70" />
            </figcaption>
            <div className="codeframe" dangerouslySetInnerHTML={{ __html: fromSourceConfig }} />
          </figure>
          <p className="text-[13.5px] text-ink/65">Replace the path with where you cloned the repo. Learn articles are bundled into dist/learn by the build.</p>
        </Reveal>
      </section>
      )}

      <section aria-labelledby="deploy-h" className="mt-24 mb-8">
        <Reveal inView className="sheet flex flex-col gap-5 rounded-3xl p-6 sm:flex-row sm:items-center sm:p-8">
          <Rocket className="size-7 shrink-0 text-ink" />
          <div className="flex-1">
            <h2 id="deploy-h" className="display text-[clamp(1.8rem,4vw,2.4rem)] text-ink">
              Deploy <span className="italic">your own</span>
            </h2>
            <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink/75">
              This website, including the hosted MCP server, is open source. Deploy a copy to Vercel (root directory{" "}
              <code className="font-mono text-[13.5px]">apps/web</code>) and your server lives at{" "}
              <code className="font-mono text-[13.5px]">https://&lt;your-domain&gt;/api/mcp</code>. Settings are in the{" "}
              <a className="underline underline-offset-4" href={`${GITHUB_URL}#deploy-the-website-to-vercel`} target="_blank" rel="noreferrer">
                README
              </a>
              .
            </p>
          </div>
          <a
            href={VERCEL_DEPLOY_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full bg-ink-2 px-5 py-2.5 text-[14.5px] text-paper hover:opacity-90 sm:self-center dark:bg-paper-3 dark:text-ink"
          >
            Deploy to Vercel <ArrowUpRight className="size-4" />
          </a>
        </Reveal>
      </section>
    </main>
  );
}
