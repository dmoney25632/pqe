import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { VERSION } from "@pqe/core";
import { SITE_URL } from "@pqe/core/mcp";
import { UsageError } from "./args";
import { CHECK_HELP, runCheck } from "./commands/check";
import { EXPLAIN_HELP, GUIDE_HELP, runExplain, runGuide } from "./commands/explain";
import { LEARN_HELP, runLearn } from "./commands/learn";
import { MCP_HELP, runMcp } from "./commands/mcp";
import { runScan, SCAN_HELP } from "./commands/scan";
import { runSsh, SSH_HELP } from "./commands/ssh";
import { colorEnabled, colors } from "./ui";

export function mainHelp(): string {
  const c = colors(colorEnabled(process.stdout));
  return `${c.bold("pqe")} ${c.dim(`v${VERSION}`)}  find quantum-vulnerable cryptography, and fix it

${c.bold("Usage")}
  pqe <command> [options]

${c.bold("Commands")}
  ${c.cyan("scan [path]")}         Scan code for RSA/ECC/DH and weak crypto (default: .)
  ${c.cyan("check <domain>...")}   Check websites' TLS for post-quantum key exchange
  ${c.cyan("ssh <host>...")}       Check SSH servers for post-quantum key exchange
  ${c.cyan("explain <algorithm>")} What an algorithm is, its quantum risk, what replaces it
  ${c.cyan("guide <algorithm>")}   Migration guides with before/after code (--lang)
  ${c.cyan("learn [slug]")}        Read the Learn articles in your terminal
  ${c.cyan("mcp")}                 Run the MCP server (stdio) for AI assistants

${c.bold("Options")}
  -h, --help      Help for a command: pqe scan --help
  -v, --version   Print the version
  --no-color      Disable colours (NO_COLOR is honoured too)

${c.bold("Examples")}
  npx -y pqe-cli scan
  npx -y pqe-cli scan --sarif -o pqe.sarif --fail-on high
  npx -y pqe-cli check example.com
  npx -y pqe-cli ssh github.com
  claude mcp add pqe -- npx -y pqe-cli mcp

${c.dim(SITE_URL)}`;
}

const COMMANDS: Record<string, { run: (argv: string[]) => Promise<number>; help: string }> = {
  scan: { run: runScan, help: SCAN_HELP },
  check: { run: runCheck, help: CHECK_HELP },
  ssh: { run: runSsh, help: SSH_HELP },
  explain: { run: runExplain, help: EXPLAIN_HELP },
  guide: { run: runGuide, help: GUIDE_HELP },
  learn: { run: runLearn, help: LEARN_HELP },
  mcp: { run: runMcp, help: MCP_HELP },
};

export async function main(rawArgv: string[]): Promise<number> {
  // --color / --no-color are global; colorEnabled() reads them from process.argv.
  const argv = rawArgv.filter((a) => a !== "--color" && a !== "--no-color");
  const [cmd, ...rest] = argv;
  if (!cmd || cmd === "-h" || cmd === "--help" || cmd === "help") {
    const sub = cmd === "help" ? rest[0] : undefined;
    console.log(sub && COMMANDS[sub] ? COMMANDS[sub].help : mainHelp());
    return 0;
  }
  if (cmd === "-v" || cmd === "--version" || cmd === "version") {
    console.log(VERSION);
    return 0;
  }
  let command = COMMANDS[cmd];
  let args = rest;
  let name = cmd;
  if (!command) {
    // `pqe ./src` is a friendly shortcut for `pqe scan ./src`.
    if (!cmd.startsWith("-") && (cmd.startsWith(".") || cmd.includes("/"))) {
      command = COMMANDS.scan!;
      args = argv;
      name = "scan";
    } else {
      console.error(`pqe: unknown command "${cmd}". Run \`pqe --help\`.`);
      return 2;
    }
  }
  try {
    return await command.run(args);
  } catch (e) {
    if (e instanceof UsageError) {
      console.error(`pqe ${name}: ${e.message}\nRun \`pqe ${name} --help\` for usage.`);
      return 2;
    }
    throw e;
  }
}

/** True when this file is the program being run (node dist/index.js, npx pqe-cli via a bin symlink, tsx src/index.ts), not an import. */
function isEntryPoint(): boolean {
  const argv1 = process.argv[1];
  if (!argv1) return false;
  try {
    return realpathSync(argv1) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (e: unknown) => {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(`pqe: ${msg}`);
      if (process.env.PQE_DEBUG && e instanceof Error) console.error(e.stack);
      process.exitCode = 2;
    },
  );
}
