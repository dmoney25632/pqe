#!/usr/bin/env node
// Condense `pqe scan --json` output into a short, agent-friendly summary.
// Usage: node summarize.mjs scan.json [--limit 40]      (or pipe JSON on stdin)
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const li = args.indexOf("--limit");
const limit = li >= 0 ? Number(args[li + 1]) || 40 : 40;
const file = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--limit");
const r = JSON.parse(readFileSync(file ?? 0, "utf8"));
const order = ["critical", "high", "medium", "low", "info"];
const s = r.summary;

console.log(`Grade ${s.grade} (${s.score}/100): ${s.headline}`);
console.log(`${s.filesScanned} files, ${s.findings} findings: ` + order.filter((k) => s.bySeverity[k]).map((k) => `${s.bySeverity[k]} ${k}`).join(", "));
const sorted = [...r.findings].sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity) || a.inTestOrVendor - b.inTestOrVendor || a.file.localeCompare(b.file) || a.line - b.line);
let cur;
for (const f of sorted.slice(0, limit)) {
  if (f.severity !== cur) console.log(`\n${(cur = f.severity).toUpperCase()}`);
  console.log(`- ${f.file}:${f.line} ${f.title} [${f.algorithmId}, ${f.primitive}${f.inTestOrVendor ? ", test" : ""}]`);
  console.log(`  why: ${f.message}`);
  if (f.remediation?.summary) console.log(`  fix: ${f.remediation.summary}${f.remediation.guideId ? ` (guide ${f.remediation.guideId})` : ""}`);
}
if (sorted.length > limit) console.log(`\n... ${sorted.length - limit} more (use --limit).`);
console.log("\nInventory: " + r.inventory.map((i) => `${i.algorithmId} x${i.count}`).join(", "));
