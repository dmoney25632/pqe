#!/usr/bin/env node
/**
 * How pqe is being used, in one place. Run from the repo root: npm run stats
 *
 * - npm: downloads of pqe-cli (npx runs count too), from npm's public API.
 * - GitHub: stars, forks, and the last 14 days of views and clones (needs `gh` signed in as an owner).
 * - Website tools: daily checks, code scans and MCP tool calls, if DATABASE_URL points at the usage database.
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
  console.log(bold("\nWebsite tools · last 14 days"));
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    console.log(dim("  Set DATABASE_URL to the usage database to see checks, scans and MCP calls (see docs/ANALYTICS.md)."));
    return;
  }
  try {
    const { neon } = await import("@neondatabase/serverless");
    const sql = neon(url);
    const rows = await sql.query(
      `SELECT event, sum(n)::bigint AS total, sum(n) FILTER (WHERE day = (now() AT TIME ZONE 'utc')::date)::bigint AS today
         FROM usage_daily WHERE day > (now() AT TIME ZONE 'utc')::date - 14 GROUP BY event ORDER BY total DESC`,
    );
    if (!rows.length) return console.log(dim("  Nothing recorded yet."));
    const label = { check: "Website checks", scan: "Code scans (website)", "mcp:session": "MCP connections" };
    for (const r of rows) console.log(`  ${(label[r.event] ?? r.event.replace("mcp:", "MCP · ")).padEnd(28)} ${n(r.total).padStart(8)}  ${dim(`today ${n(r.today)}`)}`);
  } catch (e) {
    console.log(dim(`  Couldn't read usage: ${e.message}`));
  }
}

await npm();
github();
await usage();
console.log(dim("\nVisitors, pages, countries and devices: Vercel → project pqe → Analytics.\n"));
