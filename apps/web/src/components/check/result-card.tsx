import type { DomainCheckResult } from "@pqe/core";
import { AlertTriangle, ArrowUpRight, CheckCircle2, Info, KeyRound, ShieldCheck, ShieldX, XCircle } from "lucide-react";
import Link from "next/link";
import { FeedbackPrompt } from "@/components/feedback-prompt";
import { pqStatus } from "@/lib/pq-status";
import { GRADE } from "@/lib/risk";
import { cn } from "@/lib/utils";
import { ServerFixes, VisitorBox } from "./server-fixes";

export type NextStep = { href: string; title: string; description: string };

const NOTE_ICON = {
  good: { Icon: CheckCircle2, className: "text-risk-pq", label: "Good" },
  warn: { Icon: AlertTriangle, className: "text-risk-weak", label: "Warning" },
  bad: { Icon: XCircle, className: "text-risk-broken", label: "Problem" },
  info: { Icon: Info, className: "text-risk-safe", label: "Info" },
} as const;

export function ResultCard({
  r,
  cached,
  nextSteps,
  fixesHtml,
}: {
  r: DomainCheckResult;
  cached?: boolean;
  nextSteps: NextStep[];
  /** Pre-highlighted server-fix snippets, keyed by fix id. */
  fixesHtml?: Record<string, string>;
}) {
  const g = GRADE[r.grade];
  const pq = pqStatus(r);
  const pqYes = pq === "yes";
  const cert = r.certificate;
  const certLabel = cert
    ? cert.curve
      ? `${cert.keyType === "EC" ? "ECDSA" : cert.keyType} ${cert.curve}`
      : [cert.keyType, cert.keyBits ? `${cert.keyBits}-bit` : null].filter(Boolean).join(" ")
    : "—";

  return (
    <article aria-labelledby="result-host" className="space-y-4">
      <div className="sheet relative overflow-hidden rounded-3xl">
        <div aria-hidden className="lattice-soft pointer-events-none absolute inset-0 opacity-50" />
        <div className="relative grid gap-6 p-6 sm:grid-cols-[auto_1fr] sm:items-center sm:gap-9 sm:p-9">
          <div className="flex items-center gap-5 sm:flex-col sm:gap-3">
            <div
              className={cn(
                "display grid size-28 place-items-center rounded-[2rem] text-[5rem] ring-8 sm:size-36 sm:text-[6.5rem]",
                g.className,
                g.ring,
              )}
              role="img"
              aria-label={`Grade ${r.grade}`}
            >
              <span className="-mt-2">{r.grade}</span>
            </div>
            <div className="sm:text-center">
              <p className="font-mono text-[12px] tracking-wide text-ink/55 uppercase">Score {r.score}/100</p>
              <p className="mt-0.5 text-[15px] text-ink">{g.word}</p>
            </div>
          </div>
          <div className="min-w-0">
            <p className="font-mono text-[12px] tracking-[0.12em] text-ink/55 uppercase">Post-quantum check</p>
            <h2 id="result-host" className="display mt-2 text-[clamp(2.2rem,7vw,3.6rem)] break-words text-ink">
              {r.host}
              {r.port !== 443 && <span className="text-ink/45">:{r.port}</span>}
            </h2>
            <p className="mt-3 max-w-xl text-[16px] leading-relaxed text-ink/80 text-pretty">{r.headline}</p>
          </div>
        </div>

        {/* Hero fact */}
        <div
          className={cn(
            "relative flex items-center gap-4 border-t border-ink/10 px-6 py-5 sm:px-9",
            pqYes ? "bg-risk-pq-bg/70" : pq === "partial" ? "bg-risk-weak-bg/60" : "bg-risk-broken-bg/60",
          )}
        >
          <div className={cn("grid size-12 shrink-0 place-items-center rounded-2xl bg-card", pqYes ? "text-risk-pq" : pq === "partial" ? "text-risk-weak" : "text-risk-broken")}>
            {pqYes ? <ShieldCheck className="size-6" /> : <ShieldX className="size-6" />}
          </div>
          <div className="min-w-0">
            <p className="text-[13px] text-ink/70">Post-quantum key exchange</p>
            <p className={cn("display text-[2.2rem] leading-none", pqYes ? "text-risk-pq" : pq === "partial" ? "text-risk-weak" : "text-risk-broken")}>
              {pqYes ? "Yes" : pq === "partial" ? <>Partly<span className="italic">, not by default</span></> : <>No<span className="italic">, not yet</span></>}
            </p>
          </div>
          <p className="ml-auto hidden max-w-xs text-right text-[13px] leading-snug text-ink/70 md:block">
            {pqYes
              ? "Traffic to this site is protected against “harvest now, decrypt later”."
              : pq === "partial"
                ? "The server supports it, but picks a classical key exchange when browsers offer both."
                : "Traffic recorded today could be decrypted by a future quantum computer."}
          </p>
        </div>
      </div>

      {/* Facts */}
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Fact label="Key exchange" value={r.pq.negotiatedGroup ?? (r.pq.x25519mlkem768 ? "X25519MLKEM768" : "Classical only")} mono />
        <Fact
          label="TLS version"
          value={r.tls.version ?? "Unknown"}
          sub={r.tls.acceptsLegacyTls ? "Still accepts TLS 1.0/1.1" : r.tls.supportsTls13 ? "TLS 1.3 supported" : "No TLS 1.3"}
          tone={r.tls.acceptsLegacyTls || !r.tls.supportsTls13 ? "warn" : undefined}
        />
        <Fact label="Certificate key" value={certLabel} sub={cert?.signatureAlgorithm} mono />
        <Fact
          label="Certificate expires"
          value={cert ? `${cert.daysRemaining} days` : "—"}
          sub={cert ? new Date(cert.validTo).toLocaleDateString("en", { dateStyle: "medium" }) : undefined}
          tone={cert && cert.daysRemaining < 14 ? "warn" : undefined}
        />
      </dl>

      {r.notes.length > 0 && (
        <section aria-labelledby="notes-h" className="sheet rounded-3xl p-6 sm:p-8">
          <h3 id="notes-h" className="display text-[2rem] text-ink">
            What we <span className="italic">found</span>
          </h3>
          <ul className="mt-4 divide-y divide-ink/10">
            {r.notes.map((n, i) => {
              const { Icon, className, label } = NOTE_ICON[n.level];
              return (
                <li key={i} className="flex gap-3.5 py-4 first:pt-2 last:pb-0">
                  <Icon aria-label={label} className={cn("mt-0.5 size-5 shrink-0", className)} />
                  <div>
                    <p className="text-[15.5px] font-medium text-ink">{n.title}</p>
                    <p className="mt-1 text-[14.5px] leading-relaxed text-ink/75">{n.detail}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <ServerFixes host={r.host} port={r.port} pq={pq} legacyTls={!!r.tls.acceptsLegacyTls} highlighted={fixesHtml} />

      <VisitorBox host={r.host} pq={pq} path={`/check/${encodeURIComponent(r.host)}${r.port !== 443 ? `?port=${r.port}` : ""}`} />

      {nextSteps.length > 0 && (
        <section aria-labelledby="next-h" className="rounded-3xl border border-ink/10 bg-paper-2/60 p-6 sm:p-8">
          <h3 id="next-h" className="display text-[2rem] text-ink">
            What to do <span className="italic">next</span>
          </h3>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {nextSteps.map((s) => (
              <Link
                key={s.href}
                href={s.href}
                className="group flex items-start gap-3 rounded-2xl border border-ink/10 bg-card p-4 transition-all hover:-translate-y-0.5 hover:shadow-[0_12px_30px_-18px_rgb(40_30_20/0.4)]"
              >
                <KeyRound className="mt-0.5 size-4 shrink-0 text-qubit" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium text-ink">{s.title}</span>
                  <span className="mt-0.5 block text-[13.5px] leading-snug text-ink/65">{s.description}</span>
                </span>
                <ArrowUpRight className="size-4 shrink-0 text-ink/40 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </Link>
            ))}
          </div>
        </section>
      )}

      <FeedbackPrompt page="check" grade={r.grade} />

      <p className="px-2 font-mono text-[11.5px] text-ink/50">
        Checked {new Date(r.checkedAt).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" })}
        {cached ? " · from cache (results are kept for 10 minutes)" : ""}. A check looks at the public TLS handshake only; it
        isn&apos;t a full security audit.
      </p>
    </article>
  );
}

function Fact({ label, value, sub, mono, tone }: { label: string; value: string; sub?: string; mono?: boolean; tone?: "warn" }) {
  return (
    <div className="sheet min-w-0 rounded-2xl p-4">
      <dt className="font-mono text-[11px] tracking-[0.1em] text-ink/55 uppercase">{label}</dt>
      <dd className={cn("mt-1.5 text-[15.5px] break-words text-ink", mono && "font-mono text-[14px]")}>{value}</dd>
      {sub && <dd className={cn("mt-1 text-[12.5px] break-words text-ink/60", tone === "warn" && "text-risk-weak")}>{sub}</dd>}
    </div>
  );
}
