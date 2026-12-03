"use client";

import type { Algorithm, Primitive, QuantumRisk } from "@pqe/core";
import { ArrowUpRight, Search, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useDeferredValue, useMemo, useState } from "react";
import { RiskBadge } from "@/components/risk-badge";
import { PRIMITIVE_LABEL, RISK, RISK_ORDER } from "@/lib/risk";
import { cn } from "@/lib/utils";

export type AlgoRow = Pick<Algorithm, "id" | "name" | "family" | "primitive" | "quantumRisk" | "summary" | "classicalBits" | "quantumBits" | "standards"> & {
  replacementNames: string[];
};

export function AlgorithmTable({ rows }: { rows: AlgoRow[] }) {
  const [q, setQ] = useState("");
  const [risk, setRisk] = useState<QuantumRisk | null>(null);
  const [prim, setPrim] = useState<Primitive | null>(null);
  const dq = useDeferredValue(q);

  const primitives = useMemo(() => [...new Set(rows.map((r) => r.primitive))], [rows]);
  const counts = useMemo(() => {
    const c = {} as Record<QuantumRisk, number>;
    for (const r of rows) c[r.quantumRisk] = (c[r.quantumRisk] ?? 0) + 1;
    return c;
  }, [rows]);

  const filtered = useMemo(() => {
    const needle = dq.trim().toLowerCase();
    return rows
      .filter((r) => (!risk || r.quantumRisk === risk) && (!prim || r.primitive === prim))
      .filter(
        (r) =>
          !needle ||
          [r.id, r.name, r.family, r.summary, ...r.standards].some((s) => s.toLowerCase().includes(needle)),
      )
      .sort((a, b) => RISK_ORDER.indexOf(a.quantumRisk) - RISK_ORDER.indexOf(b.quantumRisk) || a.name.localeCompare(b.name));
  }, [rows, dq, risk, prim]);

  return (
    <div>
      <div className="sheet z-20 rounded-2xl p-2.5 sm:p-3 md:sticky md:top-[5.25rem]">
        <div className="flex items-center gap-2 rounded-xl bg-paper-2/70 px-3">
          <Search aria-hidden className="size-4 text-ink/50" />
          <label htmlFor="algo-q" className="sr-only">
            Search algorithms
          </label>
          <input
            id="algo-q"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search RSA, ML-KEM, SHA-256, FIPS 203…"
            className="h-11 min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink/40 [&::-webkit-search-cancel-button]:hidden"
          />
          {q && (
            <button type="button" onClick={() => setQ("")} aria-label="Clear search" className="grid size-7 place-items-center rounded-md text-ink/55 hover:bg-paper-3">
              <X className="size-4" />
            </button>
          )}
        </div>
        <div role="group" aria-label="Filter by quantum risk" className="mt-2.5 flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          <Chip active={!risk} onClick={() => setRisk(null)}>
            All <span className="opacity-55">{rows.length}</span>
          </Chip>
          {RISK_ORDER.filter((r) => counts[r]).map((r) => (
            <Chip key={r} active={risk === r} onClick={() => setRisk(risk === r ? null : r)}>
              <span aria-hidden className={cn("size-2 rounded-full", RISK[r].dot)} />
              {RISK[r].short} <span className="opacity-55">{counts[r]}</span>
            </Chip>
          ))}
        </div>
        <div role="group" aria-label="Filter by use" className="mt-1.5 flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {primitives.map((p) => (
            <Chip key={p} small active={prim === p} onClick={() => setPrim(prim === p ? null : p)}>
              {PRIMITIVE_LABEL[p]}
            </Chip>
          ))}
        </div>
      </div>

      <p role="status" className="mt-4 px-1 font-mono text-[12px] text-ink/55">
        {filtered.length} of {rows.length} algorithms
      </p>

      {/* Desktop: table */}
      <div className="mt-2 hidden overflow-hidden rounded-3xl border border-ink/10 bg-card md:block">
        <table className="w-full text-left text-[14px]">
          <thead className="bg-paper-2 font-mono text-[11px] tracking-[0.08em] text-ink/60 uppercase">
            <tr>
              <th scope="col" className="px-5 py-3 font-medium">Algorithm</th>
              <th scope="col" className="px-4 py-3 font-medium">Used for</th>
              <th scope="col" className="px-4 py-3 font-medium">Quantum risk</th>
              <th scope="col" className="px-4 py-3 font-medium">Move to</th>
              <th scope="col" className="px-4 py-3"><span className="sr-only">Open</span></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => (
              <tr key={r.id} className="group relative border-t border-ink/8 transition-colors hover:bg-paper-2/50">
                <td className="px-5 py-3.5">
                  <Link href={`/learn/algorithms/${r.id}`} className="font-medium text-ink after:absolute after:inset-0">
                    {r.name}
                  </Link>
                  <div className="text-[12.5px] text-ink/55">{r.family}</div>
                </td>
                <td className="px-4 py-3.5 text-ink/75">{PRIMITIVE_LABEL[r.primitive]}</td>
                <td className="px-4 py-3.5">
                  <RiskBadge risk={r.quantumRisk} />
                </td>
                <td className="px-4 py-3.5 text-[13px] text-ink/75">{r.replacementNames.slice(0, 2).join(", ") || "—"}</td>
                <td className="px-4 py-3.5 text-right">
                  <ArrowUpRight aria-hidden className="ml-auto size-4 text-ink/30 transition-all group-hover:text-ink" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile: cards */}
      <ul className="mt-2 space-y-2 md:hidden">
        <AnimatePresence initial={false}>
          {filtered.map((r) => (
            <motion.li key={r.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <Link href={`/learn/algorithms/${r.id}`} className="sheet block rounded-2xl p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-ink">{r.name}</p>
                    <p className="text-[12.5px] text-ink/55">
                      {PRIMITIVE_LABEL[r.primitive]} · {r.family}
                    </p>
                  </div>
                  <RiskBadge risk={r.quantumRisk} />
                </div>
                <p className="mt-2 line-clamp-2 text-[13.5px] leading-snug text-ink/70">{r.summary}</p>
              </Link>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>

      {filtered.length === 0 && (
        <div className="mt-4 rounded-3xl border border-dashed border-ink/20 p-10 text-center text-ink/65">
          No algorithms match. Try a different search or clear the filters.
        </div>
      )}
    </div>
  );
}

function Chip({ active, onClick, children, small }: { active: boolean; onClick: () => void; children: React.ReactNode; small?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border whitespace-nowrap transition-colors",
        small ? "px-2.5 py-1 text-[12.5px]" : "px-3 py-1.5 text-[13px]",
        active ? "border-transparent bg-ink-2 text-paper" : "border-ink/12 bg-card text-ink/75 hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}
