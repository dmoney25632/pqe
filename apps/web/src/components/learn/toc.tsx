"use client";

import { useEffect, useState } from "react";
import type { TocItem } from "@/lib/learn";
import { cn } from "@/lib/utils";

/** Sticky "On this page" list that highlights the section you're reading. */
export function Toc({ items }: { items: TocItem[] }) {
  const [active, setActive] = useState<string | null>(items[0]?.id ?? null);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      let current = items[0]?.id ?? null;
      for (const i of items) {
        const el = document.getElementById(i.id);
        if (el && el.getBoundingClientRect().top < 140) current = i.id;
      }
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [items]);

  return (
    <nav aria-label="On this page">
      <p className="font-mono text-[11px] tracking-[0.12em] text-ink/50 uppercase">On this page</p>
      <ul className="mt-3 space-y-0.5 border-l border-ink/12">
        {items.map((i) => (
          <li key={i.id}>
            <a
              href={`#${i.id}`}
              aria-current={active === i.id ? "location" : undefined}
              className={cn(
                "-ml-px block border-l py-1.5 text-[13.5px] leading-snug transition-colors",
                i.depth === 3 ? "pl-7" : "pl-4",
                active === i.id ? "border-ink text-ink" : "border-transparent text-ink/55 hover:text-ink",
              )}
            >
              {i.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
