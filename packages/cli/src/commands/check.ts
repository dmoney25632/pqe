import { checkDomain } from "@pqe/core";
import { parseHostInput } from "@pqe/core/mcp";
import { parseArgs, UsageError } from "../args";
import { renderDomain } from "../render";
import { colorEnabled, colors } from "../ui";

export const CHECK_HELP = `Usage: pqe check <domain|url> [options]

Check a server's TLS for hybrid post-quantum key exchange (X25519MLKEM768),
TLS version, legacy protocol support and certificate algorithm.

Options
  --port <n>     TLS port (default 443, or the port in the URL)
  --timeout <ms> Per-connection timeout (default 8000)
  --json         Print the result as JSON

Examples
  pqe check example.com
  pqe check https://api.example.com:8443 --json`;

const SPEC = {
  port: { type: "string" },
  timeout: { type: "string" },
  json: { type: "boolean" },
  color: { type: "boolean" },
  help: { type: "boolean", short: "h" },
} as const;

export async function runCheck(argv: string[]): Promise<number> {
  const { flags, positionals } = parseArgs(argv, SPEC as never);
  if (flags.help) {
    console.log(CHECK_HELP);
    return 0;
  }
  if (positionals.length !== 1) throw new UsageError("Usage: pqe check <domain>");
  const port = flags.port !== undefined ? Number(flags.port) : undefined;
  if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) throw new UsageError("--port must be 1-65535");
  const timeoutMs = flags.timeout !== undefined ? Number(flags.timeout) : undefined;
  const target = parseHostInput(positionals[0]!, port);
  if (process.stderr.isTTY && !flags.json) process.stderr.write(`Checking ${target.host}:${target.port} …`);
  let r;
  try {
    r = await checkDomain(target.host, { port: target.port, ...(timeoutMs ? { timeoutMs } : {}) });
  } finally {
    if (process.stderr.isTTY && !flags.json) process.stderr.write("\r\x1b[2K");
  }
  if (flags.json) process.stdout.write(JSON.stringify(r, null, 2) + "\n");
  else process.stdout.write(renderDomain(r, colors(colorEnabled(process.stdout))) + "\n");
  return r.reachable ? 0 : 1;
}
