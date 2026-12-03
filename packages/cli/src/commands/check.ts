import { checkDomain, type DomainCheckResult } from "@pqe/core";
import { parseHostInput } from "@pqe/core/mcp";
import { parseArgs, UsageError } from "../args";
import { collectHosts, mapPool, parseConcurrency, progress } from "../hosts";
import { domainPqStatus, renderDomain, renderDomainTable } from "../render";
import { colorEnabled, colors } from "../ui";

export const CHECK_HELP = `Usage: pqe check <domain|url>... [options]

Check a server's TLS for hybrid post-quantum key exchange (X25519MLKEM768),
TLS version, legacy protocol support and certificate algorithm.
With several hosts (or --file) it prints a summary table instead.

Options
  --port <n>         TLS port (default 443, or the port in the URL)
  --timeout <ms>     Per-connection timeout (default 8000)
  -f, --file <path>  Read hosts from a file: one host or URL per line,
                     # comments and blank lines allowed ("-" for stdin)
  --concurrency <n>  Hosts checked at once (default 4, max 16)
  --fail-on-no-pq    Exit 1 if any host doesn't use post-quantum key exchange
                     with a browser-like client (for CI)
  --json             Print the result as JSON (an array for several hosts)

Exit codes: 0 ok, 1 a host was unreachable (or lacks PQ with --fail-on-no-pq),
2 usage error.

Examples
  pqe check example.com
  pqe check https://api.example.com:8443 --json
  pqe check example.com api.example.com cdn.example.com
  pqe check --file hosts.txt --fail-on-no-pq`;

const SPEC = {
  port: { type: "string" },
  timeout: { type: "string" },
  file: { type: "string", short: "f" },
  concurrency: { type: "string" },
  "fail-on-no-pq": { type: "boolean" },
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
  const port = flags.port !== undefined ? Number(flags.port) : undefined;
  if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) throw new UsageError("--port must be 1-65535");
  const timeoutMs = flags.timeout !== undefined ? Number(flags.timeout) : undefined;
  const file = flags.file as string | undefined;
  const failOnNoPq = Boolean(flags["fail-on-no-pq"]);
  const concurrency = parseConcurrency(flags.concurrency);
  const hosts = collectHosts(positionals, file);
  if (hosts.length === 0) throw new UsageError(file !== undefined ? `no hosts in ${file}` : "Usage: pqe check <domain>");
  const c = colors(colorEnabled(process.stdout));

  // One host on the command line: the detailed report, exactly as before.
  if (hosts.length === 1 && file === undefined) {
    const target = parseHostInput(hosts[0]!, port);
    if (process.stderr.isTTY && !flags.json) process.stderr.write(`Checking ${target.host}:${target.port} …`);
    let r;
    try {
      r = await checkDomain(target.host, { port: target.port, ...(timeoutMs ? { timeoutMs } : {}) });
    } finally {
      if (process.stderr.isTTY && !flags.json) process.stderr.write("\r\x1b[2K");
    }
    if (flags.json) process.stdout.write(JSON.stringify(r, null, 2) + "\n");
    else process.stdout.write(renderDomain(r, c) + "\n");
    if (!r.reachable) return 1;
    return failOnNoPq && domainPqStatus(r) !== "yes" ? 1 : 0;
  }

  const p = progress(!flags.json, hosts.length);
  let results: DomainCheckResult[];
  try {
    p.update(0);
    results = await mapPool(
      hosts,
      concurrency,
      async (h) => {
        let target: { host: string; port: number };
        try {
          target = parseHostInput(h, port);
        } catch {
          // checkDomain reports bad input as an unreachable result with a readable error.
          return checkDomain(h, { ...(port ? { port } : {}) });
        }
        return checkDomain(target.host, { port: target.port, ...(timeoutMs ? { timeoutMs } : {}) });
      },
      p.update,
    );
  } finally {
    p.clear();
  }
  if (flags.json) process.stdout.write(JSON.stringify(results, null, 2) + "\n");
  else process.stdout.write(renderDomainTable(results, c) + "\n");
  const noPq = results.filter((r) => domainPqStatus(r) !== "yes");
  if (failOnNoPq && noPq.length) {
    if (!flags.json) process.stderr.write(`pqe check: ${noPq.length} host(s) without post-quantum key exchange (--fail-on-no-pq)\n`);
    return 1;
  }
  return results.some((r) => !r.reachable) ? 1 : 0;
}
