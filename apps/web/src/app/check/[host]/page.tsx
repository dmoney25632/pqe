import type { Metadata } from "next";
import Link from "next/link";
import { CheckRunner } from "@/components/check/check-runner";
import { DomainForm } from "@/components/check/domain-form";
import { Reveal } from "@/components/motion/primitives";
import { parseHostInput } from "@/lib/host";
import { highlight } from "@/lib/highlight";
import { checkNextSteps } from "@/lib/next-steps";
import { SERVER_FIXES } from "@/lib/server-fixes";

type Props = { params: Promise<{ host: string }>; searchParams: Promise<{ port?: string }> };

/** Highlight the copy-paste server fixes once per request (Shiki is cached). */
async function highlightFixes(): Promise<Record<string, string>> {
  const entries = await Promise.all(
    SERVER_FIXES.filter((f) => f.lang !== "text").map(async (f) => [f.id, await highlight(f.code, f.lang)] as const),
  );
  return Object.fromEntries(entries);
}

function parse(raw: string) {
  return parseHostInput(decodeURIComponent(raw));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { host } = await params;
  const parsed = parse(host);
  if ("error" in parsed) return { title: "Website check", robots: { index: false } };
  return {
    title: `Is ${parsed.host} quantum-ready?`,
    description: `Post-quantum readiness check for ${parsed.host}: key exchange, TLS version and certificate, explained in plain English.`,
    alternates: { canonical: `/check/${parsed.host}` },
    robots: { index: false, follow: true },
  };
}

export default async function HostCheckPage({ params, searchParams }: Props) {
  const [{ host }, sp] = await Promise.all([params, searchParams]);
  const parsed = parse(host);
  const fixesHtml = "error" in parsed ? {} : await highlightFixes();
  const portNum = Number(sp.port);
  const port = Number.isInteger(portNum) && portNum > 0 && portNum < 65536 ? portNum : undefined;

  return (
    <main className="mx-auto w-full max-w-4xl px-5 pt-6 sm:px-8 sm:pt-10">
      <Reveal className="mb-6 flex items-center justify-between gap-3">
        <Link href="/check" className="font-mono text-[13px] text-ink/60 underline-offset-4 hover:text-ink hover:underline">
          ← Check another site
        </Link>
      </Reveal>
      {"error" in parsed ? (
        <div role="alert" className="sheet rounded-3xl p-6 sm:p-9">
          <h1 className="display text-[clamp(2rem,6vw,3rem)] text-ink">That address doesn&apos;t look right</h1>
          <p className="mt-3 text-[16px] text-ink/75">{parsed.error}</p>
          <div className="mt-6">
            <DomainForm size="md" />
          </div>
        </div>
      ) : (
        <>
          <h1 className="sr-only">Post-quantum check for {parsed.host}</h1>
          <CheckRunner host={parsed.host} port={port ?? parsed.port} nextSteps={checkNextSteps()} fixesHtml={fixesHtml} />
        </>
      )}
    </main>
  );
}
