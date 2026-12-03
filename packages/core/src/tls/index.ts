// OWNER: tls agent. Contract: see ../types.ts
/**
 * Post-quantum TLS checker for public websites.
 *
 * How it works: Node's TLS stack can't be relied on to offer ML-KEM groups, so we hand-build
 * TLS 1.3 ClientHellos over raw TCP and read only the server's first reply (ServerHello,
 * HelloRetryRequest or alert). Probes run concurrently:
 *   - a Chrome-like offer [X25519MLKEM768, X25519, P-256, P-384] -> which group the server picks
 *   - X25519MLKEM768 alone, X25519Kyber768Draft00 alone, SecP256r1MLKEM768 alone, SecP384r1MLKEM1024 alone
 *   - a TLS 1.1-max hello -> does the server still speak TLS 1.0/1.1
 *   - one normal node:tls handshake -> version, cipher, certificate details and trust
 * Targets are resolved once, every address is checked against private/loopback/link-local
 * ranges, and we connect to the checked IP (SNI carries the hostname) to prevent DNS rebinding.
 */
import type { DomainCheckOptions, DomainCheckResult } from "../types";
import { checkDomainWith } from "./check";

export { HostInputError, normalizeHost, blockedReason } from "./validate";
export { groupName } from "./groups";

/**
 * Check a public website's TLS for post-quantum readiness. Never connects to private,
 * loopback, link-local or other non-public addresses. Input errors and unreachable hosts
 * are reported in the result (`reachable: false`, `error`), not thrown.
 */
export async function checkDomain(host: string, opts?: DomainCheckOptions): Promise<DomainCheckResult> {
  return checkDomainWith(host, opts ?? {});
}
