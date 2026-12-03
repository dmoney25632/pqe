import Link from "next/link";
import { cn } from "@/lib/utils";

/** A slanted 3×3 lattice of points with one lit point: the pqe mark. */
export function LatticeMark({ className }: { className?: string }) {
  const pts: [number, number][] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) pts.push([5 + c * 7 + r * 2.4, 5.5 + r * 6.5]);
  return (
    <svg viewBox="0 0 28 24" aria-hidden className={cn("size-5", className)}>
      {pts.map(([x, y], i) =>
        i === 5 ? (
          <circle key={i} cx={x} cy={y} r="2.6" className="fill-qubit" />
        ) : (
          <circle key={i} cx={x} cy={y} r="1.55" className="fill-current opacity-55" />
        ),
      )}
    </svg>
  );
}

/** Split-pill wordmark: lattice mark | "pq·e" in the display serif. */
export function Logo({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      aria-label="pqe home"
      className={cn(
        "group inline-flex h-11 items-stretch overflow-hidden rounded-full border border-ink/15 bg-paper-2 text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.6)] transition-transform active:scale-95 dark:shadow-none",
        className,
      )}
    >
      <span className="flex items-center pr-2 pl-3.5 transition-colors group-hover:bg-mint">
        <LatticeMark className="transition-transform duration-500 group-hover:rotate-[-8deg]" />
      </span>
      <span className="display flex items-center border-l border-ink/15 bg-paper-3/70 pr-4 pl-2.5 text-[1.55rem] leading-none">
        pq<span className="italic">e</span>
      </span>
    </Link>
  );
}
