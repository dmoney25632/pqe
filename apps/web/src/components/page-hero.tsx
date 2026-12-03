import { Reveal } from "@/components/motion/primitives";
import { cn } from "@/lib/utils";

/** Eyebrow pill + serif title + lede, used at the top of inner pages. */
export function PageHero({
  eyebrow,
  title,
  lede,
  children,
  className,
  center = false,
}: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  lede?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  center?: boolean;
}) {
  return (
    <header className={cn("relative pt-10 pb-8 sm:pt-16", center && "text-center", className)}>
      {eyebrow && (
        <Reveal delay={0.05}>
          <span className="inline-block rounded-full bg-mint px-3.5 py-1.5 font-mono text-[13px] tracking-tight text-mint-ink">
            {eyebrow}
          </span>
        </Reveal>
      )}
      <Reveal delay={0.12}>
        <h1 className="display mt-5 text-[clamp(2.9rem,9vw,5.5rem)] text-ink text-balance">{title}</h1>
      </Reveal>
      {lede && (
        <Reveal delay={0.22}>
          <p className={cn("mt-5 max-w-2xl text-[17px] leading-relaxed text-ink/75 text-pretty sm:text-[18px]", center && "mx-auto")}>
            {lede}
          </p>
        </Reveal>
      )}
      {children}
    </header>
  );
}
