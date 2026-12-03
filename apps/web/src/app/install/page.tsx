import { Cloud, Laptop, MessageSquareText, Wrench } from "lucide-react";
import type { Metadata } from "next";
import { CopyButton } from "@/components/copy-button";
import { InstallTabs } from "@/components/install/install-tabs";
import { Reveal } from "@/components/motion/primitives";
import { PageHero } from "@/components/page-hero";
import { highlight } from "@/lib/highlight";
import { CLIENTS, EXAMPLE_PROMPTS } from "@/lib/install";
import { getToolList } from "@/lib/mcp-tools";
import { REMOTE_MCP_URL } from "@/lib/site";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Add pqe to your AI",
  description:
    "Give Claude, Cursor, VS Code, Windsurf, Codex, Gemini or ChatGPT the tools to find quantum-vulnerable cryptography and fix it. One command or one click.",
  alternates: { canonical: "/install" },
};

export default async function InstallPage() {
  const highlighted: Record<string, string> = {};
  await Promise.all(
    CLIENTS.flatMap((c) =>
      c.blocks.map(async (b, i) => {
        if (b.kind === "file") highlighted[`${c.id}:${i}`] = await highlight(b.code, b.lang);
      }),
    ),
  );
  const tools = await getToolList();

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
            The local server runs on your machine with <code className="font-mono text-[14px]">npx</code> and can read your project. The
            hosted server at <span className="font-mono text-[14px] break-all">{REMOTE_MCP_URL}</span> works anywhere, without file
            access.
          </p>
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
    </main>
  );
}
