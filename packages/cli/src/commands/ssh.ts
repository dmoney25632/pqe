import { checkSsh, type SshCheckResult } from "@pqe/core";
import { parseArgs, UsageError } from "../args";
import { collectHosts, mapPool, parseConcurrency, progress } from "../hosts";
import { renderSsh, renderSshTable } from "../render";
import { colorEnabled, colors, safe } from "../ui";

export const SSH_HELP = `Usage: pqe ssh <host[:port]>... [options]

Check an SSH server for post-quantum key exchange (mlkem768x25519-sha256,
sntrup761x25519-sha512), weak algorithms and Terrapin exposure, and print the
sshd_config change that fixes it. Reads only the server's key exchange offer:
it never logs in or completes a key exchange.
With several hosts (or --file) it prints a summary table instead.

Options
  --port <n>         SSH port (default 22, or the port in host:port)
  --timeout <ms>     Connection timeout (default 8000)
  -f, --file <path>  Read hosts from a file: one per line, # comments allowed
                     ("-" for stdin)
  --concurrency <n>  Servers checked at once (default 4, max 16)
  --allow-private    Also check private, loopback and link-local addresses
                     (internal servers, bastions). Off by default.
  --fail-on-no-pq    Exit 1 if any server offers no post-quantum key exchange
  --json             Print the result as JSON (an array for several hosts)

Exit codes: 0 ok, 1 a server was unreachable (or lacks PQ with --fail-on-no-pq),
2 usage error.

Examples
  pqe ssh github.com
  pqe ssh git.example.com:2222
  pqe ssh 10.0.0.5 --allow-private
  pqe ssh --file servers.txt --fail-on-no-pq --json`;

const SPEC = {
  port: { type: "string" },
  timeout: { type: "string" },
  file: { type: "string", short: "f" },
  concurrency: { type: "string" },
  "allow-private": { type: "boolean" },
  "fail-on-no-pq": { type: "boolean" },
  json: { type: "boolean" },
  color: { type: "boolean" },
  help: { type: "boolean", short: "h" },
} as const;

export async function runSsh(argv: string[]): Promise<number> {
  const { flags, positionals } = parseArgs(argv, SPEC as never);
  if (flags.help) {
    console.log(SSH_HELP);
    return 0;
  }
  const port = flags.port !== undefined ? Number(flags.port) : undefined;
  if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) throw new UsageError("--port must be 1-65535");
  const timeoutMs = flags.timeout !== undefined ? Number(flags.timeout) : undefined;
  if (timeoutMs !== undefined && (!Number.isFinite(timeoutMs) || timeoutMs < 100 || timeoutMs > 60_000)) throw new UsageError("--timeout must be 100-60000 ms");
  const file = flags.file as string | undefined;
  const failOnNoPq = Boolean(flags["fail-on-no-pq"]);
  const concurrency = parseConcurrency(flags.concurrency);
  const hosts = collectHosts(positionals, file);
  if (hosts.length === 0) throw new UsageError(file !== undefined ? `no hosts in ${file}` : "Usage: pqe ssh <host>");
  const opts = { ...(port ? { port } : {}), ...(timeoutMs ? { timeoutMs } : {}), ...(flags["allow-private"] ? { allowPrivate: true } : {}) };
  const c = colors(colorEnabled(process.stdout));

  if (hosts.length === 1 && file === undefined) {
    const tty = process.stderr.isTTY && !flags.json;
    if (tty) process.stderr.write(`Checking ${safe(hosts[0]!.slice(0, 200))} …`);
    let r: SshCheckResult;
    try {
      r = await checkSsh(hosts[0]!, opts);
    } finally {
      if (tty) process.stderr.write("\r\x1b[2K");
    }
    if (flags.json) process.stdout.write(JSON.stringify(r, null, 2) + "\n");
    else process.stdout.write(renderSsh(r, c) + "\n");
    if (!r.reachable) return 1;
    return failOnNoPq && !r.pq.offered ? 1 : 0;
  }

  const p = progress(!flags.json, hosts.length);
  let results: SshCheckResult[];
  try {
    p.update(0);
    results = await mapPool(hosts, concurrency, (h) => checkSsh(h, opts), p.update);
  } finally {
    p.clear();
  }
  if (flags.json) process.stdout.write(JSON.stringify(results, null, 2) + "\n");
  else process.stdout.write(renderSshTable(results, c) + "\n");
  const noPq = results.filter((r) => !r.reachable || !r.pq.offered);
  if (failOnNoPq && noPq.length) {
    if (!flags.json) process.stderr.write(`pqe ssh: ${noPq.length} server(s) without post-quantum key exchange (--fail-on-no-pq)\n`);
    return 1;
  }
  return results.some((r) => !r.reachable) ? 1 : 0;
}
