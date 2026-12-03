/**
 * Orchestrates one domain check. Internal module: `checkDomainWith` takes test-only
 * hooks (allowPrivate, custom DNS lookup). The public entry point is `checkDomain` in index.ts,
 * which always blocks private/loopback/link-local targets.
 */
import type { DomainCheckOptions, DomainCheckResult } from "../types";
import { groupName, isPqGroup } from "./groups";
import { connectNodeTls } from "./nodetls";
import { probeGroups, probeLegacy, type GroupProbeResult, type ProbeTarget } from "./probe";
import { scoreDomain } from "./score";
import { versionName } from "./serverhello";
import { HostInputError, resolveTarget, type LookupFn } from "./validate";

export interface InternalHooks {
  /** Tests only: allow loopback/private targets. */
  allowPrivate?: boolean;
  lookup?: LookupFn;
  now?: () => Date;
}

const X25519MLKEM768 = 0x11ec;
/** Chrome-like offer: hybrid PQ first, then X25519, P-256, P-384; shares for the first two. */
export const BROWSER_OFFER = { groups: [0x11ec, 0x001d, 0x0017, 0x0018], shareGroups: [0x11ec, 0x001d] };

const single = (g: number) => ({ groups: [g], shareGroups: [g] });

export async function checkDomainWith(input: string, opts: DomainCheckOptions = {}, hooks: InternalHooks = {}): Promise<DomainCheckResult> {
  const now = hooks.now ?? (() => new Date());
  const checkedAt = now().toISOString();
  const port = opts.port ?? 443;
  const timeoutMs = opts.timeoutMs ?? 8000;
  const probeLegacyTls = opts.probeLegacy ?? true;

  const fail = (host: string, error: string): DomainCheckResult => ({
    host,
    port,
    checkedAt,
    reachable: false,
    error,
    pq: { x25519mlkem768: false, x25519kyber768Draft: false, otherGroups: [] },
    tls: { supportsTls13: false },
    score: 0,
    grade: "F",
    headline: "Couldn't check this site.",
    notes: [{ level: "info", title: "Check failed", detail: error }],
  });

  if (!Number.isInteger(port) || port < 1 || port > 65535) return fail(String(input).slice(0, 253), "Port must be a whole number from 1 to 65535.");
  if (!Number.isFinite(timeoutMs) || timeoutMs < 100 || timeoutMs > 60_000) return fail(String(input).slice(0, 253), "Timeout must be between 100 and 60000 ms.");

  let target;
  try {
    target = await resolveTarget(input, { ...(hooks.lookup ? { lookup: hooks.lookup } : {}), ...(hooks.allowPrivate ? { allowPrivate: true } : {}) });
  } catch (e) {
    if (e instanceof HostInputError) return fail(String(input).trim().slice(0, 253), e.message);
    throw e;
  }
  const pt: ProbeTarget = { ip: target.ip, port, timeoutMs, ...(target.servername ? { servername: target.servername } : {}) };

  const [browser, pqOnly, kyberDraft, p256mlkem, p384mlkem, nodeInfo, legacy] = await Promise.all([
    probeGroups(pt, BROWSER_OFFER),
    probeGroups(pt, single(X25519MLKEM768)),
    probeGroups(pt, single(0x6399)),
    probeGroups(pt, single(0x11eb)),
    probeGroups(pt, single(0x11ed)),
    connectNodeTls(target.ip, port, target.servername, timeoutMs, now()),
    probeLegacyTls ? probeLegacy(pt) : Promise.resolve(undefined),
  ]);

  const chose = (r: GroupProbeResult, g: number) => r.status === "chosen" && r.group === g;
  const anyTls13 = [browser, pqOnly, kyberDraft, p256mlkem, p384mlkem].some((r) => r.status === "chosen" && r.version === 0x0304);
  const reachable = nodeInfo.ok || [browser, pqOnly, kyberDraft, p256mlkem, p384mlkem].some((r) => r.status !== "error");
  if (!reachable) {
    return fail(target.host, `Couldn't connect to ${target.host}:${port} over TLS (${nodeInfo.error ?? browser.detail}).`);
  }

  const pqPreferred = browser.status === "chosen" && browser.group !== undefined && isPqGroup(browser.group);
  const x25519mlkem768 = chose(pqOnly, X25519MLKEM768) || chose(browser, X25519MLKEM768);
  const otherGroups: string[] = [];
  if (chose(p256mlkem, 0x11eb)) otherGroups.push(groupName(0x11eb));
  if (chose(p384mlkem, 0x11ed)) otherGroups.push(groupName(0x11ed));

  const extraNotes: DomainCheckResult["notes"] = [];
  let pqInconclusive: string | undefined;
  if (!x25519mlkem768 && browser.status === "error") {
    // We never learned what the server picks for a real-browser offer: don't claim either way.
    pqInconclusive = `the probe failed: ${browser.detail}`;
    if (nodeInfo.ok) {
      pqInconclusive += ". A normal-size TLS connection worked, so something on the path may be dropping large post-quantum handshakes";
    }
  } else if (!x25519mlkem768 && pqOnly.status === "error") {
    // The browser-like offer got a classical answer, so browsers don't get PQ here. Some servers
    // silently drop a hello whose only group they don't support; say so rather than hide it.
    extraNotes.push({
      level: "info",
      title: "PQ-only probe got no answer",
      detail: `When offered X25519MLKEM768 alone the server didn't answer (${pqOnly.detail}). Many servers do this for groups they don't support.`,
    });
  }

  // Cross-check with the local TLS stack when it can see the group (OpenSSL >= 3.5 offers X25519MLKEM768 by default).
  if (nodeInfo.ephemeralKeyName && /mlkem/i.test(nodeInfo.ephemeralKeyName) && !x25519mlkem768) {
    extraNotes.push({
      level: "info",
      title: "Probe disagreement",
      detail: `Our raw probe didn't see post-quantum key exchange, but a standard TLS connection negotiated ${nodeInfo.ephemeralKeyName}. The server may behave inconsistently across its machines.`,
    });
  }

  let acceptsLegacyTls: boolean | undefined;
  let legacyVersionName: string | undefined;
  if (legacy) {
    acceptsLegacyTls = legacy.accepts;
    // A reset/close only counts as "refused" if the server answered our modern hellos properly.
    if (acceptsLegacyTls === false && legacy.version === undefined && !nodeInfo.ok && browser.status === "error") acceptsLegacyTls = undefined;
    if (legacy.version !== undefined) legacyVersionName = versionName(legacy.version);
    if (acceptsLegacyTls === undefined) {
      extraNotes.push({ level: "info", title: "Legacy TLS probe inconclusive", detail: `We couldn't tell whether TLS 1.0/1.1 is accepted (${legacy.detail}).` });
    }
  }

  // The raw browser-like probe is the authority for version when it got an answer; Node's
  // handshake fills in the cipher (and the version when the raw probe failed).
  const version = nodeInfo.version ?? (browser.version !== undefined ? versionName(browser.version) : undefined);
  const supportsTls13 = anyTls13 || nodeInfo.version === "TLSv1.3";
  if (!nodeInfo.ok) {
    extraNotes.push({ level: "info", title: "Standard TLS connection failed", detail: `A standard TLS handshake failed (${nodeInfo.error}), so certificate details may be missing.` });
  }

  const negotiatedGroup = browser.status === "chosen" && browser.group !== undefined ? groupName(browser.group) : undefined;
  const pq: DomainCheckResult["pq"] = {
    x25519mlkem768,
    x25519kyber768Draft: chose(kyberDraft, 0x6399),
    otherGroups,
    ...(negotiatedGroup ? { negotiatedGroup } : {}),
    preferred: pqPreferred,
  };
  const tls: DomainCheckResult["tls"] = {
    ...(version ? { version } : {}),
    ...(nodeInfo.cipher ? { cipher: nodeInfo.cipher } : {}),
    supportsTls13,
    ...(acceptsLegacyTls !== undefined ? { acceptsLegacyTls } : {}),
  };

  const scored = scoreDomain({
    pq,
    tls,
    ...(nodeInfo.certificate ? { certificate: nodeInfo.certificate } : {}),
    pqPreferred,
    pqSupported: x25519mlkem768 || otherGroups.length > 0,
    ...(pqInconclusive ? { pqInconclusive } : {}),
    ...(nodeInfo.authorized !== undefined ? { certAuthorized: nodeInfo.authorized } : {}),
    ...(nodeInfo.authorizationError ? { certAuthorizationError: nodeInfo.authorizationError } : {}),
    legacyTested: probeLegacyTls,
    ...(legacyVersionName ? { legacyVersionName } : {}),
    extraNotes,
  });

  return {
    host: target.host,
    port,
    checkedAt,
    reachable: true,
    pq,
    tls,
    ...(nodeInfo.certificate
      ? { certificate: { ...nodeInfo.certificate, ...(nodeInfo.authorized !== undefined ? { trusted: nodeInfo.authorized } : {}) } }
      : {}),
    ...scored,
  };
}
