import path from "node:path";
import type { NextConfig } from "next";
import { resolveSiteUrl } from "./src/lib/site-url";

const isDev = process.env.NODE_ENV !== "production";

/**
 * Content Security Policy. Next.js (App Router) streams its RSC payload in inline <script> tags and
 * next-themes sets the theme with an inline script, so script-src needs 'unsafe-inline' unless we
 * switch every page to per-request nonces (which would make all pages dynamic). Everything else is
 * locked to our own origin: no third-party scripts, frames, plugins or form targets. Dev mode adds
 * 'unsafe-eval' and websockets for React Refresh / HMR.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "manifest-src 'self'",
  "worker-src 'self' blob:",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const repoRoot = path.join(__dirname, "../..");

/** Public origin of this deployment, resolved once (see src/lib/site-url.ts) and inlined below. */
const siteUrl = resolveSiteUrl(process.env);

/** The Learn Markdown, relative to this app. Traced into every function that may read it at runtime. */
const LEARN_MD = "../../content/learn/**/*.md";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  transpilePackages: ["@pqe/core"],
  // The repo is a monorepo: trace files from the root so content/ and packages/ ship with functions.
  outputFileTracingRoot: repoRoot,
  turbopack: { root: repoRoot },
  // One source of truth for the site URL: app code (src/lib/site.ts) and @pqe/core (links in the
  // hosted MCP server's tool output) both read process.env.PQE_SITE_URL, inlined at build time.
  env: { PQE_SITE_URL: siteUrl },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ];
  },
  // Learn articles (Markdown at the repo root) and OG fonts are read with fs at runtime, which the
  // tracer can't see, so list them for every function that may need them on Vercel. On Vercel the
  // function's cwd is <root>/apps/web and these land at <root>/content/learn, which is where
  // packages/core/src/mcp/learn.ts and src/lib/learn.ts look (cwd/../../content/learn).
  outputFileTracingIncludes: {
    "/api/mcp": [LEARN_MD], // MCP resources (pqe://learn/...) and the learn tool
    "/learn": [LEARN_MD],
    "/learn/[slug]": [LEARN_MD],
    "/learn/algorithms/[id]": [LEARN_MD],
    "/check/[host]": [LEARN_MD], // "next steps" links to Learn articles
    "/sitemap.xml": [LEARN_MD],
    "/opengraph-image": ["./assets/fonts/**"],
    "/check/[host]/opengraph-image": ["./assets/fonts/**"],
    "/learn/[slug]/opengraph-image": ["./assets/fonts/**", LEARN_MD],
  },
};

export default nextConfig;
