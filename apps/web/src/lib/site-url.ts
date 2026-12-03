/**
 * Resolves the website's public origin. This is the single source of truth: next.config.ts calls it
 * at build time and inlines the result as process.env.PQE_SITE_URL, which both this app and
 * @pqe/core (tool output of the hosted MCP server) read.
 *
 * Order: NEXT_PUBLIC_SITE_URL (set it once you have a custom domain), then Vercel's production
 * domain, then the deployment's own URL, then localhost for local development.
 * No dependencies and no path aliases, so next.config.ts can import it.
 */
export type SiteUrlEnv = { readonly [key: string]: string | undefined } & {
  NEXT_PUBLIC_SITE_URL?: string;
  VERCEL_PROJECT_PRODUCTION_URL?: string;
  VERCEL_URL?: string;
  PORT?: string;
};

export function resolveSiteUrl(env: SiteUrlEnv): string {
  const clean = (u: string) => u.trim().replace(/\/+$/, "");
  const withScheme = (host: string) => (/^https?:\/\//i.test(host) ? host : `https://${host}`);
  if (env.NEXT_PUBLIC_SITE_URL?.trim()) return clean(withScheme(env.NEXT_PUBLIC_SITE_URL.trim()));
  // Previews use the production domain too: preview URLs are usually behind Vercel Authentication.
  if (env.VERCEL_PROJECT_PRODUCTION_URL?.trim()) return clean(withScheme(env.VERCEL_PROJECT_PRODUCTION_URL.trim()));
  if (env.VERCEL_URL?.trim()) return clean(withScheme(env.VERCEL_URL.trim()));
  return `http://localhost:${env.PORT?.trim() || "3000"}`;
}
