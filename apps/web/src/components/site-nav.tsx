"use client";

import { Menu, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { GitHubIcon } from "@/components/icons";
import { EASE_OUT } from "@/components/motion/primitives";
import { GITHUB_URL } from "@/lib/site";
import { cn } from "@/lib/utils";

export const NAV = [
  { href: "/start", label: "Get started" },
  { href: "/check", label: "Check a site" },
  { href: "/scan", label: "Scan code" },
  { href: "/install", label: "Add to your AI" },
  { href: "/learn", label: "Learn" },
] as const;

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Desktop: segmented pill. */
export function DesktopNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="hidden items-center rounded-full border border-ink/12 bg-paper-2/70 p-1 backdrop-blur-md md:flex">
      {NAV.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative rounded-full px-3.5 py-2 text-[14px] text-ink/75 transition-colors hover:text-ink",
              active && "text-ink",
            )}
          >
            {active && (
              <motion.span
                layoutId="nav-active"
                className="absolute inset-0 rounded-full bg-card shadow-[0_1px_2px_rgb(0_0_0/0.08),0_0_0_1px_var(--border)]"
                transition={{ type: "spring", stiffness: 400, damping: 34 }}
              />
            )}
            <span className="relative">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** Mobile: menu button + drop-down sheet. */
export function MobileNav() {
  const pathname = usePathname();
  // The menu stays open only on the page where it was opened, so following a link closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const setOpen = (next: boolean) => setOpenOn(next ? pathname : null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenOn(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls="mobile-nav"
        aria-label={open ? "Close menu" : "Open menu"}
        className="relative z-50 grid size-11 place-items-center rounded-lg border border-ink/20 bg-paper/70 text-ink backdrop-blur-md transition-all active:scale-90"
      >
        {open ? <X className="size-[18px]" /> : <Menu className="size-[18px]" />}
      </button>
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              key="scrim"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-40 bg-paper/40 backdrop-blur-[2px]"
              onClick={() => setOpen(false)}
            />
            <motion.nav
              key="panel"
              id="mobile-nav"
              aria-label="Main"
              initial={{ opacity: 0, y: -12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.35, ease: EASE_OUT }}
              className="sheet absolute inset-x-4 top-[calc(100%+0.5rem)] z-50 overflow-hidden rounded-2xl p-2"
            >
              {NAV.map((item, i) => (
                <motion.div
                  key={item.href}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.04 * i, duration: 0.3 }}
                >
                  <Link
                    href={item.href}
                    aria-current={isActive(pathname, item.href) ? "page" : undefined}
                    className="display flex items-center justify-between rounded-xl px-4 py-3 text-[1.9rem] text-ink aria-[current=page]:bg-paper-2"
                  >
                    {item.label}
                    <span aria-hidden className="font-mono text-xs text-ink/40">0{i + 1}</span>
                  </Link>
                </motion.div>
              ))}
              <a
                href={GITHUB_URL}
                className="mt-1 flex items-center gap-2 rounded-xl px-4 py-3 font-mono text-[13px] text-ink/70"
              >
                <GitHubIcon className="size-4" /> Open source on GitHub
              </a>
            </motion.nav>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
