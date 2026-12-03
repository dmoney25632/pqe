import type { QuantumRisk, Severity } from "@pqe/core";
import { RISK, SEVERITY } from "@/lib/risk";
import { cn } from "@/lib/utils";

export function RiskBadge({ risk, className, long = false }: { risk: QuantumRisk; className?: string; long?: boolean }) {
  const r = RISK[risk];
  return (
    <span
      title={r.description}
      className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] leading-none font-medium whitespace-nowrap", r.className, className)}
    >
      <span aria-hidden className={cn("size-1.5 rounded-full", r.dot, risk === "pq-safe" && "rotate-45 rounded-[1px]")} />
      {long ? r.label : r.short}
    </span>
  );
}

export function SeverityBadge({ severity, className }: { severity: Severity; className?: string }) {
  const s = SEVERITY[severity];
  return (
    <span className={cn("inline-flex items-center rounded-md px-2 py-0.5 font-mono text-[11px] tracking-wide uppercase", s.className, className)}>
      {s.label}
    </span>
  );
}
