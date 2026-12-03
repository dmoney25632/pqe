import type { DomainCheckResult } from "@pqe/core";

export type CheckErrorKind = "invalid" | "blocked" | "dns" | "timeout" | "unreachable" | "rate-limited" | "unavailable";

export type CheckResponse =
  | { ok: true; result: DomainCheckResult; cached: boolean }
  | { ok: false; kind: CheckErrorKind; message: string; retryAfter?: number };

/** Friendly copy for each failure, shown on the check page. */
export const CHECK_ERROR_COPY: Record<CheckErrorKind, { title: string; hint: string }> = {
  invalid: { title: "That address doesn't look right", hint: "Type just the domain, like example.com." },
  blocked: {
    title: "We can't check that address",
    hint: "Private, local and internal addresses are off-limits, so this tool can't be used to poke around inside networks. Use the CLI on your own machine for internal hosts.",
  },
  dns: { title: "We couldn't find that website", hint: "Check the spelling. The domain may not exist or may have no public address." },
  timeout: {
    title: "The website took too long to answer",
    hint: "It may be down, slow, or blocking automated connections. Try again in a minute.",
  },
  unreachable: {
    title: "We couldn't connect securely",
    hint: "The site didn't complete a TLS handshake with us. It may not serve HTTPS on this port, or it may block automated checks.",
  },
  "rate-limited": { title: "Slow down a little", hint: "You've run a lot of checks. Wait a moment and try again." },
  unavailable: {
    title: "The checker is warming up",
    hint: "Something went wrong on our side. Please try again shortly.",
  },
};
