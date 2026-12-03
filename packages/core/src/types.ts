/**
 * The shared contract for every part of pqe: the scanner, the TLS checker,
 * the knowledge base, the CLI, the MCP server and the website all use these types.
 * Change them only on purpose: everything else is built against them.
 */

/** How urgently a finding should be fixed. */
export type Severity = "critical" | "high" | "medium" | "low" | "info";

/**
 * What a large quantum computer does to an algorithm.
 * - broken:   Shor's algorithm breaks it outright (RSA, ECC, DH, DSA, ElGamal).
 * - weakened: Grover's algorithm halves its security (AES-128, SHA-256 collisions are fine, but 128-bit keys become ~64-bit).
 * - classically-broken: already insecure today, quantum or not (MD5, SHA-1, DES, RC4, RSA-1024...).
 * - safe:     a classical algorithm that stays strong (AES-256, SHA-384/512, HMAC-SHA-256, ChaCha20).
 * - pq-safe:  a post-quantum algorithm (ML-KEM, ML-DSA, SLH-DSA, hybrids like X25519MLKEM768).
 */
export type QuantumRisk = "broken" | "weakened" | "classically-broken" | "safe" | "pq-safe";

/** What job the cryptography does. Drives urgency: key exchange is "harvest now, decrypt later". */
export type Primitive =
  | "key-exchange"
  | "signature"
  | "public-key-encryption"
  | "symmetric-encryption"
  | "hash"
  | "mac"
  | "kdf"
  | "random"
  | "protocol"
  | "certificate"
  | "key-material";

export type Confidence = "high" | "medium" | "low";

export type Language =
  | "javascript"
  | "typescript"
  | "python"
  | "go"
  | "java"
  | "kotlin"
  | "csharp"
  | "rust"
  | "c"
  | "cpp"
  | "php"
  | "ruby"
  | "swift"
  | "config"
  | "dependency"
  | "pem"
  | "other";

/** One algorithm in the knowledge base (src/knowledge). */
export interface Algorithm {
  /** Stable kebab-case id, e.g. "rsa", "ecdsa", "ml-kem-768", "aes-128-gcm". */
  id: string;
  name: string;
  /** e.g. "RSA", "Elliptic curve", "Lattice (Module-LWE)". */
  family: string;
  primitive: Primitive;
  quantumRisk: QuantumRisk;
  /** Classical security level in bits, when meaningful. */
  classicalBits?: number;
  /** Rough security against a quantum attacker in bits (0 when broken by Shor). */
  quantumBits?: number;
  /** Standard references, e.g. ["FIPS 203"], ["NIST SP 800-131A"]. */
  standards: string[];
  /** One sentence, plain English. */
  summary: string;
  /** Why it is (or is not) at risk, 2-4 sentences, plain English. */
  whyAtRisk: string;
  /** Algorithm ids to move to, best first. Empty for pq-safe / safe ones. */
  replacements: string[];
  /** Slug of the Learn article that explains it, under content/learn. */
  learnSlug?: string;
}

/** A concrete code change for one language/library. */
export interface MigrationGuide {
  /** e.g. "node-rsa-keygen-to-ml-kem". */
  id: string;
  /** Algorithm ids this guide moves away from. */
  from: string[];
  to: string[];
  language: Language;
  /** Library or platform, e.g. "node:crypto", "cryptography (Python)", "Go crypto/tls". */
  library: string;
  title: string;
  /** Markdown: steps, caveats, and before/after code blocks. */
  body: string;
  /** Whether a mature, production-ready PQ option exists today for this stack. */
  maturity: "ready" | "available-experimental" | "not-yet";
}

/** One place in the code where cryptography was found. */
export interface Finding {
  /** Stable hash of ruleId + file + line + snippet, so results diff cleanly between runs. */
  id: string;
  /** e.g. "js.crypto.generateKeyPair.rsa". */
  ruleId: string;
  /** Knowledge-base algorithm id. */
  algorithmId: string;
  title: string;
  severity: Severity;
  quantumRisk: QuantumRisk;
  primitive: Primitive;
  /** Path relative to the scan root, with forward slashes. */
  file: string;
  /** 1-based. */
  line: number;
  /** 1-based. */
  column: number;
  /** The matched line, trimmed, at most 200 chars. Never includes secret key material. */
  snippet: string;
  language: Language;
  confidence: Confidence;
  /** One or two sentences: what was found and why it matters here. */
  message: string;
  /** Key size in bits when the scanner could see it (RSA modulus, DH group, AES key). */
  keyBits?: number;
  remediation: {
    summary: string;
    /** Algorithm ids to use instead. */
    replaceWith: string[];
    /** MigrationGuide id, when one fits. */
    guideId?: string;
  };
  /** True when the file looks like a test, fixture, example or vendored code. Severity is lowered for these. */
  inTestOrVendor: boolean;
  /**
   * Line-independent hash of ruleId + file + whitespace-collapsed snippet + occurrence index among identical
   * triples in the file. Survives code moving within a file; used by baselines. Always set by the scanner.
   */
  fingerprint?: string;
  /** Present when the finding was accepted: a `pqe-ignore` comment ("inline") or a baseline file ("baseline"). */
  suppression?: Suppression;
}

/** Why a finding is not counted: accepted in the code (`pqe-ignore`) or in a baseline file. */
export interface Suppression {
  kind: "inline" | "baseline";
  /** The reason written in the comment or baseline entry, if any. */
  reason?: string;
}

export interface ScanOptions {
  /** Absolute or relative directory or file to scan. */
  root: string;
  /** Extra glob-ish patterns (gitignore syntax) to skip. .gitignore and built-in skips always apply. */
  exclude?: string[];
  /** Skip files larger than this. Default 1 MB. */
  maxFileBytes?: number;
  /** Stop after this many files. Default 50_000. */
  maxFiles?: number;
  /** Include findings in tests, fixtures, examples and vendored code. Default true (at lowered severity). */
  includeTests?: boolean;
  /** Drop findings below this severity. Default "info" (keep all). */
  minSeverity?: Severity;
  /** Accept findings whose fingerprint is listed here (see Baseline in scanner/suppress). Never loaded implicitly by scan(). */
  baseline?: { fingerprints: { fingerprint: string; reason?: string }[] };
  /**
   * Keep suppressed findings in `findings` (each with `suppression` set) instead of moving them to
   * `suppressed.findings`. They still never count towards the summary, score or --fail-on.
   */
  showSuppressed?: boolean;
}

export interface ScanSummary {
  filesScanned: number;
  filesSkipped: number;
  findings: number;
  bySeverity: Record<Severity, number>;
  byRisk: Record<QuantumRisk, number>;
  byPrimitive: Partial<Record<Primitive, number>>;
  /** 0-100, higher is more quantum-ready. */
  score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  /** One plain-English sentence summarising the result. */
  headline: string;
}

export interface ScanResult {
  tool: { name: "pqe"; version: string };
  root: string;
  startedAt: string;
  durationMs: number;
  summary: ScanSummary;
  findings: Finding[];
  /** Algorithms seen, with counts: the crypto inventory. */
  inventory: { algorithmId: string; count: number; files: number }[];
  /** Non-fatal problems, e.g. unreadable files. */
  warnings: string[];
  /**
   * Findings accepted by `pqe-ignore` comments or a baseline. They are excluded from `summary`
   * (counts, score, grade) and from CI gating, but never silently: the counts are always here.
   * `suppressed.findings` lists them, unless ScanOptions.showSuppressed kept them in the main `findings` list (then it is empty).
   * Always set by scan()/scanFiles(); optional only for results produced by older versions.
   */
  suppressed?: { inline: number; baseline: number; findings: Finding[] };
}

/** Result of checking a public website's TLS for post-quantum readiness. */
export interface DomainCheckResult {
  host: string;
  port: number;
  checkedAt: string;
  reachable: boolean;
  error?: string;
  /** Hybrid post-quantum key exchange support. */
  pq: {
    /** Server accepted X25519MLKEM768 (IANA 0x11EC). */
    x25519mlkem768: boolean;
    /** Server accepted the older draft X25519Kyber768 (0x6399). Informational only. */
    x25519kyber768Draft: boolean;
    /** Other PQ/hybrid groups the server accepted, by name. */
    otherGroups: string[];
    /** The group the server picked when offered our normal browser-like list. */
    negotiatedGroup?: string;
    /** True when the server picks a post-quantum group from a browser-like offer, i.e. real visitors get PQ protection. */
    preferred?: boolean;
  };
  tls: {
    /** Highest TLS version the server negotiated, e.g. "TLSv1.3". */
    version?: string;
    cipher?: string;
    supportsTls13: boolean;
    /** True if the server still accepts TLS 1.0 or 1.1. Undefined if not tested. */
    acceptsLegacyTls?: boolean;
  };
  certificate?: {
    subject: string;
    issuer: string;
    /** Whether the certificate chain is trusted by Node's default CA store. */
    trusted?: boolean;
    /** "RSA", "EC", "Ed25519", "ML-DSA", ... */
    keyType: string;
    keyBits?: number;
    curve?: string;
    signatureAlgorithm?: string;
    validFrom: string;
    validTo: string;
    daysRemaining: number;
  };
  /** 0-100. */
  score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  headline: string;
  /** Plain-English findings, most important first. */
  notes: { level: "good" | "warn" | "bad" | "info"; title: string; detail: string }[];
}

export interface DomainCheckOptions {
  port?: number;
  /** Per-connection timeout in ms. Default 8000. */
  timeoutMs?: number;
  /** Also probe for TLS 1.0/1.1 support. Default true. */
  probeLegacy?: boolean;
}

/** A Learn article. Bodies live as Markdown in content/learn/<slug>.md with front matter. */
export interface LearnArticle {
  slug: string;
  title: string;
  /** One sentence. */
  description: string;
  /** Reading order, 1 first. */
  order: number;
  level: "beginner" | "intermediate" | "advanced";
  body: string;
}

/** One algorithm an SSH server offers that is weak or outdated. */
export interface SshWeakAlgorithm {
  /** Algorithm name exactly as the server lists it, e.g. "diffie-hellman-group1-sha1". */
  algorithm: string;
  kind: "kex" | "hostkey" | "cipher" | "mac";
  /** high: broken or trivially attackable; medium: deprecated, should go; low: legacy, fine to remove. */
  severity: "high" | "medium" | "low";
  /** Plain-English reason. */
  reason: string;
}

/** Result of checking an SSH server's key exchange for post-quantum readiness. */
export interface SshCheckResult {
  host: string;
  port: number;
  checkedAt: string;
  reachable: boolean;
  error?: string;
  /** The server's identification line ("SSH-2.0-OpenSSH_9.6p1 Ubuntu-3ubuntu13"), control characters stripped. */
  banner?: string;
  /** Software part of the banner, e.g. "OpenSSH_9.6p1 Ubuntu-3ubuntu13". */
  software?: string;
  /** Post-quantum key exchange the server offers (in SSH the client's preference order decides which one is used). */
  pq: {
    /** mlkem768x25519-sha256 (OpenSSH 9.9+, the default from 10.0). */
    mlkem768x25519: boolean;
    /** sntrup761x25519-sha512 or its older alias sntrup761x25519-sha512@openssh.com (OpenSSH 9.0+ default). */
    sntrup761x25519: boolean;
    /** Other post-quantum / hybrid key exchange names offered, e.g. mlkem1024nistp384-sha384. */
    otherPqKex: string[];
    /** True when any post-quantum key exchange is offered. */
    offered: boolean;
  };
  /** Key exchange methods in the server's order (protocol markers such as ext-info-s removed). */
  kexAlgorithms: string[];
  hostKeyAlgorithms: string[];
  /** Ciphers offered in either direction. */
  ciphers: string[];
  /** MACs offered in either direction. */
  macs: string[];
  /** Server supports "strict KEX" (kex-strict-s-v00@openssh.com), the Terrapin (CVE-2023-48795) fix. */
  strictKex: boolean;
  weak: SshWeakAlgorithm[];
  /** 0-100. */
  score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  headline: string;
  /** Plain-English findings, most important first. */
  notes: { level: "good" | "warn" | "bad" | "info"; title: string; detail: string }[];
  /** What to change, when something should change. */
  fix?: {
    summary: string;
    /** Lines for OpenSSH's sshd_config, when the server looks like OpenSSH or the fix is a config change. */
    sshdConfig?: string;
    /** Commands to confirm the change. */
    verify: string[];
  };
}

export interface SshCheckOptions {
  /** Default 22. */
  port?: number;
  /** Overall timeout for the connection in ms. Default 8000. */
  timeoutMs?: number;
  /**
   * Allow private, loopback and link-local targets. Off by default (same SSRF rules as the TLS
   * checker). Only for a local CLI user who explicitly asks for it; never set it on a shared server.
   */
  allowPrivate?: boolean;
}
