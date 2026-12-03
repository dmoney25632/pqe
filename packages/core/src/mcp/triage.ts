/**
 * Triage helpers shared by the scan summary and the readiness plan: what a finding's crypto is
 * actually used for, how urgent that is, the one replacement to recommend for that use, and the
 * migration guide that fits the finding's language.
 */
import { findMigrationGuides, getAlgorithm, getMigrationGuide } from "../knowledge";
import type { Finding, Language, MigrationGuide, Primitive, QuantumRisk } from "../types";

/** How the crypto is used, which decides the replacement (finer than Finding.primitive). */
export type Use =
  | "tls-kex"
  | "ssh-kex"
  | "key-exchange"
  | "encryption"
  | "protocol"
  | "signature"
  | "jwt"
  | "certificate"
  | "ssh-key"
  | "key-material"
  | "hash"
  | "symmetric"
  | "random"
  | "other";

/** Which part of the migration a finding belongs to, in the order to do the work. */
export type Section = "kex" | "legacy" | "signature" | "ssh" | "certificate" | "keys" | "symmetric" | "review" | "inventory";

export const SECTION_RANK: Record<Section, number> = {
  kex: 0,
  legacy: 1,
  signature: 2,
  certificate: 3,
  keys: 4,
  ssh: 5,
  symmetric: 6,
  review: 7,
  inventory: 8,
};

export const USE_LABEL: Record<Use, string> = {
  "tls-kex": "TLS key exchange",
  "ssh-kex": "SSH key exchange",
  "key-exchange": "key exchange in code",
  encryption: "encryption / key transport",
  protocol: "protocol config",
  signature: "signatures",
  jwt: "JWT signing",
  certificate: "certificates",
  "ssh-key": "SSH host/user keys",
  "key-material": "key material (keys in the repo)",
  hash: "hashing",
  symmetric: "symmetric encryption",
  random: "randomness",
  other: "other",
};

/** The minimal shape triage needs, so algorithm-only plan input works too. */
export interface UseInput {
  algorithmId: string;
  primitive: Primitive | "unknown";
  ruleId?: string;
  language?: Language;
  file?: string;
}

const SSH_RULE = /(^|[.\-_])(ssh|sshd|paramiko)([.\-_]|$)/i;
const TLS_RULE = /(^|[.\-_])(tls|ssl|groups|ecdhcurve|curvepreferences|sslcontext)([.\-_]|$)/i;

export function isSshAlgorithm(id: string): boolean {
  return /^ssh-(rsa|ecdsa|ed25519|ed448|dss|dsa)/.test(id);
}

export function useOf(f: UseInput): Use {
  const rule = f.ruleId ?? "";
  if (isSshAlgorithm(f.algorithmId)) return "ssh-key";
  if (f.algorithmId.startsWith("jwt-")) return "jwt";
  switch (f.primitive) {
    case "key-exchange":
      if (SSH_RULE.test(rule) || /(^|\/)ssh_?config|sshd_config/.test(f.file ?? "")) return "ssh-kex";
      if (TLS_RULE.test(rule) || f.language === "config") return "tls-kex";
      return "key-exchange";
    case "public-key-encryption":
      return "encryption";
    case "protocol":
      return "protocol";
    case "signature":
      return "signature";
    case "certificate":
      return "certificate";
    case "key-material":
      return "key-material";
    case "hash":
    case "mac":
    case "kdf":
      return "hash";
    case "symmetric-encryption":
      return "symmetric";
    case "random":
      return "random";
    default:
      return "other";
  }
}

export function sectionOf(risk: QuantumRisk | "unknown", use: Use): Section {
  if (risk === "safe" || risk === "pq-safe") return "inventory";
  if (risk === "classically-broken") return "legacy";
  if (risk === "weakened") return "symmetric";
  if (risk === "unknown") return "review";
  switch (use) {
    case "tls-kex":
    case "ssh-kex":
    case "key-exchange":
    case "encryption":
    case "protocol":
      return "kex";
    case "signature":
    case "jwt":
      return "signature";
    case "ssh-key":
      return "ssh";
    case "certificate":
      return "certificate";
    case "key-material":
      return "keys";
    default:
      return "review";
  }
}

/** The single replacement to recommend for this use (short, specific). */
export function recommendation(algorithmId: string, use: Use): string {
  switch (use) {
    case "tls-kex":
      return "X25519MLKEM768 (hybrid TLS group)";
    case "ssh-kex":
      return "mlkem768x25519-sha256 (OpenSSH 9.9+) / sntrup761x25519-sha512 kex";
    case "key-exchange":
      return "ML-KEM-768 hybrid with X25519";
    case "encryption":
      return "ML-KEM-768 KEM + AES-256-GCM";
    case "protocol":
      return algorithmId === "tls-legacy" ? "TLS 1.2+ (1.3 preferred) with X25519MLKEM768" : "TLS 1.3 with X25519MLKEM768";
    case "signature":
      return "ML-DSA-65";
    case "jwt":
      return "ML-DSA-65 when your JOSE library supports it; keep alg configurable";
    case "certificate":
      return "track CA support for ML-DSA certs; automate rotation";
    case "ssh-key":
      return "keep Ed25519 keys + PQ kex; no PQ SSH keys to deploy yet";
    case "key-material":
      return "depends on the key's use; move out of the repo";
    case "random":
      return "a CSPRNG";
    case "symmetric":
      return /aes|des|rc4|blowfish|idea|cast|seed/.test(algorithmId) ? "AES-256-GCM" : firstReplacement(algorithmId);
    default:
      return firstReplacement(algorithmId);
  }
}

function firstReplacement(algorithmId: string): string {
  const r = getAlgorithm(algorithmId)?.replacements[0];
  return r ? (getAlgorithm(r)?.name ?? r) : "";
}

// ------------------------------------------------------------------ guides

const KEM_TARGET = /^(ml-kem|x25519mlkem|secp256r1mlkem|xwing|ssh-mlkem)/;
const SIG_TARGET = /^(ml-dsa|slh-dsa|fn-dsa|x509-pq)/;
const GENERIC_GUIDES = new Set(["crypto-agility-pattern"]);

const SIBLING: Partial<Record<Language, Language[]>> = {
  javascript: ["typescript"],
  typescript: ["javascript"],
  kotlin: ["java"],
  cpp: ["c"],
  c: ["cpp"],
};

const MANIFEST_LANG: [RegExp, Language][] = [
  [/(^|\/)(package(-lock)?\.json|yarn\.lock|pnpm-lock\.yaml)$/, "javascript"],
  [/(^|\/)(requirements[^/]*\.txt|pyproject\.toml|Pipfile(\.lock)?|poetry\.lock)$/, "python"],
  [/(^|\/)go\.(mod|sum)$/, "go"],
  [/(^|\/)(pom\.xml|build\.gradle(\.kts)?)$/, "java"],
  [/(^|\/)Cargo\.(toml|lock)$/, "rust"],
  [/(^|\/)(composer\.json|composer\.lock)$/, "php"],
  [/(^|\/)(Gemfile(\.lock)?)$/, "ruby"],
  [/\.csproj$|(^|\/)packages\.config$/, "csharp"],
];

/** The finding's language, with dependency manifests mapped to their ecosystem. */
export function effectiveLanguage(f: { language?: Language; file?: string }): Language | undefined {
  if (f.language === "dependency" && f.file) {
    for (const [re, l] of MANIFEST_LANG) if (re.test(f.file)) return l;
  }
  return f.language;
}

function wantsKem(use: Use): boolean {
  return use === "tls-kex" || use === "ssh-kex" || use === "key-exchange" || use === "encryption" || use === "protocol";
}
function wantsSig(use: Use): boolean {
  return use === "signature" || use === "jwt" || use === "certificate";
}

function candidates(algorithmId: string): MigrationGuide[] {
  let gs = findMigrationGuides({ algorithmId });
  if (!gs.length) {
    const base = algorithmId.replace(/-[0-9]+.*$/, "");
    if (base !== algorithmId) gs = findMigrationGuides({ algorithmId: base });
  }
  return gs;
}

function langScore(g: MigrationGuide, lang: Language | undefined): number {
  if (!lang) return 0;
  if (g.language === lang) return 100;
  // JavaScript and TypeScript are one ecosystem: prefer the better guide, not the label.
  if ((lang === "javascript" || lang === "typescript") && (g.language === "javascript" || g.language === "typescript")) return 100;
  if (SIBLING[lang]?.includes(g.language)) return 90;
  return 0;
}

/**
 * The best migration guide for a finding: its own remediation.guideId when set, otherwise the
 * knowledge-base guide for that algorithm whose language matches (exactly, then the sibling
 * ecosystem) and whose target fits how the crypto is used (ML-KEM for key exchange/encryption,
 * ML-DSA for signatures, OpenSSH for SSH, a TLS guide for TLS settings).
 */
export function guideFor(f: UseInput & { remediation?: { guideId?: string } }): MigrationGuide | undefined {
  const own = f.remediation?.guideId ? getMigrationGuide(f.remediation.guideId) : undefined;
  if (own) return own;
  const use = useOf(f);
  const ssh = use === "ssh-kex" || use === "ssh-key";
  const tls = use === "tls-kex" || use === "protocol";
  let best: { g: MigrationGuide; score: number; lang: number } | undefined;
  const pool = candidates(f.algorithmId);
  for (const g of pool) {
    const isSshGuide = /ssh/.test(g.id);
    const isTlsGuide = /tls/.test(g.id);
    if (ssh !== isSshGuide) continue;
    const kem = g.to.some((t) => KEM_TARGET.test(t));
    const sig = g.to.some((t) => SIG_TARGET.test(t));
    if (!ssh) {
      if (wantsKem(use) && !kem && (sig || g.to.length)) continue;
      if (wantsSig(use) && !sig) continue;
      if (use === "encryption" || use === "key-exchange") {
        if (isTlsGuide) continue;
      }
      if (tls && !isTlsGuide && pool.some((p) => /tls/.test(p.id))) continue;
    }
    const lang = ssh ? 100 : langScore(g, effectiveLanguage(f));
    let score = lang;
    if (wantsKem(use) && kem && !sig) score += 10;
    if (wantsSig(use) && sig && !kem) score += 10;
    if (g.maturity === "ready") score += 5;
    else if (g.maturity === "available-experimental") score += 2;
    if (GENERIC_GUIDES.has(g.id)) score -= 30;
    if (!best || score > best.score) best = { g, score, lang };
  }
  if (!best) return undefined;
  if (best.lang > 0) return best.g;
  // No guide for this language: still point at one when it isn't language-specific in practice
  // (config/other guides, or every fitting guide is for one stack, e.g. JWT or X.509).
  if (best.g.language === "config" || best.g.language === "other") return best.g;
  return undefined;
}

export function guideIdFor(f: Parameters<typeof guideFor>[0]): string | undefined {
  return guideFor(f)?.id;
}
