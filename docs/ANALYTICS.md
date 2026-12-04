# Analytics: who uses pqe, and how

Three sources, all anonymous. Nothing here identifies a person, and the CLI sends nothing.

| What | Where it comes from | Where to see it |
|---|---|---|
| Website visitors, pages, referrers, countries, devices, browsers, OS | Vercel Web Analytics (no cookies) | Vercel → project **pqe** → **Analytics** |
| Website checks, code scans, MCP connections and tool calls per day, with outcomes (PQ yes/no, grades, file types, AI client) | `usage_daily` table in Postgres (Neon) | `npm run stats`, or query Neon |
| "Was this helpful?" answers and optional notes | `feedback` table in Postgres (Neon) | `npm run stats`, or query Neon |
| npm downloads (installs and `npx` runs) | npm's public download API | `npm run stats`, or npmjs.com/package/pqe-cli |
| GitHub stars, forks, views, clones, referrers | GitHub API (`gh`) | `npm run stats`, or the repo's Insights → Traffic |

## Set up (once)

### 1. Turn on Web Analytics

Vercel → project **pqe** → **Analytics** → **Enable**. The site already includes the `<Analytics />`
component; data appears after the next visit. The Hobby plan includes a monthly allowance of events.

### 2. Connect the database

The repo is linked to a Neon project (`neon.ts`, `.neon`). `neon login`, then `neon env pull` writes
`DATABASE_URL` to `.env.local` (git-ignored). In Vercel → project **pqe** → **Settings** →
**Environment Variables**, add `DATABASE_URL` for Production with the same value, then redeploy.
The tables are created automatically on the first event.

Any Postgres works: set `DATABASE_URL` yourself if you prefer another provider.

Then `npm run stats` reads `.env.local` and shows everything, or open the tables in the Neon console
(**Tables** or **SQL Editor**).

## What is and isn't recorded

- **Recorded (usage_daily):** the date (UTC), a fixed event name, one short cleaned label and a count:
  - `check`: `pq` / `classical` / why it failed · `check:grade`: A–F
  - `scan`: file extension · `scan:grade`: A–F · `scan:findings`: `0`, `1-5`, `6-20`, `21+`
  - `mcp:session`: the MCP client's own name (`claude-ai`, `cursor`…) · `mcp:tool`: tool name
  - `feedback`: page and thumbs up/down
- **Recorded (feedback):** time, page, thumbs up/down, grade on screen, and the note and contact the person
  typed, if any. See `apps/web/src/lib/usage.ts` and `apps/web/src/app/api/feedback/route.ts`.
- **Never recorded:** IP addresses, domains checked, code scanned, tool arguments, user agents, cookies.
- **The CLI and local MCP server** (`npx pqe-cli …`) have no telemetry. npm's download count is the
  measure of their use.

## Useful queries

```sql
-- What people do, last 30 days
SELECT event, detail, sum(n) FROM usage_daily WHERE day > current_date - 30 GROUP BY 1, 2 ORDER BY 1, 3 DESC;
-- Share of checked sites already using post-quantum key exchange
SELECT round(100.0 * sum(n) FILTER (WHERE detail = 'pq') / nullif(sum(n) FILTER (WHERE detail IN ('pq','classical')), 0), 1) AS pct_pq
  FROM usage_daily WHERE event = 'check';
-- Every note people left, newest first
SELECT created_at, page, helpful, grade, comment, contact FROM feedback WHERE comment IS NOT NULL ORDER BY created_at DESC;
```

The privacy page (`/privacy`) says the same in plain words. Keep it in step if this changes.
