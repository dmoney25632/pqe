/**
 * Raw-socket probes: send one hand-built ClientHello, read the server's first flight, hang up.
 */
import { Socket } from "node:net";
import { buildClientHello, type ClientHelloOptions } from "./clienthello";
import { expectedServerShareLength, makeKeyShare } from "./groups";
import { parseServerFlight, type ServerFlight } from "./serverhello";

export type ProbeOutcome =
  | { ok: true; flight: Exclude<ServerFlight, { kind: "incomplete" }> }
  /** Network-level failure: timeout, reset, closed without answering, refused. */
  | { ok: false; error: string; code: "timeout" | "closed" | "reset" | "refused" | "network" };

export interface ProbeTarget {
  ip: string;
  port: number;
  servername?: string;
  timeoutMs: number;
}

/** Send `hello` and return the parsed first flight. Never throws. */
export function sendHello(target: ProbeTarget, hello: Buffer): Promise<ProbeOutcome> {
  return new Promise((resolve) => {
    const sock = new Socket();
    let buf = Buffer.alloc(0);
    let done = false;
    const finish = (r: ProbeOutcome) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      sock.destroy();
      resolve(r);
    };
    const timer = setTimeout(
      () => finish({ ok: false, code: "timeout", error: `no answer within ${target.timeoutMs} ms` }),
      target.timeoutMs,
    );
    sock.on("error", (e: NodeJS.ErrnoException) => {
      const code = e.code === "ECONNRESET" ? "reset" : e.code === "ECONNREFUSED" ? "refused" : "network";
      finish({ ok: false, code, error: `${e.code ?? "error"}: ${e.message}` });
    });
    sock.on("data", (d: Buffer) => {
      buf = Buffer.concat([buf, d]);
      if (buf.length > 64 * 1024) return finish({ ok: true, flight: { kind: "garbage", reason: "response too large" } });
      const f = parseServerFlight(buf);
      if (f.kind !== "incomplete") finish({ ok: true, flight: f });
    });
    sock.on("end", () => {
      if (buf.length > 0) {
        const f = parseServerFlight(buf);
        if (f.kind !== "incomplete") return finish({ ok: true, flight: f });
      }
      finish({ ok: false, code: "closed", error: "server closed the connection without a TLS answer" });
    });
    sock.on("close", () => finish({ ok: false, code: "closed", error: "connection closed" }));
    sock.connect({ host: target.ip, port: target.port }, () => {
      sock.setNoDelay(true);
      sock.write(hello);
    });
  });
}

/**
 * What a key-exchange probe concluded.
 * - accepted: the server chose `group` (ServerHello key_share, or HRR asking for it).
 * - selected: the server chose some other group (only possible when we offered several).
 * - rejected: a TLS alert, or the server negotiated TLS <= 1.2 (no TLS 1.3 key_share at all).
 * - error:    we couldn't tell (network trouble, garbage, malformed reply).
 */
export interface GroupProbeResult {
  status: "chosen" | "rejected" | "error";
  /** Group the server chose (from ServerHello or HRR). */
  group?: number;
  viaHrr?: boolean;
  version?: number;
  cipherSuite?: number;
  detail: string;
}

export interface GroupProbeSpec {
  groups: number[];
  /** Groups to send key shares for (subset of `groups`). */
  shareGroups: number[];
}

export function interpretFlight(spec: GroupProbeSpec, out: ProbeOutcome): GroupProbeResult {
  if (!out.ok) return { status: "error", detail: out.error };
  const f = out.flight;
  switch (f.kind) {
    case "alert":
      return { status: "rejected", detail: `server sent alert ${f.name} (${f.description})` };
    case "garbage":
      return { status: "error", detail: f.reason };
    case "server_hello":
    case "hello_retry_request": {
      const viaHrr = f.kind === "hello_retry_request";
      if (f.version !== 0x0304) {
        return { status: "rejected", version: f.version, cipherSuite: f.cipherSuite, detail: `server negotiated version 0x${f.version.toString(16)}, not TLS 1.3` };
      }
      if (f.group === undefined) return { status: "error", version: f.version, detail: "TLS 1.3 reply without a key_share" };
      if (!spec.groups.includes(f.group)) {
        return { status: "error", version: f.version, detail: `server picked group 0x${f.group.toString(16)} that we never offered` };
      }
      if (!viaHrr) {
        if (!spec.shareGroups.includes(f.group)) {
          return { status: "error", version: f.version, detail: "server answered with a key share for a group we sent no share for" };
        }
        const want = expectedServerShareLength(f.group);
        if (want !== undefined && f.keyShareLength !== want) {
          return { status: "error", version: f.version, detail: `server key share has length ${f.keyShareLength}, expected ${want}` };
        }
      } else if (spec.shareGroups.includes(f.group)) {
        // RFC 8446 4.1.4: an HRR must not ask for a group the client already sent a share for.
        return { status: "error", version: f.version, detail: "server sent HelloRetryRequest for a group we already sent a share for" };
      }
      return {
        status: "chosen",
        group: f.group,
        viaHrr,
        version: f.version,
        cipherSuite: f.cipherSuite,
        detail: viaHrr ? "HelloRetryRequest selected this group" : "ServerHello selected this group",
      };
    }
  }
}

/** Probe key exchange: offer `spec.groups`, with real key shares for `spec.shareGroups`. */
export async function probeGroups(target: ProbeTarget, spec: GroupProbeSpec): Promise<GroupProbeResult> {
  const opts: ClientHelloOptions = {
    groups: spec.groups,
    keyShares: spec.shareGroups.map((group) => ({ group, keyExchange: makeKeyShare(group) })),
    mode: "tls13",
    ...(target.servername ? { serverName: target.servername } : {}),
  };
  const out = await sendHello(target, buildClientHello(opts));
  return interpretFlight(spec, out);
}

export interface LegacyProbeResult {
  /** true: server agreed to TLS 1.0/1.1. false: refused. undefined: couldn't tell. */
  accepts?: boolean;
  version?: number;
  detail: string;
}

export function interpretLegacy(out: ProbeOutcome): LegacyProbeResult {
  if (!out.ok) {
    // Many servers silently reset or close on a hello they won't serve. That is a refusal of
    // the legacy versions in practice, but we can't prove it, so only a reset/close counts
    // as "no" and a timeout stays unknown.
    if (out.code === "reset" || out.code === "closed") return { accepts: false, detail: out.error };
    return { detail: out.error };
  }
  const f = out.flight;
  if (f.kind === "alert") return { accepts: false, detail: `server refused with alert ${f.name}` };
  if (f.kind === "server_hello") {
    if (f.version === 0x0301 || f.version === 0x0302) return { accepts: true, version: f.version, detail: "server agreed to a legacy version" };
    return { accepts: false, version: f.version, detail: `server answered with version 0x${f.version.toString(16)}, which our legacy hello did not offer` };
  }
  if (f.kind === "hello_retry_request") return { accepts: false, detail: "server answered with a TLS 1.3 HelloRetryRequest" };
  return { detail: f.kind === "garbage" ? f.reason : "unexpected reply" };
}

/** Probe for TLS 1.0/1.1: a hello capped at TLS 1.1 with no TLS 1.3 extensions. */
export async function probeLegacy(target: ProbeTarget): Promise<LegacyProbeResult> {
  const hello = buildClientHello({
    groups: [0x001d, 0x0017, 0x0018],
    keyShares: [],
    mode: "legacy",
    ...(target.servername ? { serverName: target.servername } : {}),
  });
  return interpretLegacy(await sendHello(target, hello));
}
