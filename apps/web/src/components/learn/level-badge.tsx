import type { LearnArticle } from "@pqe/core";
import { cn } from "@/lib/utils";

const LEVEL: Record<LearnArticle["level"], { label: string; bars: number }> = {
  beginner: { label: "Beginner", bars: 1 },
  intermediate: { label: "Intermediate", bars: 2 },
  advanced: { label: "Advanced", bars: 3 },
};

export function LevelBadge({ level, className }: { level: LearnArticle["level"]; className?: string }) {
  const l = LEVEL[level];
  return (
    <span className={cn("inline-flex items-center gap-1.5 font-mono text-[11.5px] text-ink/60", className)}>
      <span aria-hidden className="flex items-end gap-[2px]">
        {[1, 2, 3].map((b) => (
          <span key={b} className={cn("w-[3px] rounded-full", b <= l.bars ? "bg-ink/70" : "bg-ink/20")} style={{ height: 4 + b * 2.5 }} />
        ))}
      </span>
      {l.label}
    </span>
  );
}
