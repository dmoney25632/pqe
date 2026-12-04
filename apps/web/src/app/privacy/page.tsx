import type { Metadata } from "next";
import { PageHero } from "@/components/page-hero";
import { GITHUB_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy",
  description: "pqe has no accounts, no tracking cookies and no profiles. Here is exactly what happens to the data you send, and the anonymous counts we keep.",
  alternates: { canonical: "/privacy" },
};

const ITEMS = [
  ["No accounts, no cookies, no profiles", "No advertising pixels, no tracking cookies, no profiles. The only thing stored in your browser is your light/dark preference."],
  ["Anonymous visit counts", "We count page views with Vercel Web Analytics, which uses no cookies and can't follow you across sites or days. We see totals: pages, the site you came from, country, and device type, browser and OS. Not who you are."],
  ["Anonymous usage counts", "Each day we count website checks, code scans and MCP tool calls, with one label each: whether a checked site uses post-quantum encryption and its grade, the file type and grade of a scan, and which AI app connected. Never the domain you checked, the code you pasted, or your IP address."],
  ["Feedback you choose to send", "If you answer “Was this helpful?”, we keep your answer, the grade on screen, and any note or contact you type, with the time. Nothing else about you. Leave the contact empty to stay anonymous; ask us to delete it on GitHub."],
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
