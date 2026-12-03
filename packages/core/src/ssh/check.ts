/**
 * Orchestrates one SSH check: resolve and SSRF-check the host, connect to the checked IP, read the
 * identification string and KEXINIT, hang up, score. Internal module: `checkSshWith` takes test
 * hooks (custom DNS lookup, clock). The public entry point is `checkSsh` in index.ts.
 */
import { Socket, isIP } from "node:net";
import type { SshCheckOptions, SshCheckResult } from "../types";
import { VERSION } from "../version";
import { defaultLookup, HostInputError, resolveTarget, type LookupFn, type ResolvedTarget } from "../tls/validate";
import { classifyKex, findWeak, isKexMarker, isStrictKexMarker, terrapinExposed } from "./algorithms";
import { parseIdentification, parseServerHello, MAX_PACKET_LENGTH, type KexInit } from "./protocol";
import { scoreSsh } from "./score";

export interface InternalHooks {
  lookup?: LookupFn;
  now?: () => Date;
}

/** Our identification string. Kept short and free of anything about the user. */
export const CLIENT_IDENT = `SSH-2.0-pqe_${VERSION}\r\n`;

/** "ssh://user@host:2222", "user@host", "host:2222", "[2001:db8::1]:22", "2001:db8::1" -> host (+ port). */
export function parseSshTarget(input: string): { host: string; port?: number } {
  if (typeof input !== "string") throw new HostInputError("Host must be a string.");
  let s = input.trim();
  if (!s) throw new HostInputError("Enter a host name, like example.com.");
  if (s.length > 2048) throw new HostInputError("That input is too long.");
  let port: number | undefined;
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(s);
  if (scheme) {
    if (!/^(ssh|sftp)$/i.test(scheme[1]!)) throw new HostInputError("Use a host name, host:port or an ssh:// address.");
    s = s.slice(scheme[0].length).replace(/[/?#].*$/, "");
  }
  // Drop "user@" (we never log in, so the user name is irrelevant and shouldn't be echoed).
  const at = s.lastIndexOf("@");
  if (at >= 0) s = s.slice(at + 1);
  if (isIP(s) === 6) return { host: s };
  const m = /^\[([^\]]+)\](?::(\d{1,5}))?$/.exec(s) ?? /^([^:\[\]]+):(\d{1,5})$/.exec(s);
  if (m) {
    s = m[1]!;
    if (m[2]) port = Number(m[2]);
  }
  s = s.replace(/\.$/, "").toLowerCase();
  if (!s || /[\s/]/.test(s)) throw new HostInputError(`"${input.trim().slice(0, 100)}" isn't a valid host name.`);
  return { host: s, ...(port !== undefined ? { port } : {}) };
}

/** Like the TLS checker's resolveTarget, but with allowPrivate also accepts single-label/internal names. */
async function resolveSshTarget(host: string, allowPrivate: boolean, lookup: LookupFn | undefined): Promise<ResolvedTarget> {
  try {
    return await resolveTarget(host, { ...(lookup ? { lookup } : {}), ...(allowPrivate ? { allowPrivate: true } : {}) });
  } catch (e) {
    const internalName = /^[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9])?(?:\.[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9])?)*$/.test(host) && host.length <= 253;
    if (!(e instanceof HostInputError) || !allowPrivate || !internalName || !/private|reserved|public domain name/.test(e.message)) throw e;
    let res: { address: string }[];
    try {
      res = await (lookup ?? defaultLookup)(host);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      throw new HostInputError(code === "ENOTFOUND" || code === "ENODATA" ? `Couldn't find "${host}" in DNS.` : `DNS lookup for "${host}" failed (${code ?? "error"}).`);
    }
    const all = res.map((r) => r.address);
    if (!all.length) throw new HostInputError(`"${host}" has no addresses.`);
    return { host, ip: all.find((a) => isIP(a) === 4) ?? all[0]!, servername: host, allAddresses: all };
  }
}

type ReadOutcome =
  | { ok: true; ident: { line: string; software: string }; kexinit: KexInit }
  | { ok: false; error: string; banner?: string; software?: string };

/** Connect, exchange identification strings, read KEXINIT, hang up. Never throws. */
export function readServerKexInit(ip: string, port: number, timeoutMs: number): Promise<ReadOutcome> {
  return new Promise((resolve) => {
    const sock = new Socket();
    let buf = Buffer.alloc(0);
    let done = false;
    let banner: { line: string; software: string } | undefined;
    const finish = (r: ReadOutcome) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      sock.destroy();
      resolve(r);
    };
    const partial = () => (banner ? { banner: banner.line, software: banner.software } : {});
    const timer = setTimeout(
      () => finish({ ok: false, error: banner ? `the server sent its banner but no key exchange offer within ${timeoutMs} ms` : `no SSH answer within ${timeoutMs} ms`, ...partial() }),
      timeoutMs,
    );
    const handle = (final: boolean) => {
      const r = parseServerHello(buf);
      if (r.kind === "incomplete") {
        // Remember the banner as soon as we have it, for a useful message if the packet never comes.
        if (!banner) {
          const ident = parseIdentification(buf);
          if (ident.kind === "ok") banner = { line: ident.line, software: ident.software };
        }
        if (final) finish({ ok: false, error: "the server closed the connection before sending its key exchange offer", ...partial() });
        return;
      }
      if (r.kind === "error") {
        if (r.ident) banner = { line: r.ident.line, software: r.ident.software };
        return finish({ ok: false, error: r.reason, ...partial() });
      }
      finish({ ok: true, ident: { line: r.ident.line, software: r.ident.software }, kexinit: r.kexinit });
    };
    sock.on("error", (e: NodeJS.ErrnoException) => {
      const what =
        e.code === "ECONNREFUSED"
          ? "connection refused: nothing is listening on that port"
          : e.code === "ECONNRESET"
            ? "the server reset the connection"
            : e.code === "EHOSTUNREACH" || e.code === "ENETUNREACH"
              ? "host unreachable"
              : `${e.code ?? "network error"}`;
      finish({ ok: false, error: what, ...partial() });
    });
    sock.on("data", (d: Buffer) => {
      buf = Buffer.concat([buf, d]);
      if (buf.length > MAX_PACKET_LENGTH + 64 * 1024) return finish({ ok: false, error: "the server sent too much data", ...partial() });
      handle(false);
    });
    sock.on("end", () => handle(true));
    sock.on("close", () => finish({ ok: false, error: "connection closed", ...partial() }));
    sock.connect({ host: ip, port }, () => {
      sock.setNoDelay(true);
      // RFC 4253 §4.2: both sides send their identification string when the connection is established.
      sock.write(CLIENT_IDENT);
    });
  });
}

export async function checkSshWith(input: string, opts: SshCheckOptions = {}, hooks: InternalHooks = {}): Promise<SshCheckResult> {
  const now = hooks.now ?? (() => new Date());
  const checkedAt = now().toISOString();
  let port = opts.port;
  const timeoutMs = opts.timeoutMs ?? 8000;

  const fail = (host: string, error: string, extra: Partial<SshCheckResult> = {}): SshCheckResult => ({
    host,
    port: port ?? 22,
    checkedAt,
    reachable: false,
    error,
    ...extra,
    pq: { mlkem768x25519: false, sntrup761x25519: false, otherPqKex: [], offered: false },
    kexAlgorithms: [],
    hostKeyAlgorithms: [],
    ciphers: [],
    macs: [],
    strictKex: false,
    weak: [],
    score: 0,
    grade: "F",
    headline: "Couldn't check this SSH server.",
    notes: [{ level: "info", title: "Check failed", detail: error }],
  });

  let parsed;
  try {
    parsed = parseSshTarget(input);
  } catch (e) {
    if (e instanceof HostInputError) return fail(String(input).trim().slice(0, 253), e.message);
    throw e;
  }
  port ??= parsed.port ?? 22;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return fail(parsed.host, "Port must be a whole number from 1 to 65535.");
  if (!Number.isFinite(timeoutMs) || timeoutMs < 100 || timeoutMs > 60_000) return fail(parsed.host, "Timeout must be between 100 and 60000 ms.");

  let target: ResolvedTarget;
  try {
    target = await resolveSshTarget(parsed.host, opts.allowPrivate === true, hooks.lookup);
  } catch (e) {
    if (e instanceof HostInputError) {
      const hint = /non-public|private or reserved|public domain name/.test(e.message) && !opts.allowPrivate ? " (On your own machine, `pqe ssh --allow-private` checks internal hosts.)" : "";
      return fail(parsed.host, e.message + hint);
    }
    throw e;
  }

  const r = await readServerKexInit(target.ip, port, timeoutMs);
  if (!r.ok) {
    return fail(target.host, `Couldn't read the SSH key exchange offer from ${target.host}:${port} (${r.error}).`, {
      ...(r.banner ? { banner: r.banner } : {}),
      ...(r.software ? { software: r.software } : {}),
    });
  }

  const k = r.kexinit;
  const strictKex = k.kexAlgorithms.some(isStrictKexMarker);
  const kexAlgorithms = k.kexAlgorithms.filter((n) => !isKexMarker(n));
  const hostKeyAlgorithms = k.serverHostKeyAlgorithms;
  const ciphers = [...new Set([...k.encryptionServerToClient, ...k.encryptionClientToServer])];
  const macs = [...new Set([...k.macServerToClient, ...k.macClientToServer])];
  const cls = classifyKex(kexAlgorithms);
  const pq: SshCheckResult["pq"] = { ...cls, offered: cls.mlkem768x25519 || cls.sntrup761x25519 || cls.otherPqKex.length > 0 };
  const weak = findWeak({ kex: kexAlgorithms, hostKey: hostKeyAlgorithms, ciphers, macs });
  const terrapin = terrapinExposed(ciphers, macs, strictKex);

  const scored = scoreSsh({ host: target.host, port, software: r.ident.software, pq, hostKeyAlgorithms, strictKex, terrapin, weak });
  return {
    host: target.host,
    port,
    checkedAt,
    reachable: true,
    banner: r.ident.line,
    software: r.ident.software,
    pq,
    kexAlgorithms,
    hostKeyAlgorithms,
    ciphers,
    macs,
    strictKex,
    weak,
    ...scored,
  };
}
