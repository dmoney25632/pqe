import type { Metadata } from "next";
import { DomainForm } from "@/components/check/domain-form";
import { Reveal } from "@/components/motion/primitives";
import { PageHero } from "@/components/page-hero";
import { GRADE } from "@/lib/risk";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Is your website quantum-ready?",
  description:
    "Check whether any website uses post-quantum key exchange (X25519MLKEM768) to protect visitors against harvest-now-decrypt-later attacks. Free, instant, no sign-up.",
  alternates: { canonical: "/check" },
};

const GRADES = [
  ["A", "Post-quantum key exchange by default, TLS 1.3, old TLS switched off, healthy certificate."],
  ["B", "Post-quantum key exchange, with something left to tidy up, like old TLS versions still on."],
  ["C", "A well-run TLS 1.3 site, but no post-quantum key exchange yet."],
  ["D", "Real gaps: no TLS 1.3, or an untrusted or expired certificate."],
  ["F", "Only old TLS, or a seriously broken setup."],
] as const;

export default function CheckPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-5 sm:px-8">
      <PageHero
        eyebrow="Website checker"
        title={
          <>
            Is your website <span className="italic">quantum-ready?</span>
          </>
        }
        lede="We connect to the site like a modern browser and see whether it agrees to a post-quantum key exchange. If it does, what visitors send today can't be decrypted later by a quantum computer."
      />
      <Reveal delay={0.3}>
        <DomainForm autoFocus />
      </Reveal>

      <Reveal inView className="mt-16 grid gap-6 sm:grid-cols-2">
        <section className="sheet rounded-3xl p-6">
          <h2 className="display text-[1.9rem] text-ink">
            What we <span className="italic">check</span>
          </h2>
          <ul className="mt-3 space-y-2.5 text-[15px] leading-relaxed text-ink/80">
            <li>
              <b className="font-medium text-ink">Post-quantum key exchange.</b> Does the server accept{" "}
              <code className="font-mono text-[13px]">X25519MLKEM768</code>, the hybrid that Chrome, Firefox and Safari use?
            </li>
            <li>
              <b className="font-medium text-ink">TLS version.</b> TLS 1.3 is required for post-quantum key exchange. TLS 1.0 and 1.1 should be off.
            </li>
            <li>
              <b className="font-medium text-ink">Certificate.</b> Its key type, size, signature and expiry.
            </li>
          </ul>
        </section>
        <section className="sheet rounded-3xl p-6">
          <h2 className="display text-[1.9rem] text-ink">
            What the grade <span className="italic">means</span>
          </h2>
          <ul className="mt-3 space-y-2">
            {GRADES.map(([g, text]) => (
              <li key={g} className="flex items-start gap-3">
                <span className={cn("display grid size-8 shrink-0 place-items-center rounded-lg text-[1.3rem]", GRADE[g].className)}>{g}</span>
                <span className="pt-1 text-[14px] leading-snug text-ink/80">{text}</span>
              </li>
            ))}
          </ul>
        </section>
      </Reveal>
      <Reveal inView>
        <p className="mt-8 text-center font-mono text-[12px] leading-relaxed text-ink/55">
          We only look at public TLS handshakes. Checks are cached for 10 minutes and never tied to you.
          <br />
          Private and internal addresses are blocked.
        </p>
      </Reveal>
    </main>
  );
}
