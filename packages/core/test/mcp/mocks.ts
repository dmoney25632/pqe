import type { Algorithm, DomainCheckResult, Finding, MigrationGuide, ScanResult } from "../../src/types";

export const ALGS: Algorithm[] = [
  {
    id: "rsa", name: "RSA", family: "RSA", primitive: "public-key-encryption", quantumRisk: "broken",
    classicalBits: 112, quantumBits: 0, standards: ["PKCS #1"], summary: "RSA is a public-key algorithm.",
    whyAtRisk: "Shor's algorithm factors the modulus. Every key size falls.", replacements: ["ml-kem-768"], learnSlug: "why-rsa-breaks",
  },
  {
    id: "ecdsa", name: "ECDSA", family: "Elliptic curve", primitive: "signature", quantumRisk: "broken",
    standards: ["FIPS 186-5"], summary: "ECDSA signs with elliptic curves.", whyAtRisk: "Shor solves discrete logs.", replacements: ["ml-dsa-65"],
  },
  {
    id: "ecdh", name: "ECDH", family: "Elliptic curve", primitive: "key-exchange", quantumRisk: "broken",
    standards: [], summary: "ECDH agrees keys.", whyAtRisk: "Shor solves discrete logs.", replacements: ["x25519mlkem768"],
  },
  {
    id: "md5", name: "MD5", family: "MD", primitive: "hash", quantumRisk: "classically-broken",
    standards: [], summary: "MD5 is an old hash.", whyAtRisk: "Collisions are practical today.", replacements: ["sha-256"],
  },
  {
    id: "aes-128-gcm", name: "AES-128-GCM", family: "AES", primitive: "symmetric-encryption", quantumRisk: "weakened",
    standards: ["FIPS 197"], summary: "AES with 128-bit keys.", whyAtRisk: "Grover halves the key strength.", replacements: ["aes-256-gcm"],
  },
  {
    id: "ml-kem-768", name: "ML-KEM-768", family: "Lattice (Module-LWE)", primitive: "key-exchange", quantumRisk: "pq-safe",
    standards: ["FIPS 203"], summary: "ML-KEM (Kyber) is the NIST post-quantum KEM.", whyAtRisk: "Not known to be broken by quantum computers.", replacements: [],
  },
  {
    id: "ml-dsa-65", name: "ML-DSA-65", family: "Lattice", primitive: "signature", quantumRisk: "pq-safe",
    standards: ["FIPS 204"], summary: "ML-DSA (Dilithium) signatures.", whyAtRisk: "Believed quantum-safe.", replacements: [],
  },
  {
    id: "x25519mlkem768", name: "X25519MLKEM768", family: "Hybrid", primitive: "key-exchange", quantumRisk: "pq-safe",
    standards: [], summary: "Hybrid TLS group.", whyAtRisk: "Safe if either part holds.", replacements: [],
  },
];

export const GUIDES: MigrationGuide[] = [
  {
    id: "node-rsa-to-ml-kem", from: ["rsa"], to: ["ml-kem-768"], language: "javascript", library: "node:crypto",
    title: "Node: RSA encryption to ML-KEM", body: "```js\n// before\n```", maturity: "available-experimental",
  },
  {
    id: "py-rsa-to-ml-kem", from: ["rsa"], to: ["ml-kem-768"], language: "python", library: "cryptography",
    title: "Python: RSA to ML-KEM", body: "steps", maturity: "ready",
  },
];

function finding(p: Partial<Finding> & Pick<Finding, "algorithmId" | "file" | "line">): Finding {
  return {
    id: `${p.file}:${p.line}`, ruleId: "test.rule", title: `${p.algorithmId} usage`, severity: "high", quantumRisk: "broken",
    primitive: "public-key-encryption", column: 1, snippet: "crypto.generateKeyPairSync('rsa')", language: "javascript",
    confidence: "high", message: "RSA key pair generated; Shor breaks it.", remediation: { summary: "Use ML-KEM.", replaceWith: ["ml-kem-768"], guideId: "node-rsa-to-ml-kem" },
    inTestOrVendor: false, ...p,
  };
}

export function makeResult(root = "/repo", n = 3): ScanResult {
  const findings: Finding[] = [
    finding({ algorithmId: "rsa", file: "src/a.ts", line: 3, severity: "critical" }),
    finding({ algorithmId: "md5", file: "src/b.py", line: 9, severity: "medium", quantumRisk: "classically-broken", primitive: "hash", language: "python", remediation: { summary: "Use SHA-256.", replaceWith: ["sha-256"] } }),
    finding({ algorithmId: "ecdsa", file: "test/c.ts", line: 1, severity: "low", primitive: "signature", inTestOrVendor: true }),
  ];
  for (let i = 3; i < n; i++) findings.push(finding({ algorithmId: "rsa", file: `src/gen${i}.ts`, line: i, severity: "high" }));
  const bySeverity = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) bySeverity[f.severity]++;
  return {
    tool: { name: "pqe", version: "0.0.0-test" }, root, startedAt: new Date(0).toISOString(), durationMs: 12,
    summary: {
      filesScanned: 10, filesSkipped: 1, findings: findings.length, bySeverity,
      byRisk: { broken: 2, weakened: 0, "classically-broken": 1, safe: 0, "pq-safe": 0 }, byPrimitive: {},
      score: 42, grade: "D", headline: "Quantum-vulnerable key exchange found in production code.",
    },
    findings,
    inventory: [{ algorithmId: "rsa", count: n - 2, files: n - 2 }, { algorithmId: "md5", count: 1, files: 1 }, { algorithmId: "ecdsa", count: 1, files: 1 }],
    warnings: [],
  };
}

export const DOMAIN: DomainCheckResult = {
  host: "example.com", port: 443, checkedAt: new Date(0).toISOString(), reachable: true,
  pq: { x25519mlkem768: true, x25519kyber768Draft: false, otherGroups: [], negotiatedGroup: "X25519MLKEM768" },
  tls: { version: "TLSv1.3", cipher: "TLS_AES_128_GCM_SHA256", supportsTls13: true, acceptsLegacyTls: false },
  certificate: { subject: "CN=example.com", issuer: "Test CA", keyType: "EC", curve: "P-256", signatureAlgorithm: "ecdsa-with-SHA256", validFrom: "", validTo: "", daysRemaining: 60 },
  score: 90, grade: "A", headline: "example.com supports post-quantum key exchange.",
  notes: [{ level: "good", title: "Hybrid PQ key exchange", detail: "X25519MLKEM768 accepted." }],
};
