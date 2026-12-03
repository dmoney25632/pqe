/**
 * The public website. Every link pqe prints (CLI, MCP tool output, skill) is built from here,
 * so if the domain changes this is the only line to edit.
 */
export const SITE_URL = "https://pqe.dev";

/** The hosted (remote, no-filesystem) MCP endpoint for ChatGPT / Claude.ai connectors. */
export const REMOTE_MCP_URL = `${SITE_URL}/api/mcp`;

/** Absolute URL for a site path, e.g. siteUrl("/learn") -> https://pqe.dev/learn */
export function siteUrl(path = "/"): string {
  return SITE_URL + (path.startsWith("/") ? path : `/${path}`);
}

/** Learn article URL. */
export function learnUrl(slug?: string): string {
  return siteUrl(slug ? `/learn/${encodeURIComponent(slug)}` : "/learn");
}

/** Website page for checking a domain. */
export function checkUrl(host: string): string {
  return siteUrl(`/check?host=${encodeURIComponent(host)}`);
}
