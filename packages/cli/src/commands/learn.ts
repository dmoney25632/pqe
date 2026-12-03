import { learnUrl, loadLearnArticles, getLearnArticle } from "@pqe/core/mcp";
import { parseArgs } from "../args";
import { colorEnabled, colors, markdownToTerminal } from "../ui";

export const LEARN_HELP = `Usage: pqe learn [slug]

List the Learn articles, or print one in the terminal.

  pqe learn
  pqe learn harvest-now-decrypt-later`;

export async function runLearn(argv: string[]): Promise<number> {
  const { flags, positionals } = parseArgs(argv, { color: { type: "boolean" }, help: { type: "boolean", short: "h" } } as never);
  if (flags.help) {
    console.log(LEARN_HELP);
    return 0;
  }
  const c = colors(colorEnabled(process.stdout));
  const articles = loadLearnArticles();
  if (!positionals.length) {
    if (!articles.length) {
      console.log(`Learn articles aren't bundled with this build. Read them online: ${learnUrl()}`);
      return 0;
    }
    console.log(c.bold("pqe Learn") + c.dim(`  ${learnUrl()}`) + "\n");
    for (const a of articles) {
      console.log(`  ${c.cyan(a.slug.padEnd(34))} ${c.bold(a.title)} ${c.dim(`(${a.level})`)}`);
      if (a.description) console.log(`  ${"".padEnd(34)} ${c.dim(a.description)}`);
    }
    console.log(c.dim(`\nRead one: pqe learn <slug>`));
    return 0;
  }
  const slug = positionals[0]!;
  const a = getLearnArticle(slug);
  if (!a) {
    const near = articles.filter((x) => x.slug.includes(slug.toLowerCase()) || x.title.toLowerCase().includes(slug.toLowerCase()));
    console.error(`No Learn article "${slug}".` + (near.length ? ` Did you mean: ${near.map((x) => x.slug).join(", ")}?` : " Run `pqe learn` to list them."));
    return 1;
  }
  console.log(markdownToTerminal(`# ${a.title}\n\n${a.body}`, c));
  console.log(c.dim(`\n${learnUrl(a.slug)}`));
  return 0;
}
