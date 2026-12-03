"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";

export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const next = resolvedTheme === "dark" ? "light" : "dark";

  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label="Toggle dark mode"
      title="Toggle dark mode"
      className={cn(
        "grid size-11 place-items-center rounded-lg border border-ink/20 bg-paper/70 text-ink backdrop-blur-md transition-all hover:bg-paper-2 active:scale-90",
        className,
      )}
    >
      {/* Both icons render; CSS picks one so there's no hydration flash. */}
      <Sun className="hidden size-[18px] dark:block" />
      <Moon className="size-[18px] dark:hidden" />
    </button>
  );
}
