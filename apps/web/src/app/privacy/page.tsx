import type { Metadata } from "next";
import { PageHero } from "@/components/page-hero";
import { GITHUB_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy",
  description: "pqe has no accounts, no tracking and no cookies. Here is exactly what happens to the data you send.",
  alternates: { canonical: "/privacy" },
};

const ITEMS = [
  ["No accounts, no cookies, no tracking", "We don't use analytics scripts, advertising pixels or tracking cookies. The only thing stored in your browser is your light/dark preference."],
  ["Website checks", "When you check a site, our server opens a TLS connection to it. The result is cached in memory for up to 10 minutes so repeat checks are instant, then forgotten. It's not linked to you. We refuse private, local and internal addresses."],
  ["Pasted code", "Code you paste into the scanner is processed in memory, in a single request, and discarded as soon as the response is sent. It is never written to disk, logged or used for anything else. Even so, don't paste secrets or private keys."],
  ["Hosted MCP server", "The remote MCP server at /api/mcp works the same way: each request is handled by a fresh, stateless server and nothing is kept."],
  ["Rate limiting", "To stop abuse we keep a short-lived, in-memory count of requests per hashed IP address. The hash can't be turned back into your IP and disappears within minutes."],
  ["Hosting", "The site runs on Vercel, which keeps standard server logs (such as IP address and request path) for a short time for security and reliability."],
  ["The CLI and local MCP server", "Run entirely on your machine. Your code never leaves it."],
] as const;

export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-5 sm:px-8">
      <PageHero
        eyebrow="Privacy"
        title={
          <>
            Nothing to <span className="italic">harvest.</span>
          </>
        }
        lede="A tool about protecting data should collect as little as possible. So we collect almost nothing."
      />
      <dl className="space-y-3">
        {ITEMS.map(([t, d]) => (
          <div key={t} className="sheet rounded-2xl p-5 sm:p-6">
            <dt className="text-[16px] font-medium text-ink">{t}</dt>
            <dd className="mt-1.5 text-[15px] leading-relaxed text-ink/75">{d}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-8 text-[14px] text-ink/65">
        Everything here is open source, so you can verify it:{" "}
        <a href={GITHUB_URL} className="underline underline-offset-4 hover:text-ink">
          {GITHUB_URL.replace("https://", "")}
        </a>
        .
      </p>
    </main>
  );
}
