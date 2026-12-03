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

## Abuse protection

The site has three layers. The first two ship with the code; the third is one command.

**1. In the app** (`apps/web/src/lib/rate-limit.ts`, `LIMITS`). Every API route has a per-IP
budget per minute and per day, plus a cap across all clients, so a botnet using many IPs still
can't turn the checker into a scanner. MCP `check_domain` and `scan_code` calls are charged to the
checker's and scanner's budgets, so MCP is no way around them.

| Endpoint | Per IP | Per IP per day | All clients (per instance) |
|---|---|---|---|
| `/api/check` | 10 / min | 150 | 300 / min |
| `/api/scan` | 20 / min | 500 | 600 / min |
| `/api/mcp` | 60 / min | 3,000 | 1,500 / min |

Other guards: request bodies are size-capped while streaming; `/api/check` only checks public
addresses on standard TLS ports (no SSRF, no port scanning); results are cached for 10 minutes
and at most 20 checks run at once per instance; `/api/check` and `/api/scan` refuse cross-site
browser requests and anything that isn't `Content-Type: application/json`, so other sites can't
make their visitors' browsers use them.

**2. At Vercel's edge** (`apps/web/vercel.json`). Requests for scanner bait (`.php`, `wp-admin`,
`.env`, `.git`, `phpmyadmin` and so on) are denied before any function runs.

**3. Vercel Firewall rate limits.** Layer 1 counts per function instance; the Firewall counts
across all of them, at the edge, and blocks offenders for 5 minutes. Apply
[`docs/firewall.json`](firewall.json) once (it replaces the project's firewall config):

```bash
npx vercel login
npx vercel api "/v1/security/firewall/config?projectId=<project-id>&teamId=<team-id>" --method PUT --input docs/firewall.json
```

Or add the same rules by hand (Project → Firewall → Configure → New Rule → Rate Limit, keyed by IP):

| Rule | Request path | Limit |
|---|---|---|
| Website checker | equals `/api/check` | 10 per 60 s |
| Code scanner | equals `/api/scan` | 30 per 60 s |
| Hosted MCP server | equals `/api/mcp` | 60 per 60 s |

If your plan allows only one rate-limit rule, use path starts with `/api/` at 30 per 60 s. Under a
real attack, turn on **Attack Challenge Mode** in the Firewall tab; leave the managed
*Bot Protection* ruleset off or on *log*, because it challenges non-browser clients, and the MCP
server and CLI users are exactly that.
