import { Logo } from "@/components/brand/logo";
import { GitHubIcon } from "@/components/icons";
import { DesktopNav, MobileNav } from "@/components/site-nav";
import { ThemeToggle } from "@/components/theme-toggle";
import { GITHUB_URL } from "@/lib/site";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 pt-safe pb-3">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-paper via-paper/85 to-transparent"
      />
      <div className="relative mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-5 sm:px-8">
        <Logo />
        <DesktopNav />
        <div className="flex items-center gap-2">
          <a
            href={GITHUB_URL}
            aria-label="pqe on GitHub"
            className="hidden size-11 place-items-center rounded-lg border border-ink/20 bg-paper/70 text-ink backdrop-blur-md transition-all hover:bg-paper-2 active:scale-90 sm:grid"
          >
            <GitHubIcon className="size-[18px]" />
          </a>
          <ThemeToggle />
          <MobileNav />
        </div>
      </div>
    </header>
  );
}
