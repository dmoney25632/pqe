/**
 * Turn whatever someone typed ("https://Example.com/path", "example.com:8443", "  EXAMPLE.com ")
 * into a bare, lowercase, punycode hostname. Safe for client and server.
 */
export type ParsedHost = { host: string; port?: number } | { error: string };

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

export function parseHostInput(raw: string): ParsedHost {
  const input = raw.trim();
  if (!input) return { error: "Type a website address, like example.com." };
  if (input.length > 300) return { error: "That address is too long." };
  if (/\s/.test(input)) return { error: "Website addresses can't contain spaces." };

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(input) ? input : `https://${input}`);
  } catch {
    return { error: "That doesn't look like a website address. Try something like example.com." };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { error: "Only website addresses (https) can be checked." };
  }
  if (url.username || url.password) return { error: "Leave out usernames and passwords." };

  let host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (host.startsWith("[") && host.endsWith("]")) host = host.slice(1, -1);
  const port = url.port ? Number(url.port) : undefined;

  if (isIp(host)) return { host, port };
  if (!host.includes(".")) return { error: "Add the full domain, like example.com." };
  const labels = host.split(".");
  if (host.length > 253 || !labels.every((l) => LABEL.test(l))) {
    return { error: "That domain name isn't valid." };
  }
  if (/^\d+$/.test(labels[labels.length - 1]!)) return { error: "That domain name isn't valid." };
  return { host, port };
}

export function isIp(host: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || (host.includes(":") && /^[0-9a-f:.]+$/i.test(host));
}

/** For URLs like /check/example.com — the host is already clean. */
export function hostToPath(host: string, port?: number): string {
  return `/check/${encodeURIComponent(host)}${port && port !== 443 ? `?port=${port}` : ""}`;
}
