import type { Element, ElementContent } from "hast";
import { Lightbulb } from "lucide-react";
import Link from "next/link";
import Markdown, { type Components } from "react-markdown";
import rehypeSlug from "rehype-slug";
import remarkGfm from "remark-gfm";
import { CopyButton } from "@/components/copy-button";
import { highlight } from "@/lib/highlight";

function textOf(node: ElementContent | undefined): string {
  if (!node) return "";
  if (node.type === "text") return node.value;
  if (node.type === "element") return node.children.map(textOf).join("");
  return "";
}

/** True for a blockquote whose first paragraph starts with **Key takeaways** (or **Key takeaway**). */
function isTakeaways(node: Element | undefined): boolean {
  const p = node?.children.find((c): c is Element => c.type === "element");
  const first = p?.children.find((c) => c.type === "element" || (c.type === "text" && c.value.trim()));
  return !!first && first.type === "element" && first.tagName === "strong" && /^key takeaways?/i.test(textOf(first).trim());
}

async function CodeBlock({ code, lang }: { code: string; lang?: string }) {
  const isDiagram = !lang || lang === "text" || lang === "ascii" || lang === "txt";
  const html = await highlight(code, lang);
  return (
    <figure className="not-prose group relative my-6 overflow-hidden rounded-2xl border border-ink/12 bg-card">
      {!isDiagram && (
        <figcaption className="flex items-center justify-between border-b border-ink/10 bg-paper-2/60 py-1 pr-1.5 pl-4">
          <span className="font-mono text-[11.5px] tracking-wide text-ink/55 uppercase">{lang}</span>
          <CopyButton text={code} label="Copy code" className="text-ink/60 hover:bg-paper-3/70" />
        </figcaption>
      )}
      <div className={isDiagram ? "codeframe [&_pre]:!leading-[1.35] [&_pre]:text-[12.5px]" : "codeframe"} dangerouslySetInnerHTML={{ __html: html }} />
    </figure>
  );
}

const components: Components = {
  pre({ node }) {
    const code = node?.children.find((c): c is Element => c.type === "element" && c.tagName === "code");
    const cls = (code?.properties?.className as string[] | undefined)?.find((c) => c.startsWith("language-"));
    const text = textOf(code).replace(/\n$/, "");
    return <CodeBlock code={text} lang={cls?.replace("language-", "")} />;
  },
  table({ children }) {
    return (
      <div className="table-wrap">
        <table>{children}</table>
      </div>
    );
  },
  blockquote({ node, children }) {
    if (isTakeaways(node)) {
      return (
        <aside className="takeaways relative my-8 overflow-hidden rounded-3xl border border-mint-ink/15 bg-mint/45 p-6 sm:p-7 dark:bg-mint/30">
          <div className="mb-3 flex items-center gap-2 text-mint-ink">
            <Lightbulb className="size-4" />
            <span className="font-mono text-[12px] tracking-[0.12em] uppercase">Key takeaways</span>
          </div>
          <div className="space-y-3 text-[1rem] text-ink [&_ul]:mt-2 [&>p:first-child:has(>strong:only-child)]:hidden [&>p:first-child>strong:first-child]:hidden">{children}</div>
        </aside>
      );
    }
    return <blockquote>{children}</blockquote>;
  },
  a({ href = "", children }) {
    if (href.startsWith("/")) return <Link href={href}>{children}</Link>;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(href)) return <a href={href}>{children}</a>; // relative or #anchor
    return (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  },
  h1({ children, id }) {
    return <h2 id={id}>{children}</h2>;
  },
};

/** Server-rendered Markdown: GFM tables, slugged headings, Shiki code, takeaway callouts. */
export function MarkdownBody({ source, className }: { source: string; className?: string }) {
  return (
    <div className={className ?? "prose-pqe"}>
      <Markdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSlug]} components={components}>
        {source}
      </Markdown>
    </div>
  );
}
