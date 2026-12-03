import type { Finding, Language, MigrationGuide } from "@pqe/core";

export type GuidePart = { heading: string; code?: string; lang?: string; text?: string };

/** The parts of a migration guide the scanner UI needs to show a fix. */
export type GuideFix = {
  id: string;
  title: string;
  library: string;
  language: Language;
  from: string[];
  to: string[];
  maturity: MigrationGuide["maturity"];
  before?: GuidePart;
  after: GuidePart[];
};

/** JavaScript and TypeScript guides use the same APIs, so they count as an exact match. */
const SAME: Partial<Record<Language, Language>> = { typescript: "javascript" };

/** Languages close enough that one's guide fits the other. */
const FAMILY: Partial<Record<Language, string>> = {
  java: "jvm",
  kotlin: "jvm",
  c: "c",
  cpp: "c",
};

const KEM = /^(ml-kem|xwing)/;
const TLS_GROUP = /^(x25519mlkem|secp\d+r1mlkem)/;
const SIG = /^(ml-dsa|slh-dsa|x509-pq)/;
const STOP = new Set(["cfg", "tls", "snippet", "the", "and", "key", "crypto"]);

/**
 * The best migration guide for a finding, or undefined when no guide is written for this
 * algorithm in this language (the UI then links to the algorithm page instead).
 */
export function matchGuide(f: Finding, guides: GuideFix[]): GuideFix | undefined {
  const tokens = `${f.ruleId} ${f.file}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !STOP.has(t));
  let best: { g: GuideFix; score: number } | undefined;
  for (const g of guides) {
    if (!g.from.includes(f.algorithmId)) continue;
    let score: number;
    if (g.id === f.remediation.guideId) score = 1000;
    else if ((SAME[g.language] ?? g.language) === (SAME[f.language] ?? f.language)) score = 100;
    else if (FAMILY[g.language] && FAMILY[g.language] === FAMILY[f.language]) score = 60;
    else continue;
    if ((f.primitive === "signature" || f.primitive === "certificate") && g.to.some((t) => SIG.test(t))) score += 15;
    if ((f.primitive === "key-exchange" || f.primitive === "public-key-encryption") && g.to.some((t) => KEM.test(t))) score += 15;
    if (f.primitive === "protocol" && (/tls|ssh/.test(g.id) || g.to.some((t) => TLS_GROUP.test(t)))) score += 15;
    // Generic design-pattern guides are a fallback, not the concrete fix.
    if (/pattern/.test(g.id)) score -= 10;
    if (tokens.some((t) => g.id.includes(t))) score += 20;
    if (g.maturity === "ready") score += 2;
    if (!best || score > best.score) best = { g, score };
  }
  return best?.g;
}
