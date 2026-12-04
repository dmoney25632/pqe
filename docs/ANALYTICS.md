# Analytics: who uses pqe, and how

Three sources, all anonymous. Nothing here identifies a person, and the CLI sends nothing.

| What | Where it comes from | Where to see it |
|---|---|---|
| Website visitors, pages, referrers, countries, devices, browsers, OS | Vercel Web Analytics (no cookies) | Vercel → project **pqe** → **Analytics** |
| Website checks, code scans, MCP connections and tool calls per day | `usage_daily` table in Postgres (Neon) | `npm run stats` |
| npm downloads (installs and `npx` runs) | npm's public download API | `npm run stats`, or npmjs.com/package/pqe-cli |
| GitHub stars, forks, views, clones, referrers | GitHub API (`gh`) | `npm run stats`, or the repo's Insights → Traffic |

## Set up (once)

### 1. Turn on Web Analytics

Vercel → project **pqe** → **Analytics** → **Enable**. The site already includes the `<Analytics />`
component; data appears after the next visit. The Hobby plan includes a monthly allowance of events.

### 2. Connect a database for tool usage

Vercel → project **pqe** → **Storage** → **Create Database** → **Neon** (free plan is plenty) → connect it
to the **pqe** project for Production. Vercel adds `DATABASE_URL` to the project. Redeploy, and the
site starts counting; the `usage_daily` table is created automatically.

Any Postgres works: set `DATABASE_URL` yourself if you prefer another provider.

To read it locally, copy the connection string from Neon and run:

```bash
DATABASE_URL='postgres://…' npm run stats
```

## What is and isn't recorded

- **Recorded:** the date (UTC), a fixed event name (`check`, `scan`, `mcp:session`, `mcp:scan_code`, …),
  and a count. See `apps/web/src/lib/usage.ts`.
- **Never recorded:** IP addresses, domains checked, code scanned, tool arguments, user agents, cookies.
- **The CLI and local MCP server** (`npx pqe-cli …`) have no telemetry. npm's download count is the
  measure of their use.

The privacy page (`/privacy`) says the same in plain words. Keep it in step if this changes.
