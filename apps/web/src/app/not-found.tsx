import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Reveal } from "@/components/motion/primitives";

export default function NotFound() {
  return (
    <main className="relative flex flex-1 flex-col items-center justify-center px-6 py-24 text-center">
      <div aria-hidden className="lattice pointer-events-none absolute inset-0 opacity-70" />
      <Reveal className="relative">
        <p className="inline-block rounded-full bg-mint px-3.5 py-1.5 font-mono text-[13px] text-mint-ink">404</p>
        <h1 className="display mt-6 text-[clamp(3.5rem,14vw,7.5rem)] text-ink">
          Not <span className="italic">found</span>
        </h1>
        <p className="mx-auto mt-5 max-w-sm text-[17px] text-ink/75 text-balance">
          This page is in superposition: it both exists and doesn&apos;t. We checked. It doesn&apos;t.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-2">
          <Link href="/" className="inline-flex h-12 items-center gap-2 rounded-xl bg-ink-2 px-5 text-[15px] text-paper transition-transform active:scale-95">
            Go home <ArrowRight className="size-4" />
          </Link>
          <Link href="/learn" className="inline-flex h-12 items-center rounded-xl border border-ink/15 bg-card px-5 text-[15px] text-ink transition-colors hover:bg-paper-2">
            Start learning
          </Link>
        </div>
      </Reveal>
    </main>
  );
}
