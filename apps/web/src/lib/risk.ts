import type { DomainCheckResult, Primitive, QuantumRisk, Severity } from "@pqe/core";

type Tone = { label: string; short: string; className: string; dot: string; description: string };

/** Colour, label and plain-English meaning for each quantum-risk level. Colour is never the only signal. */
export const RISK: Record<QuantumRisk, Tone> = {
  broken: {
    label: "Broken by quantum",
    short: "Broken",
    className: "bg-risk-broken-bg text-risk-broken",
    dot: "bg-risk-broken",
    description: "Shor's algorithm breaks it outright. Replace it.",
  },
  weakened: {
    label: "Weakened by quantum",
    short: "Weakened",
    className: "bg-risk-weak-bg text-risk-weak",
    dot: "bg-risk-weak",
    description: "Grover's algorithm halves its strength. Use bigger keys.",
  },
  "classically-broken": {
    label: "Already broken today",
    short: "Broken today",
    className: "bg-risk-classic-bg text-risk-classic",
    dot: "bg-risk-classic",
    description: "Insecure even without a quantum computer. Replace it now.",
  },
  safe: {
    label: "Quantum-safe (classical)",
    short: "Safe",
    className: "bg-risk-safe-bg text-risk-safe",
    dot: "bg-risk-safe",
    description: "A classical algorithm that stays strong against quantum attacks.",
  },
  "pq-safe": {
    label: "Post-quantum",
    short: "Post-quantum",
    className: "bg-risk-pq-bg text-risk-pq",
    dot: "bg-risk-pq",
    description: "Designed to resist quantum computers.",
  },
};

export const RISK_ORDER: QuantumRisk[] = ["broken", "classically-broken", "weakened", "safe", "pq-safe"];

export const SEVERITY: Record<Severity, { label: string; className: string; rank: number }> = {
  critical: { label: "Critical", className: "bg-risk-broken text-paper", rank: 0 },
  high: { label: "High", className: "bg-risk-broken-bg text-risk-broken", rank: 1 },
  medium: { label: "Medium", className: "bg-risk-weak-bg text-risk-weak", rank: 2 },
  low: { label: "Low", className: "bg-risk-safe-bg text-risk-safe", rank: 3 },
  info: { label: "Info", className: "bg-paper-2 text-ink/75", rank: 4 },
};

export const PRIMITIVE_LABEL: Record<Primitive, string> = {
  "key-exchange": "Key exchange",
  signature: "Signature",
  "public-key-encryption": "Public-key encryption",
  "symmetric-encryption": "Symmetric encryption",
  hash: "Hash",
  mac: "MAC",
  kdf: "Key derivation",
  random: "Randomness",
  protocol: "Protocol",
  certificate: "Certificate",
  "key-material": "Key material",
};

export type Grade = DomainCheckResult["grade"];

export const GRADE: Record<Grade, { className: string; ring: string; word: string; hex: string; hexBg: string }> = {
  A: { className: "bg-risk-pq-bg text-risk-pq", ring: "ring-risk-pq/30", word: "Quantum-ready", hex: "#1d4a2b", hexBg: "#d0f6d8" },
  B: { className: "bg-risk-safe-bg text-risk-safe", ring: "ring-risk-safe/30", word: "Nearly there", hex: "#20506b", hexBg: "#d9e8f0" },
  C: { className: "bg-risk-weak-bg text-risk-weak", ring: "ring-risk-weak/30", word: "Not yet", hex: "#7a4d00", hexBg: "#f8e7c2" },
  D: { className: "bg-risk-classic-bg text-risk-classic", ring: "ring-risk-classic/30", word: "Behind", hex: "#7b2453", hexBg: "#f2dbe7" },
  F: { className: "bg-risk-broken-bg text-risk-broken", ring: "ring-risk-broken/30", word: "At risk", hex: "#a3261b", hexBg: "#f9e0db" },
};
