import pc from "picocolors";

export type Colors = ReturnType<typeof pc.createColors>;

/**
 * Colour only when writing to a terminal and the user hasn't opted out.
 * Honours NO_COLOR (any value), FORCE_COLOR, TERM=dumb and --no-color.
 */
export function colorEnabled(stream: NodeJS.WriteStream = process.stdout, argv: string[] = process.argv): boolean {
  if (argv.includes("--no-color") || "NO_COLOR" in process.env) return false;
  if (argv.includes("--color")) return true;
  const force = process.env.FORCE_COLOR;
  if (force !== undefined) return force !== "0" && force !== "false";
  if (process.env.TERM === "dumb") return false;
  return Boolean(stream.isTTY);
}

export function colors(enabled = colorEnabled()): Colors {
  return pc.createColors(enabled);
}

/**
 * Make untrusted text (file names, code snippets, server certificate fields, error messages) safe
 * to print: no ESC/CSI/OSC sequences, other C0/C1 controls, bidi overrides or line breaks, so a
 * hostile file name can't rewrite the terminal, fake output lines or set the window title.
 */
// eslint-disable-next-line no-control-regex
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;
export function safe(s: string | undefined): string {
  return String(s ?? "").replace(/\t/g, " ").replace(UNSAFE, "\uFFFD");
}

/** Like safe(), but keeps line breaks and tabs (for multi-line reports such as Markdown on a TTY). */
export function safeMultiline(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, "\uFFFD");
}

/** Visible length (ignores ANSI escapes). */
export function visibleLength(s: string): number {
  // eslint-disable-next-line no-control-regex
  return s.replace(/\x1b\[[0-9;]*m/g, "").length;
}

export function padEnd(s: string, n: number): string {
  return s + " ".repeat(Math.max(0, n - visibleLength(s)));
}

/** Word-wrap plain text to `width`, prefixing continuation lines with `indent`. */
export function wrap(text: string, width: number, indent = ""): string {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if (cur && visibleLength(cur) + 1 + visibleLength(w) > width) {
      lines.push(cur);
      cur = w;
    } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) lines.push(cur);
  return lines.join("\n" + indent);
}

export function termWidth(): number {
  const w = process.stdout.columns;
  return Math.max(60, Math.min(w && w > 0 ? w : 100, 120));
}

/** A rounded box around lines. */
export function box(lines: string[], c: Colors, color: (s: string) => string = c.dim): string {
  const inner = Math.max(...lines.map(visibleLength)) + 2;
  const top = color("╭" + "─".repeat(inner) + "╮");
  const bot = color("╰" + "─".repeat(inner) + "╯");
  const body = lines.map((l) => color("│") + " " + padEnd(l, inner - 1) + color("│"));
  return [top, ...body, bot].join("\n");
}

/** Light Markdown -> terminal: headings bold, `code` cyan, fenced code dimmed-indented. */
export function markdownToTerminal(md: string, c: Colors): string {
  let inFence = false;
  return md
    .split("\n")
    .map((line) => {
      if (/^\s*```/.test(line)) {
        inFence = !inFence;
        return c.dim(line);
      }
      if (inFence) return c.cyan(line);
      const h = /^(#{1,6})\s+(.*)$/.exec(line);
      if (h) return h[1]!.length === 1 ? c.bold(c.underline(h[2]!)) : c.bold(h[2]!);
      return line
        .replace(/`([^`]+)`/g, (_, s: string) => c.cyan(s))
        .replace(/\*\*([^*]+)\*\*/g, (_, s: string) => c.bold(s))
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, t: string, u: string) => `${t} ${c.dim(`(${u})`)}`);
    })
    .join("\n");
}
