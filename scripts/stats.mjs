#!/usr/bin/env node
/**
 * How pqe is being used, in one place. Run from the repo root: npm run stats
 *
 * - npm: downloads of pqe-cli (npx runs count too), from npm's public API.
 * - GitHub: stars, forks, and the last 14 days of views and clones (needs `gh` signed in as an owner).
 * - Website tools: daily checks, scans and MCP calls with their outcomes, and the latest feedback, if DATABASE_URL
 *   points at the usage database (`npm run stats` loads .env.local automatically).
 *
 * Website visitors, pages, countries and devices are in Vercel: project → Analytics.
 */
import { execFileSync } from "node:child_process";

const PKG = "pqe-cli";
const REPO = "dmoney25632/pqe";
const bold = (s) => (process.stdout.isTTY ? `\x1b[1m${s}\x1b[0m` : s);
const dim = (s) => (process.stdout.isTTY ? `\x1b[2m${s}\x1b[0m` : s);
const n = (x) => Number(x ?? 0).toLocaleString("en-US");

async function getJson(url) {
  const res = await fetch(url, { headers: { "user-agent": "pqe-stats" } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json();
}

async function npm() {
  console.log(bold(`\nnpm · ${PKG}`));
  try {
    const [day, week, month] = await Promise.all(
      ["last-day", "last-week", "last-month"].map((p) => getJson(`https://api.npmjs.org/downloads/point/${p}/${PKG}`)),
    );
    console.log(`  Downloads  yesterday ${n(day.downloads)} · last 7 days ${n(week.downloads)} · last 30 days ${n(month.downloads)}`);
    const range = await getJson(`https://api.npmjs.org/downloads/range/last-month/${PKG}`);
    const days = range.downloads.slice(-14);
    const max = Math.max(1, ...days.map((d) => d.downloads));
    for (const d of days) console.log(`  ${d.day}  ${"█".repeat(Math.round((d.downloads / max) * 30)).padEnd(30)} ${n(d.downloads)}`);
    console.log(dim("  Counts every install and npx run, including CI and mirrors. npm updates these about once a day."));
  } catch (e) {
    console.log(dim(`  Not available yet (${e.message}). New packages can take a day to show up.`));
  }
}

function gh(path) {
  return JSON.parse(execFileSync("gh", ["api", path], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
}

function github() {
  console.log(bold(`\nGitHub · ${REPO}`));
  try {
    const repo = gh(`repos/${REPO}`);
    console.log(`  Stars ${n(repo.stargazers_count)} · forks ${n(repo.forks_count)} · watchers ${n(repo.subscribers_count)} · open issues ${n(repo.open_issues_count)}`);
    const views = gh(`repos/${REPO}/traffic/views`);
    const clones = gh(`repos/${REPO}/traffic/clones`);
    console.log(`  Last 14 days  ${n(views.count)} views by ${n(views.uniques)} people · ${n(clones.count)} clones by ${n(clones.uniques)}`);
    const refs = gh(`repos/${REPO}/traffic/popular/referrers`);
    if (refs.length) console.log(`  Top referrers  ${refs.slice(0, 5).map((r) => `${r.referrer} (${n(r.uniques)})`).join(" · ")}`);
  } catch {
    console.log(dim("  Needs the GitHub CLI signed in as a repo owner: gh auth login"));
  }
}

async function usage() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    console.log(bold("\nWebsite tools"));
    console.log(dim("  Set DATABASE_URL to the usage database (it's in .env.local after `neon env pull`). See docs/ANALYTICS.md."));
    return;
  }
  const { neon } = await import("@neondatabase/serverless");
  const sql = neon(url);
  try {
    const rows = await sql.query(
      `SELECT event, detail, sum(n)::bigint AS total,
              coalesce(sum(n) FILTER (WHERE day = (now() AT TIME ZONE 'utc')::date), 0)::bigint AS today
         FROM usage_daily WHERE day > (now() AT TIME ZONE 'utc')::date - 30
        GROUP BY event, detail ORDER BY event, total DESC`,
    );
    const by = (e) => rows.filter((r) => r.event === e);
    const sum = (rs) => rs.reduce((a, r) => a + Number(r.total), 0);
    const line = (label, rs, fmt = (r) => r.detail) => {
      if (!rs.length) return;
      const total = sum(rs);
      console.log(`  ${label.padEnd(24)} ${n(total).padStart(7)}  ${dim(rs.slice(0, 8).map((r) => `${fmt(r)} ${Math.round((Number(r.total) / total) * 100)}%`).join(" · "))}`);
    };
    console.log(bold("\nWebsite tools · last 30 days"));
    if (!rows.length) console.log(dim("  Nothing recorded yet."));
    line("Website checks", by("check"), (r) => ({ pq: "post-quantum", classical: "classical only" })[r.detail] ?? r.detail);
    line("  grades", by("check:grade"), (r) => r.detail.toUpperCase());
    line("Code scans", by("scan"), (r) => `.${r.detail}`);
    line("  grades", by("scan:grade"), (r) => r.detail.toUpperCase());
    line("  issues found", by("scan:findings"));
    line("AI connections (MCP)", by("mcp:session"));
    line("AI tool calls (MCP)", by("mcp:tool"));
    line("Feedback", by("feedback"));

    const days = await sql.query(
      `SELECT day::text, sum(n) FILTER (WHERE event = 'check')::bigint AS checks, sum(n) FILTER (WHERE event = 'scan')::bigint AS scans,
              sum(n) FILTER (WHERE event = 'mcp:tool')::bigint AS mcp
         FROM usage_daily WHERE day > (now() AT TIME ZONE 'utc')::date - 14 GROUP BY day ORDER BY day`,
    );
    if (days.length) {
      console.log(dim("\n  day          checks   scans   AI calls"));
      for (const d of days) console.log(`  ${d.day}  ${n(d.checks).padStart(6)}  ${n(d.scans).padStart(6)}  ${n(d.mcp).padStart(9)}`);
    }

    const fb = await sql.query(
      `SELECT created_at, page, helpful, grade, comment, contact FROM feedback ORDER BY created_at DESC LIMIT 15`,
    );
    console.log(bold("\nLatest feedback"));
    if (!fb.length) console.log(dim("  None yet."));
    for (const f of fb) {
      const when = new Date(f.created_at).toISOString().slice(0, 16).replace("T", " ");
      console.log(`  ${when}  ${f.helpful ? "👍" : "👎"}  ${f.page}${f.grade ? ` (grade ${f.grade})` : ""}${f.contact ? dim(`  · ${f.contact}`) : ""}`);
      if (f.comment) console.log(`      “${String(f.comment).replace(/\s+/g, " ").slice(0, 300)}”`);
    }
  } catch (e) {
    console.log(dim(`  Couldn't read usage: ${e.message}${/does not exist/.test(e.message) ? " (tables are created on the first recorded event)" : ""}`));
  }
}

await npm();
github();
await usage();
console.log(dim("\nVisitors, pages, countries and devices: Vercel → project pqe → Analytics.\n"));
