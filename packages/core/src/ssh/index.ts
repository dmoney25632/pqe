/**
 * Post-quantum SSH checker.
 *
 * How it works: connect over TCP, read the server's identification string (RFC 4253 §4.2), send
 * ours, read the server's SSH_MSG_KEXINIT (its unencrypted list of key exchange, host key, cipher
 * and MAC algorithms), then hang up. We never complete a key exchange or try to log in.
 * Targets are resolved once and checked against private/loopback/link-local ranges exactly like
 * the TLS checker, and we connect to the checked IP. `allowPrivate` lifts that for a local CLI
 * user who asks for it explicitly.
 */
import type { SshCheckOptions, SshCheckResult } from "../types";
import { checkSshWith, parseSshTarget } from "./check";

export { parseSshTarget };
export { SSHD_KEX_LINE } from "./score";
export { RECOMMENDED_KEX } from "./algorithms";

/**
 * Check an SSH server's key exchange for post-quantum readiness. Input errors and unreachable
 * hosts are reported in the result (`reachable: false`, `error`), not thrown.
 */
export async function checkSsh(host: string, opts?: SshCheckOptions): Promise<SshCheckResult> {
  return checkSshWith(host, opts ?? {});
}
