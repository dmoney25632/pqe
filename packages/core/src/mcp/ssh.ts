/** Compact, agent-friendly text for an SSH check (the check_ssh MCP tool). */
import type { SshCheckResult } from "../types";
import { codeSpan, nextSteps, oneLineUntrusted, toolCall } from "./format";
import { learnUrl } from "./site";

const NOTE_ICON = { good: "[ok]", warn: "[warn]", bad: "[bad]", info: "[info]" } as const;

export function formatSsh(r: SshCheckResult): string {
  const out: string[] = [];
  const target = `${r.host}${r.port === 22 ? "" : `:${r.port}`}`;
  if (!r.reachable) {
    out.push(`# ${target} (SSH): unreachable`);
    out.push(r.error ? `Error: ${oneLineUntrusted(r.error, 500)}` : "Could not connect.");
    if (r.banner) out.push(`Banner (as sent by the server): ${codeSpan(r.banner, 255)}`);
    out.push("Check the host name and port, and that the SSH server accepts connections from this machine.");
    return out.join("\n");
  }
  out.push(`# ${target} (SSH): grade ${r.grade} (${r.score}/100)`);
  out.push(r.headline);
  out.push("");
  const pq = [r.pq.mlkem768x25519 ? "mlkem768x25519-sha256" : "", r.pq.sntrup761x25519 ? "sntrup761x25519-sha512" : "", ...r.pq.otherPqKex].filter(Boolean);
  out.push(`- Post-quantum key exchange offered: ${pq.length ? `yes (${oneLineUntrusted(pq.join(", "), 300)})` : "no"}`);
  if (r.banner) out.push(`- Server software (banner, as sent by the server): ${codeSpan(r.software ?? r.banner, 255)}`);
  out.push(`- Key exchange (server order): ${oneLineUntrusted(r.kexAlgorithms.slice(0, 12).join(", "), 600)}${r.kexAlgorithms.length > 12 ? ", ..." : ""}`);
  out.push(`- Host keys: ${oneLineUntrusted(r.hostKeyAlgorithms.slice(0, 8).join(", "), 400)}`);
  out.push(`- Strict KEX (Terrapin fix): ${r.strictKex ? "yes" : "no"}`);
  if (r.weak.length) out.push(`- Weak/legacy: ${oneLineUntrusted(r.weak.map((w) => `${w.algorithm} (${w.kind}, ${w.severity})`).join(", "), 600)}`);
  if (r.notes.length) {
    out.push("");
    out.push("## Notes");
    for (const n of r.notes) out.push(`- ${NOTE_ICON[n.level]} ${oneLineUntrusted(n.title, 200)}: ${oneLineUntrusted(n.detail, 1000)}`);
  }
  if (r.fix) {
    out.push("");
    out.push("## Fix");
    out.push(oneLineUntrusted(r.fix.summary, 1500));
    if (r.fix.sshdConfig) {
      out.push("", "sshd_config:", "```", r.fix.sshdConfig, "```");
    }
    out.push("", "Verify:", "```", ...r.fix.verify, "```");
  }
  out.push("");
  out.push(`Learn more: ${learnUrl()}`);
  return out.join("\n");
}

export function sshNextSteps(r: SshCheckResult): string {
  const host = r.port === 22 ? r.host : `${r.host}:${r.port}`;
  if (!r.reachable) return nextSteps([`${toolCall("check_ssh", { host: r.host, port: r.port === 22 ? 2222 : 22 })} if sshd listens on another port.`]);
  const steps: string[] = [];
  if (r.fix) steps.push(`Apply the Fix above on the server (run \`sshd -t\` before reloading sshd), then re-run ${toolCall("check_ssh", { host })}.`);
  steps.push(`${toolCall("check_domain", { host: r.host })} to check the same host's TLS.`);
  if (!r.pq.offered) steps.push(`Read the resource pqe://learn/harvest-now-decrypt-later for why recorded SSH sessions are at risk.`);
  return nextSteps(steps);
}
