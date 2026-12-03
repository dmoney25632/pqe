/**
 * The public website. Every link pqe prints (CLI, MCP tool output, skill) is built from here.
 *
 * Set PQE_SITE_URL to override it. The website sets it to its own origin at build time (see
 * apps/web/src/lib/site-url.ts), so the hosted MCP server always links to the deployment it runs on.
 *
 * DEFAULT_SITE_URL is the live Vercel deployment. If the site moves to a custom domain, change this
 * one constant (and keep the old URL redirecting) before the next npm release.
 */
export const DEFAULT_SITE_URL = "https://pqe-indol.vercel.app";

/** The site origin, read on every call so PQE_SITE_URL can be set after this module loads. */
export function siteOrigin(): string {
  const fromEnv = typeof process !== "undefined" ? process.env.PQE_SITE_URL?.trim() : undefined;
  return (fromEnv || DEFAULT_SITE_URL).replace(/\/+$/, "");
}

/** The origin when this module loaded. Prefer siteOrigin() / siteUrl() in new code. */
export const SITE_URL = siteOrigin();

/** The hosted (remote, no-filesystem) MCP endpoint for ChatGPT / Claude.ai connectors. */
export const REMOTE_MCP_URL = `${SITE_URL}/api/mcp`;

/** Absolute URL for a site path, e.g. siteUrl("/learn") -> <origin>/learn */
export function siteUrl(path = "/"): string {
  return siteOrigin() + (path.startsWith("/") ? path : `/${path}`);
}

/** Learn article URL. */
export function learnUrl(slug?: string): string {
  return siteUrl(slug ? `/learn/${encodeURIComponent(slug)}` : "/learn");
}

/** Website page for checking a domain. */
export function checkUrl(host: string): string {
  return siteUrl(`/check?host=${encodeURIComponent(host)}`);
}
