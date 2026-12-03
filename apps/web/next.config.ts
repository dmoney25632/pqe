import path from "node:path";
import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const repoRoot = path.join(__dirname, "../..");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  transpilePackages: ["@pqe/core"],
  // The repo is a monorepo: trace files from the root so content/ and packages/ ship with functions.
  outputFileTracingRoot: repoRoot,
  turbopack: { root: repoRoot },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ];
  },
  // Learn articles (Markdown at the repo root) and OG fonts must be bundled with the server functions on Vercel.
  outputFileTracingIncludes: {
    "/learn": ["../../content/learn/**/*.md"],
    "/learn/[slug]": ["../../content/learn/**/*.md"],
    "/sitemap.xml": ["../../content/learn/**/*.md"],
    "/opengraph-image": ["./assets/fonts/**"],
    "/check/[host]/opengraph-image": ["./assets/fonts/**"],
    "/learn/[slug]/opengraph-image": ["./assets/fonts/**", "../../content/learn/**/*.md"],
  },
};

export default nextConfig;
