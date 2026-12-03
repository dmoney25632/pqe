import { resolveSiteUrl } from "./site-url";

/**
 * The public origin of this deployment. next.config.ts resolves it once at build time (see
 * ./site-url.ts) and inlines it as PQE_SITE_URL; the fallback only runs outside Next (tests).
 * Never hard-code a domain anywhere else in the app: import SITE_URL / REMOTE_MCP_URL.
 */
export const SITE_URL: string =
  process.env.PQE_SITE_URL ||
  resolveSiteUrl({
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL,
    VERCEL_URL: process.env.VERCEL_URL,
    PORT: process.env.PORT,
  });
export const SITE_NAME = "pqe";
export const SITE_TITLE = "pqe — get ready for post-quantum cryptography";
export const SITE_DESCRIPTION =
  "Free, open-source tools to find quantum-vulnerable cryptography and fix it: check any website, scan your code, add pqe to your AI assistant, and learn what to do before 2030.";
export const GITHUB_URL = "https://github.com/dmoney25632/pqe";
/** The hosted MCP endpoint on this deployment. */
export const REMOTE_MCP_URL = `${SITE_URL}/api/mcp`;
/** One-click "Deploy your own" on Vercel (monorepo: the app lives in apps/web). */
export const VERCEL_DEPLOY_URL = `https://vercel.com/new/clone?repository-url=${encodeURIComponent(GITHUB_URL)}&root-directory=apps%2Fweb&project-name=pqe&repository-name=pqe`;
