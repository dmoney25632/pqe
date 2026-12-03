import { ALGORITHMS, getAlgorithm } from "@pqe/core/knowledge";
import type { Metadata } from "next";
import Link from "next/link";
import { AlgorithmTable, type AlgoRow } from "@/components/learn/algorithm-table";
import { Reveal } from "@/components/motion/primitives";
import { PageHero } from "@/components/page-hero";
import { RiskBadge } from "@/components/risk-badge";
import { RISK, RISK_ORDER } from "@/lib/risk";

export const metadata: Metadata = {
  title: "Algorithm guide: what quantum computers break",
  description:
    "Every common cryptographic algorithm rated for quantum risk — RSA, ECDSA, ECDH, AES, SHA-2, ML-KEM, ML-DSA and more — with what to replace each one with.",
  alternates: { canonical: "/learn/algorithms" },
};

export default function AlgorithmsPage() {
  const rows: AlgoRow[] = ALGORITHMS.map((a) => ({
    id: a.id,
    name: a.name,
    family: a.family,
    primitive: a.primitive,
    quantumRisk: a.quantumRisk,
    summary: a.summary,
    classicalBits: a.classicalBits,
    quantumBits: a.quantumBits,
    standards: a.standards,
    replacementNames: a.replacements.map((id) => getAlgorithm(id)?.name ?? id),
  }));

  return (
    <main className="mx-auto w-full max-w-6xl px-5 sm:px-8">
      <PageHero
        eyebrow={
          <Link href="/learn" className="hover:underline">
            Learn · Algorithm guide
          </Link>
        }
        title={
          <>
            What quantum <span className="italic">breaks.</span>
          </>
        }
        lede="Not everything is doomed. Public-key cryptography (RSA, elliptic curves, Diffie-Hellman) falls to Shor's algorithm. Symmetric crypto and hashes mostly survive with bigger sizes. Here's every common algorithm, rated."
      />
      <Reveal delay={0.28}>
        <dl className="mb-8 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {RISK_ORDER.map((r) => (
            <div key={r} className="rounded-2xl border border-ink/10 bg-paper-2/50 p-4">
              <dt>
                <RiskBadge risk={r} />
              </dt>
              <dd className="mt-2 text-[13px] leading-snug text-ink/70">{RISK[r].description}</dd>
            </div>
          ))}
        </dl>
      </Reveal>
      <Reveal delay={0.34}>
        {rows.length ? (
          <AlgorithmTable rows={rows} />
        ) : (
          <div className="sheet rounded-3xl p-10 text-center text-ink/70">The algorithm guide is loading. Check back soon.</div>
        )}
      </Reveal>
    </main>
  );
}
