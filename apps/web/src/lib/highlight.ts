import "server-only";
import { createHighlighter, type Highlighter, type ShikiTransformer } from "shiki";

const LANGS = [
  "javascript", "typescript", "tsx", "jsx", "python", "go", "java", "kotlin", "csharp", "rust", "c", "cpp",
  "php", "ruby", "swift", "json", "jsonc", "yaml", "toml", "bash", "shellscript", "ini", "xml", "diff",
  "dockerfile", "nginx", "sql", "html", "css", "markdown", "properties",
] as const;

const ALIASES: Record<string, string> = {
  js: "javascript", mjs: "javascript", cjs: "javascript", ts: "typescript", mts: "typescript", cts: "typescript",
  py: "python", golang: "go", kt: "kotlin", cs: "csharp", "c#": "csharp", rs: "rust", "c++": "cpp", h: "c", hpp: "cpp",
  rb: "ruby", sh: "bash", shell: "bash", zsh: "bash", console: "bash", yml: "yaml", conf: "nginx", md: "markdown",
  config: "ini", cfg: "ini", env: "ini", pem: "text", plaintext: "text", txt: "text", ascii: "text", "": "text",
};

let highlighter: Promise<Highlighter> | undefined;

function getHighlighter() {
  highlighter ??= createHighlighter({ themes: ["vitesse-light", "vitesse-dark"], langs: [...LANGS] });
  return highlighter;
}

export function resolveLang(lang: string | undefined): string {
  const l = (lang ?? "").toLowerCase();
  const resolved = ALIASES[l] ?? l;
  return (LANGS as readonly string[]).includes(resolved) ? resolved : "text";
}

/** Highlight code to HTML with light + dark colours as CSS variables (see globals.css). */
export async function highlight(code: string, lang?: string, transformers: ShikiTransformer[] = []): Promise<string> {
  const h = await getHighlighter();
  return h.codeToHtml(code, {
    lang: resolveLang(lang),
    themes: { light: "vitesse-light", dark: "vitesse-dark" },
    defaultColor: false,
    transformers,
  });
}
