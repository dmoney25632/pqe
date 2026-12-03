import { ALGORITHMS, findMigrationGuides } from "@pqe/core";
import { formatAlgorithm, formatGuide, pickGuides, resolveAlgorithm, resolveLanguage } from "@pqe/core/mcp";
import { parseArgs, UsageError } from "../args";
import { colorEnabled, colors, markdownToTerminal } from "../ui";

export const EXPLAIN_HELP = `Usage: pqe explain <algorithm>

Explain an algorithm's quantum risk in plain English and what to replace it with.
Accepts ids or everyday names: rsa, "RSA-2048", Kyber, "ECDSA P-256", sha1, X25519MLKEM768.

  pqe explain --list     List every algorithm pqe knows`;

export const GUIDE_HELP = `Usage: pqe guide <algorithm> [--lang <language>]

Show migration guides (before/after code) away from an algorithm.

  pqe guide rsa --lang python
  pqe guide ecdh --lang go`;

export async function runExplain(argv: string[]): Promise<number> {
  const { flags, positionals } = parseArgs(argv, { list: { type: "boolean" }, color: { type: "boolean" }, help: { type: "boolean", short: "h" } } as never);
  if (flags.help) {
    console.log(EXPLAIN_HELP);
    return 0;
  }
  const c = colors(colorEnabled(process.stdout));
  if (flags.list || positionals.length === 0) {
    if (!flags.list) throw new UsageError("Usage: pqe explain <algorithm>   (or --list)");
    for (const a of ALGORITHMS) console.log(`${a.id.padEnd(24)} ${a.name.padEnd(24)} ${c.dim(a.quantumRisk)}`);
    return 0;
  }
  const q = positionals.join(" ");
  const m = resolveAlgorithm(q);
  if (!m.algorithm) {
    console.error(`No algorithm matching "${q}".` + (m.alternatives.length ? ` Did you mean: ${m.alternatives.map((a) => a.id).join(", ")}?` : " Try `pqe explain --list`."));
    return 1;
  }
  const guides = findMigrationGuides({ algorithmId: m.algorithm.id });
  const hint = guides.length
    ? `Code changes: pqe guide ${m.algorithm.id} --lang <${[...new Set(guides.map((g) => g.language))].join("|")}>`
    : "";
  const text = (m.how === "fuzzy" ? `(Best match for "${q}")\n\n` : "") + formatAlgorithm(m.algorithm, m.alternatives.slice(0, 4), hint);
  console.log(markdownToTerminal(text, c));
  return 0;
}

export async function runGuide(argv: string[]): Promise<number> {
  const { flags, positionals } = parseArgs(argv, { lang: { type: "string", short: "l" }, color: { type: "boolean" }, help: { type: "boolean", short: "h" } } as never);
  if (flags.help) {
    console.log(GUIDE_HELP);
    return 0;
  }
  if (!positionals.length) throw new UsageError(GUIDE_HELP);
  const q = positionals.join(" ");
  const id = resolveAlgorithm(q).algorithm?.id ?? q;
  const language = resolveLanguage(flags.lang as string | undefined);
  if (flags.lang && !language) throw new UsageError(`Unknown language "${flags.lang}"`);
  const guides = pickGuides({ algorithmId: id, language });
  const c = colors(colorEnabled(process.stdout));
  if (!guides.length) {
    const any = pickGuides({ algorithmId: id });
    console.error(`No migration guide for ${id}${language ? ` in ${language}` : ""}.` + (any.length ? ` Available for: ${[...new Set(any.map((g) => g.language))].join(", ")}.` : ""));
    return 1;
  }
  console.log(guides.map((g) => markdownToTerminal(formatGuide(g), c)).join("\n\n" + c.dim("─".repeat(40)) + "\n\n"));
  return 0;
}
