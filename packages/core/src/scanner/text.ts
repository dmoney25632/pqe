/**
 * Comment stripping and position helpers.
 *
 * Rules match against a copy of the file where comments (and Python docstrings)
 * are replaced by spaces. Newlines and every other character keep their offsets,
 * so a match index maps straight back to the original line and column.
 * String literals are kept: most crypto APIs take the algorithm as a string.
 */

export type CommentStyle =
  | "js" // // and /* */, '"` strings, regex literals
  | "c" // // and /* */, ' and " strings (C, C++, Java, Kotlin, C#, Go, Swift)
  | "rust" // like c, nested block comments, lifetimes
  | "php" // //, /* */, #
  | "python" // #, docstrings
  | "ruby" // #, =begin/=end
  | "hash" // # comments (shell, YAML, nginx, sshd_config, terraform also gets // below)
  | "hcl" // #, //, /* */
  | "ini" // ; or # at line start
  | "none";

const SLASH = 47, STAR = 42, NL = 10, HASH = 35, BS = 92, SQ = 39, DQ = 34, BT = 96;

export function stripComments(src: string, style: CommentStyle): string {
  return lex(src, style).text;
}

export interface Lexed {
  /** Source with comments blanked. */
  text: string;
  /** [start, end) of every string literal (sorted). Matches that start inside one are usually docs or samples. */
  strings: [number, number][];
}

export function lex(src: string, style: CommentStyle): Lexed {
  const strings: [number, number][] = [];
  if (style === "none") return { text: src, strings };
  const ranges: [number, number][] = [];
  const n = src.length;
  let i = 0;
  const cSlash = style === "js" || style === "c" || style === "rust" || style === "php" || style === "hcl";
  const hashComments = style === "php" || style === "python" || style === "ruby" || style === "hash" || style === "hcl";
  const backtick = style === "js" || style === "c"; // Go raw strings / JS templates
  const singleQuoteStrings = style !== "rust" && style !== "ini";

  const skipToEol = (from: number) => {
    let j = from;
    while (j < n && src.charCodeAt(j) !== NL) j++;
    return j;
  };

  if (style === "ini") {
    let lineStart = 0;
    while (lineStart < n) {
      const eol = skipToEol(lineStart);
      let k = lineStart;
      while (k < eol && (src[k] === " " || src[k] === "\t")) k++;
      if (src[k] === ";" || src[k] === "#") ranges.push([k, eol]);
      lineStart = eol + 1;
    }
    return { text: applyRanges(src, ranges), strings };
  }

  while (i < n) {
    const c = src.charCodeAt(i);
    const next = i + 1 < n ? src.charCodeAt(i + 1) : 0;

    if (cSlash && c === SLASH && next === SLASH) {
      const e = skipToEol(i);
      ranges.push([i, e]);
      i = e;
      continue;
    }
    if (cSlash && c === SLASH && next === STAR) {
      let depth = 1;
      let j = i + 2;
      while (j < n && depth > 0) {
        const a = src.charCodeAt(j);
        const b = j + 1 < n ? src.charCodeAt(j + 1) : 0;
        if (a === STAR && b === SLASH) { depth--; j += 2; continue; }
        if (style === "rust" && a === SLASH && b === STAR) { depth++; j += 2; continue; }
        j++;
      }
      ranges.push([i, j]);
      i = j;
      continue;
    }
    if (hashComments && c === HASH) {
      // PHP 8 attributes #[...] are code.
      if (style === "php" && next === 91) { i++; continue; }
      // In shell-like configs, # only starts a comment at line start or after whitespace.
      if ((style === "hash" || style === "hcl") && i > 0) {
        const p = src.charCodeAt(i - 1);
        if (p !== NL && p !== 32 && p !== 9 && p !== 13 && p !== 59) { i++; continue; }
      }
      // Ruby string interpolation "#{" is inside strings, which are skipped separately.
      const e = skipToEol(i);
      ranges.push([i, e]);
      i = e;
      continue;
    }
    if (style === "ruby" && c === 61 /* = */ && (i === 0 || src.charCodeAt(i - 1) === NL) && src.startsWith("=begin", i)) {
      const end = src.indexOf("\n=end", i);
      const e = end < 0 ? n : skipToEol(end + 1);
      ranges.push([i, e]);
      i = e;
      continue;
    }
    if (style === "python" && (c === SQ || c === DQ) && src.charCodeAt(i + 1) === c && src.charCodeAt(i + 2) === c) {
      const q = src.substr(i, 3);
      let j = i + 3;
      while (j < n && !src.startsWith(q, j)) j += src.charCodeAt(j) === BS ? 2 : 1;
      const e = Math.min(n, j + 3);
      // A triple-quoted string that starts a statement is a docstring: treat as comment.
      let k = i - 1;
      while (k >= 0 && /[rRbBuUfF]/.test(src[k]!)) k--;
      while (k >= 0 && (src[k] === " " || src[k] === "\t")) k--;
      if (k < 0 || src.charCodeAt(k) === NL) ranges.push([i, e]);
      else strings.push([i, e]);
      i = e;
      continue;
    }
    if (c === DQ || (c === SQ && singleQuoteStrings) || (c === BT && backtick)) {
      const e = skipString(src, i, c, style);
      strings.push([i, e]);
      i = e;
      continue;
    }
    if (style === "rust" && c === SQ) {
      // char literal 'a' or '\n' vs lifetime 'a
      if (next === BS) { const e = src.indexOf("'", i + 2); i = e < 0 ? n : e + 1; continue; }
      if (src.charCodeAt(i + 2) === SQ) { i += 3; continue; }
      i++;
      continue;
    }
    if (style === "js" && c === SLASH && isRegexStart(src, i)) {
      i = skipRegex(src, i);
      continue;
    }
    i++;
  }
  return { text: applyRanges(src, ranges), strings };
}

/** The (sorted) range containing `index`, if any. */
export function rangeAt(ranges: [number, number][], index: number): [number, number] | undefined {
  let lo = 0, hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const r = ranges[mid]!;
    if (index < r[0]) hi = mid - 1;
    else if (index >= r[1]) lo = mid + 1;
    else return r;
  }
  return undefined;
}

/** True when `index` falls inside one of the (sorted) ranges. */
export function inRanges(ranges: [number, number][], index: number): boolean {
  let lo = 0, hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const [s, e] = ranges[mid]!;
    if (index < s) hi = mid - 1;
    else if (index >= e) lo = mid + 1;
    else return true;
  }
  return false;
}

function skipString(src: string, start: number, q: number, style: CommentStyle): number {
  const n = src.length;
  const multiline = q === BT;
  let j = start + 1;
  while (j < n) {
    const c = src.charCodeAt(j);
    if (c === BS && !(q === BT && style === "c")) { j += 2; continue; }
    if (c === q) return j + 1;
    if (c === NL && !multiline) return j; // unterminated: stop at end of line
    j++;
  }
  return n;
}

const REGEX_PREV = new Set("(,=:[!&|?{};+-*%<>~^".split(""));
const REGEX_KEYWORDS = new Set(["return", "typeof", "case", "do", "else", "in", "of", "new", "delete", "void", "throw", "yield", "await", "instanceof"]);

function isRegexStart(src: string, i: number): boolean {
  const next = src.charCodeAt(i + 1);
  if (next === SLASH || next === STAR) return false;
  let k = i - 1;
  while (k >= 0 && (src[k] === " " || src[k] === "\t" || src[k] === "\r" || src[k] === "\n")) k--;
  if (k < 0) return true;
  const p = src[k]!;
  if (REGEX_PREV.has(p)) return true;
  if (/[A-Za-z_$]/.test(p)) {
    let s = k;
    while (s > 0 && /[A-Za-z_$]/.test(src[s - 1]!)) s--;
    return REGEX_KEYWORDS.has(src.slice(s, k + 1));
  }
  return false;
}

function skipRegex(src: string, start: number): number {
  const n = src.length;
  let j = start + 1;
  let inClass = false;
  while (j < n) {
    const c = src[j];
    if (c === "\n") return j;
    if (c === "\\") { j += 2; continue; }
    if (c === "[") inClass = true;
    else if (c === "]") inClass = false;
    else if (c === "/" && !inClass) { j++; break; }
    j++;
  }
  while (j < n && /[a-z]/.test(src[j]!)) j++;
  return j;
}

function applyRanges(src: string, ranges: [number, number][]): string {
  if (ranges.length === 0) return src;
  const parts: string[] = [];
  let last = 0;
  for (const [s, e] of ranges) {
    parts.push(src.slice(last, s));
    parts.push(src.slice(s, e).replace(/[^\n]/g, " "));
    last = e;
  }
  parts.push(src.slice(last));
  return parts.join("");
}

/** Offsets of each line start, for index -> line/column lookups. */
export function lineStarts(src: string): number[] {
  const starts = [0];
  for (let i = 0; i < src.length; i++) if (src.charCodeAt(i) === NL) starts.push(i + 1);
  return starts;
}

/** 1-based line and column for an offset. */
export function position(starts: number[], index: number): { line: number; column: number } {
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid]! <= index) lo = mid; else hi = mid - 1;
  }
  return { line: lo + 1, column: index - starts[lo]! + 1 };
}

/** The text of a 1-based line. */
export function lineText(src: string, starts: number[], line: number): string {
  const s = starts[line - 1] ?? 0;
  const e = starts[line] !== undefined ? starts[line]! - 1 : src.length;
  return src.slice(s, e).replace(/\r$/, "");
}

/** Trim, cap at 200 chars and redact anything that looks like key material or a secret. */
export function sanitizeSnippet(line: string): string {
  let s = stripControl(line).trim();
  if (/-----BEGIN [A-Z0-9 ]+-----/.test(s)) {
    const m = s.match(/-----BEGIN [A-Z0-9 ]+-----/);
    return m ? m[0] : "-----BEGIN-----";
  }
  s = s.replace(/[A-Za-z0-9+/=_-]{48,}/g, "[redacted]");
  s = s.replace(/\b(AAAA[A-Za-z0-9+/=]{16,})/g, "[redacted]");
  if (s.length > 200) s = s.slice(0, 197) + "...";
  return s;
}

/**
 * Remove terminal/display tricks from text taken from scanned files: ANSI escape sequences,
 * C0/C1 control characters (tab becomes a space) and Unicode bidi overrides/isolates (Trojan Source).
 */
export function stripControl(s: string): string {
  return s
    // CSI / OSC / other ESC sequences
    .replace(/\u001b\[[0-?]{0,32}[ -/]{0,8}[@-~]/g, "")
    .replace(/\u001b\][^\u0007\u001b]{0,512}(?:\u0007|\u001b\\)?/g, "")
    .replace(/\u009b[0-?]{0,32}[ -/]{0,8}[@-~]/g, "")
    .replace(/\t/g, " ")
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\u200e\u200f\u061c]/g, "");
}
