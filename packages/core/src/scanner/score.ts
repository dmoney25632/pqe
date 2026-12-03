/**
 * Quantum-readiness score (0-100) and grade.
 *
 * Penalty per severity uses diminishing returns, so the first critical finding
 * costs the most and a thousand info findings cost nothing:
 *
 *   penalty = 45 * (1 - e^(-critical/2)) + 30 * (1 - e^(-high/3))
 *           + 15 * (1 - e^(-medium/4))  + 10 * (1 - e^(-low/6))
 *   score   = round(100 - penalty)
 *
 * Findings in tests / fixtures / examples / vendored code count a quarter.
 * Caps: any critical finding in production code caps the score at 59 (grade D or F);
 *       any high finding in production code caps it at 74 (grade C at best).
 * Grades: A >= 90, B >= 75, C >= 60, D >= 40, F < 40.
 * Only info findings (safe / pq-safe inventory) => 100, grade A.
 */
import type { Finding, Primitive, QuantumRisk, ScanSummary, Severity } from "../types";

export function computeScore(findings: Finding[]): { score: number; grade: ScanSummary["grade"] } {
  const n: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  let prodCritical = false;
  let prodHigh = false;
  for (const f of findings) {
    n[f.severity] += f.inTestOrVendor ? 0.25 : 1;
    if (!f.inTestOrVendor && f.severity === "critical") prodCritical = true;
    if (!f.inTestOrVendor && f.severity === "high") prodHigh = true;
  }
  const p = (cap: number, count: number, k: number) => cap * (1 - Math.exp(-count / k));
  const penalty = p(45, n.critical, 2) + p(30, n.high, 3) + p(15, n.medium, 4) + p(10, n.low, 6);
  let score = Math.round(100 - penalty);
  if (prodCritical) score = Math.min(score, 59);
  if (prodHigh) score = Math.min(score, 74);
  score = Math.max(0, Math.min(100, score));
  return { score, grade: grade(score) };
}

export function grade(score: number): ScanSummary["grade"] {
  if (score >= 90) return "A";
  if (score >= 75) return "B";
  if (score >= 60) return "C";
  if (score >= 40) return "D";
  return "F";
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export function headline(findings: Finding[], filesScanned: number, suppressed = 0): string {
  const real = findings.filter((f) => !f.ruleId.startsWith("dep."));
  const broken = real.filter((f) => f.quantumRisk === "broken");
  const urgent = broken.filter((f) => (f.primitive === "key-exchange" || f.primitive === "public-key-encryption") && f.severity === "critical").length;
  const classic = real.filter((f) => f.quantumRisk === "classically-broken").length;
  const pq = findings.filter((f) => f.quantumRisk === "pq-safe").length;
  if (findings.length === 0 && suppressed > 0) return `No open findings in ${filesScanned} ${plural(filesScanned, "file", "files")}; ${suppressed} accepted ${plural(suppressed, "finding is", "findings are")} suppressed (pqe-ignore or baseline).`;
  if (findings.length === 0) return `No cryptography found in ${filesScanned} ${plural(filesScanned, "file", "files")}.`;
  if (broken.length > 0) {
    let s = `${broken.length} ${plural(broken.length, "place uses", "places use")} public-key crypto (RSA, elliptic curves or Diffie-Hellman) that a quantum computer could break`;
    if (urgent > 0) s += `; ${urgent} ${plural(urgent, "is", "are")} key exchange or encryption (urgent)`;
    if (classic > 0) s += `; ${classic} more ${plural(classic, "uses an algorithm", "use algorithms")} already broken today`;
    return s + ".";
  }
  if (classic > 0) return `No quantum-breakable public-key crypto found, but ${classic} ${plural(classic, "place uses an algorithm", "places use algorithms")} already broken today (such as MD5, SHA-1, DES or TLS 1.0).`;
  // Accepted findings still count towards the grade, so say so: otherwise "none found" sits next to a low grade.
  const none = suppressed > 0 ? "No open quantum-vulnerable cryptography" : "No quantum-vulnerable cryptography found";
  const accepted = suppressed > 0 ? ` ${suppressed} accepted ${plural(suppressed, "finding", "findings")} (pqe-ignore or baseline) still ${plural(suppressed, "counts", "count")} towards the grade.` : "";
  if (pq > 0) return `${none}, and ${pq} post-quantum ${plural(pq, "use was", "uses were")} detected.${accepted}`;
  return `${none} in ${filesScanned} ${plural(filesScanned, "file", "files")}.${accepted}`;
}

export function summarize(findings: Finding[], filesScanned: number, filesSkipped: number): ScanSummary {
  const bySeverity: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  const byRisk: Record<QuantumRisk, number> = { broken: 0, weakened: 0, "classically-broken": 0, safe: 0, "pq-safe": 0 };
  const byPrimitive: Partial<Record<Primitive, number>> = {};
  for (const f of findings) {
    bySeverity[f.severity]++;
    byRisk[f.quantumRisk]++;
    byPrimitive[f.primitive] = (byPrimitive[f.primitive] ?? 0) + 1;
  }
  const { score, grade } = computeScore(findings);
  return {
    filesScanned,
    filesSkipped,
    findings: findings.length,
    bySeverity,
    byRisk,
    byPrimitive,
    score,
    grade,
    headline: headline(findings, filesScanned),
  };
}
