# Deploy the website to Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fdmoney25632%2Fpqe&root-directory=apps%2Fweb&project-name=pqe&repository-name=pqe)

The website (`apps/web`) is a Next.js 15 app in an npm-workspaces monorepo. Project settings:

| Setting | Value |
|---|---|
| Framework Preset | Next.js |
| Root Directory | `apps/web` |
| Include files outside the root directory in the Build Step | **Enabled** (the app imports `packages/core` and reads `content/learn`) |
| Install Command | `cd ../.. && npm ci` (set in `apps/web/vercel.json`: installs all workspaces from the root lockfile) |
| Build Command | `next build` (`apps/web/vercel.json`; `@pqe/core` is compiled from source, nothing to prebuild) |
| Output Directory | default (`.next`) |
| Node.js Version | 20.x or later |

Function durations are set in the route files (`maxDuration`): `/api/check` 60 s, `/api/mcp` 60 s, `/api/scan` 30 s.
The Learn Markdown is traced into the functions that read it at runtime (`outputFileTracingIncludes` in
`apps/web/next.config.ts`), including the remote MCP server's `pqe://learn/...` resources.

Environment variables (all optional):

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | Public origin, e.g. `https://example.org`. Set it once you add a custom domain. Default: `https://$VERCEL_PROJECT_PRODUCTION_URL`, else `https://$VERCEL_URL`, else `http://localhost:3000`. Used for canonical URLs, the sitemap, the hosted MCP URL on the Install page and links in MCP tool output. Resolved at build time, so redeploy after changing it. |
| `TRUSTED_IP_HEADER` | Only if the app is **not** behind Vercel's edge: the header your proxy sets to the client IP (used for rate limiting). |
| `PQE_LEARN_DIR` | Absolute path to the Learn Markdown, if not at `<repo>/content/learn`. Not needed on Vercel. |

**Rate limits.** `/api/check`, `/api/scan` and `/api/mcp` have an in-memory rate limiter, but it is per
function instance, so on Vercel it is only a speed bump. In production add
[Vercel Firewall](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting) rate-limit rules
(Project → Firewall → Configure → New Rule → Rate Limit, keyed by IP):

| Rule | Request path | Limit |
|---|---|---|
| Website checker | equals `/api/check` | 10 per 60 s |
| Code scanner | equals `/api/scan` | 30 per 60 s |
| Hosted MCP server | equals `/api/mcp` | 60 per 60 s |

If your plan allows only one rule, use path starts with `/api/` at 30 per 60 s.
