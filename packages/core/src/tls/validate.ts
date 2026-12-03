/**
 * Input validation and SSRF protection for the domain checker.
 *
 * The checker runs as a public web API, so a caller must not be able to make it
 * connect to our own network: loopback, private ranges, link-local (cloud metadata
 * at 169.254.169.254), CGNAT, and the IPv6 equivalents are refused. We resolve the
 * name once, check *every* address, and then connect to the checked IP directly
 * (SNI still carries the hostname), so a second DNS answer can't swap in a private IP.
 */
import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";
import { domainToASCII } from "node:url";

export class HostInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HostInputError";
  }
}

/**
 * Turn user input ("https://Bank.example/login?x=1", "bücher.de", "[2606:4700::1]:8443")
 * into a bare ASCII hostname or IP literal. Scheme, credentials, port, path, query and
 * fragment are stripped. IDNs become punycode. Numeric IPv4 shorthands that browsers
 * accept (2130706433, 0x7f.1, 127.1) are normalised to dotted quads so they are checked.
 */
export function normalizeHost(input: string): string {
  if (typeof input !== "string") throw new HostInputError("Host must be a string.");
  let s = input.trim();
  if (!s) throw new HostInputError("Enter a domain name, like example.com.");
  if (s.length > 2048) throw new HostInputError("That input is too long.");
  // Bare IPv6 without brackets ("::1", "2606:4700::1").
  if (isIP(s) === 6) s = `[${s}]`;
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(s);
  if (hasScheme && !/^https?:\/\//i.test(s)) {
    throw new HostInputError("Only web addresses (http/https) or bare domain names are supported.");
  }
  let url: URL;
  try {
    // Parsing as a special (http) URL gives us WHATWG host normalisation: lower-casing,
    // IDN -> punycode, IPv4 number forms -> dotted quad, IPv6 compression.
    url = new URL(hasScheme ? s : `https://${s}`);
  } catch {
    throw new HostInputError(`"${input.trim().slice(0, 100)}" isn't a valid domain name.`);
  }
  let host = url.hostname;
  if (host.startsWith("[") && host.endsWith("]")) {
    const v6 = host.slice(1, -1);
    if (isIP(v6) !== 6) throw new HostInputError("Invalid IPv6 address.");
    return v6;
  }
  if (host.endsWith(".")) host = host.slice(0, -1);
  if (isIP(host) === 4) return host;
  const ascii = domainToASCII(host);
  if (!ascii) throw new HostInputError(`"${host}" isn't a valid domain name.`);
  if (ascii.length > 253) throw new HostInputError("Domain name is too long.");
  const labels = ascii.split(".");
  for (const label of labels) {
    if (!/^[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9])?$/.test(label)) {
      throw new HostInputError(`"${host}" isn't a valid domain name.`);
    }
  }
  if (labels.length < 2) throw new HostInputError(`"${host}" isn't a public domain name. Use a full name like example.com.`);
  const tld = labels[labels.length - 1]!;
  if (/^[0-9]+$/.test(tld)) throw new HostInputError(`"${host}" isn't a valid domain name.`);
  if (["localhost", "local", "internal", "intranet", "lan", "home", "corp", "localdomain", "arpa", "test", "invalid", "example"].includes(tld)) {
    throw new HostInputError(`"${host}" is a private or reserved name and can't be checked.`);
  }
  return ascii;
}

/** 4 bytes for a dotted-quad IPv4 string, or undefined. */
export function parseIPv4(s: string): number[] | undefined {
  if (isIP(s) !== 4) return undefined;
  return s.split(".").map((x) => Number(x));
}

/** 16 bytes for an IPv6 string (with optional embedded IPv4 tail and zone id), or undefined. */
export function parseIPv6(input: string): number[] | undefined {
  const s = input.replace(/%.*$/, "");
  if (isIP(s) !== 6) return undefined;
  let head = s;
  let tail4: number[] = [];
  const lastColon = s.lastIndexOf(":");
  const maybe4 = s.slice(lastColon + 1);
  if (maybe4.includes(".")) {
    const v4 = parseIPv4(maybe4);
    if (!v4) return undefined;
    tail4 = v4;
    head = s.slice(0, lastColon + 1) + "0:0"; // placeholder words, replaced below
  }
  const [left, right] = head.includes("::") ? head.split("::") : [head, undefined];
  const lw = left ? left.split(":").filter((x) => x !== "") : [];
  const rw = right !== undefined ? right.split(":").filter((x) => x !== "") : [];
  const fill = 8 - lw.length - rw.length;
  if (right === undefined && fill !== 0) return undefined;
  const words = [...lw, ...Array(Math.max(fill, 0)).fill("0"), ...rw].map((w) => parseInt(w, 16));
  if (words.length !== 8 || words.some((w) => Number.isNaN(w))) return undefined;
  const bytes = words.flatMap((w) => [w >> 8, w & 0xff]);
  if (tail4.length === 4) bytes.splice(12, 4, ...tail4);
  return bytes;
}

function inV4(ip: number[], base: [number, number, number, number], bits: number): boolean {
  const a = ((ip[0]! << 24) | (ip[1]! << 16) | (ip[2]! << 8) | ip[3]!) >>> 0;
  const b = ((base[0] << 24) | (base[1] << 16) | (base[2] << 8) | base[3]) >>> 0;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (a & mask) === (b & mask);
}

/** Non-public IPv4 ranges (RFC 6890 special-purpose registry and friends). */
const V4_BLOCKED: [[number, number, number, number], number, string][] = [
  [[0, 0, 0, 0], 8, "this-network"],
  [[10, 0, 0, 0], 8, "private"],
  [[100, 64, 0, 0], 10, "carrier-grade NAT"],
  [[127, 0, 0, 0], 8, "loopback"],
  [[169, 254, 0, 0], 16, "link-local / cloud metadata"],
  [[172, 16, 0, 0], 12, "private"],
  [[192, 0, 0, 0], 24, "IETF protocol assignments"],
  [[192, 0, 2, 0], 24, "documentation"],
  [[192, 88, 99, 0], 24, "6to4 relay"],
  [[192, 168, 0, 0], 16, "private"],
  [[198, 18, 0, 0], 15, "benchmarking"],
  [[198, 51, 100, 0], 24, "documentation"],
  [[203, 0, 113, 0], 24, "documentation"],
  [[224, 0, 0, 0], 4, "multicast"],
  [[240, 0, 0, 0], 4, "reserved / broadcast"],
];

/** Why an IP address may not be probed, or undefined if it is a public unicast address. */
export function blockedReason(ip: string): string | undefined {
  const v4 = parseIPv4(ip);
  if (v4) {
    for (const [base, bits, why] of V4_BLOCKED) if (inV4(v4, base, bits)) return why;
    return undefined;
  }
  const b = parseIPv6(ip);
  if (!b) return "not an IP address";
  const zero = (from: number, to: number) => b.slice(from, to).every((x) => x === 0);
  if (zero(0, 16)) return "unspecified";
  if (zero(0, 15) && b[15] === 1) return "loopback";
  // IPv4-mapped ::ffff:a.b.c.d and IPv4-compatible ::a.b.c.d: judge by the embedded IPv4.
  if (zero(0, 10) && ((b[10] === 0xff && b[11] === 0xff) || (b[10] === 0 && b[11] === 0))) {
    return blockedReason(b.slice(12).join(".")) ?? (b[10] === 0 ? "IPv4-compatible (deprecated)" : undefined);
  }
  // IPv4-translated ::ffff:0:a.b.c.d (SIIT, RFC 2765): judge by the embedded IPv4 too.
  if (zero(0, 8) && b[8] === 0xff && b[9] === 0xff && b[10] === 0 && b[11] === 0) {
    return blockedReason(b.slice(12).join(".")) ?? "IPv4-translated";
  }
  // NAT64 64:ff9b::/96 and 64:ff9b:1::/48 could reach internal IPv4 space via a translator.
  if (b[0] === 0x00 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b) return "NAT64";
  // 6to4 2002::/16 embeds an IPv4 address in bytes 2..5.
  if (b[0] === 0x20 && b[1] === 0x02) return blockedReason(b.slice(2, 6).join(".")) ?? undefined;
  if (b[0] === 0x01 && b[1] === 0x00 && zero(2, 8)) return "discard-only";
  if (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0x0d && b[3] === 0xb8) return "documentation";
  if (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0x00 && b[3] === 0x00) return "Teredo";
  if ((b[0]! & 0xfe) === 0xfc) return "unique-local (private)";
  if (b[0] === 0xfe && (b[1]! & 0xc0) === 0x80) return "link-local";
  if (b[0] === 0xfe && (b[1]! & 0xc0) === 0xc0) return "site-local (deprecated)";
  if (b[0] === 0xff) return "multicast";
  return undefined;
}

/**
 * TLS ports a shared, public checker may probe. Anything else stays CLI-only, so the hosted
 * website and MCP server can't be used as a general-purpose port scanner.
 */
export const PUBLIC_TLS_PORTS: readonly number[] = [443, 8443, 465, 563, 636, 853, 989, 990, 992, 993, 994, 995, 5061, 6697, 8883];

export function isPublicTlsPort(port: number): boolean {
  return PUBLIC_TLS_PORTS.includes(port);
}

export type LookupFn = (hostname: string) => Promise<{ address: string; family: number }[]>;

export const defaultLookup: LookupFn = (hostname) => dnsLookup(hostname, { all: true, verbatim: true });

export interface ResolvedTarget {
  /** Normalised hostname or IP literal. */
  host: string;
  /** The checked IP we will connect to. */
  ip: string;
  /** SNI to send; undefined when the input was an IP literal. */
  servername?: string;
  allAddresses: string[];
}

/**
 * Normalise, resolve and SSRF-check. Throws HostInputError for anything we refuse.
 * `allowPrivate` exists for tests against local servers only; the public API never sets it.
 */
export async function resolveTarget(
  input: string,
  opts: { lookup?: LookupFn; allowPrivate?: boolean } = {},
): Promise<ResolvedTarget> {
  const host = normalizeHost(input);
  let addresses: string[];
  if (isIP(host)) {
    addresses = [host];
  } else {
    let res: { address: string; family: number }[];
    try {
      res = await (opts.lookup ?? defaultLookup)(host);
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      throw new HostInputError(
        code === "ENOTFOUND" || code === "ENODATA"
          ? `Couldn't find "${host}" in DNS. Check the spelling.`
          : `DNS lookup for "${host}" failed (${code ?? "error"}).`,
      );
    }
    addresses = res.map((r) => r.address);
    if (addresses.length === 0) throw new HostInputError(`"${host}" has no DNS addresses.`);
  }
  if (!opts.allowPrivate) {
    for (const a of addresses) {
      const why = blockedReason(a);
      if (why) throw new HostInputError(`Refusing to check "${host}": it resolves to a non-public address (${why}).`);
    }
  }
  // Prefer IPv4: IPv6 connectivity is less universal on the probing side.
  const ip = addresses.find((a) => isIP(a) === 4) ?? addresses[0]!;
  return { host, ip, ...(isIP(host) ? {} : { servername: host }), allAddresses: addresses };
}
