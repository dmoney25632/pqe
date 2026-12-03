import { ALGORITHMS } from "@pqe/core/knowledge";
import { ArrowRight, FolderGit2, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { CommandLine } from "@/components/copy-button";
import { Reveal } from "@/components/motion/primitives";
import { PageHero } from "@/components/page-hero";
import { ScanTool } from "@/components/scan/scan-tool";
import { guideFixes } from "./guide-fixes";

export const metadata: Metadata = {
  title: "Scan code for quantum-vulnerable crypto",
  description:
    "Paste code and find RSA, elliptic-curve, Diffie-Hellman and other quantum-vulnerable cryptography, with plain-English fixes. Processed in memory, never stored.",
  alternates: { canonical: "/scan" },
};

export default function ScanPage() {
  const names = Object.fromEntries(ALGORITHMS.map((a) => [a.id, a.name]));
  return (
    <main className="mx-auto w-full max-w-6xl px-5 sm:px-8">
      <PageHero
        eyebrow="Code scanner"
        title={
          <>
            Paste code. <span className="italic">See what breaks.</span>
          </>
        }
        lede="pqe finds RSA, elliptic curves, Diffie-Hellman, weak hashes and legacy TLS settings, explains why each matters, and tells you what to use instead."
      />
      <Reveal delay={0.3}>
        <ScanTool knownAlgorithms={names} guides={guideFixes()} />
      </Reveal>

      <section aria-labelledby="repo-h" className="mt-20">
        <Reveal inView className="relative overflow-hidden rounded-[2rem] border border-ink/10 bg-paper-2/70 p-7 sm:p-10">
          <div aria-hidden className="lattice-soft pointer-events-none absolute inset-0 opacity-60 [mask-image:linear-gradient(to_left,black,transparent_70%)]" />
          <div className="relative grid gap-8 lg:grid-cols-2 lg:items-center [&>*]:min-w-0">
            <div>
              <FolderGit2 className="size-7 text-ink" />
              <h2 id="repo-h" className="display mt-4 text-[clamp(2.2rem,5vw,3.2rem)] text-ink">
                Got a whole repo? <span className="italic">Run it locally.</span>
              </h2>
              <p className="mt-3 max-w-lg text-[16px] leading-relaxed text-ink/75">
                The CLI scans every file, respects your{" "}
                <span className="rounded bg-paper-3/60 px-1 py-0.5 font-mono text-[14px] text-ink">.gitignore</span> file, and never
                sends code anywhere. Export a CycloneDX crypto bill of materials, SARIF for GitHub, or a Markdown report.
              </p>
            </div>
            <div className="space-y-3">
              <CommandLine command="npx -y pqe-cli scan ." />
              <CommandLine command="npx -y pqe-cli scan . --details" />
              <p className="px-1 text-[13.5px] text-ink/60">
                The first gives a grade and the top issues; the second lists every finding.{" "}
                <Link href="/start#developer" className="underline decoration-ink/30 underline-offset-4 hover:text-ink">
                  Step-by-step guide
                </Link>
              </p>
              <Link
                href="/install"
                className="group flex items-center gap-3 rounded-2xl border border-ink/10 bg-card p-4 transition-all hover:-translate-y-0.5"
              >
                <Sparkles className="size-5 text-qubit" />
                <span className="flex-1 text-[15px] text-ink">
                  Or let your AI do it: <span className="text-ink/65">add the pqe MCP server and ask it to fix what it finds.</span>
                </span>
                <ArrowRight className="size-4 text-ink/50 transition-transform group-hover:translate-x-1" />
              </Link>
            </div>
          </div>
        </Reveal>
      </section>
    </main>
  );
}
