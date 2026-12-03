/**
 * Turns a scan (or a list of algorithms seen) into a prioritised post-quantum migration plan.
 *
 * Order and reasoning:
 *  1. Key exchange and public-key encryption: "harvest now, decrypt later" means traffic and
 *     stored ciphertext recorded TODAY is exposed the day a quantum computer arrives.
 *  2. Already-broken classical crypto (MD5, SHA-1, DES, RC4, small RSA): exploitable now, no quantum needed;
 *     usually cheap quick wins.
 *  3. Signatures: not retroactively attackable, but long-lived trust anchors (CAs, firmware, code signing)
 *     take years to rotate.
 *  4. Symmetric ciphers and hashes: Grover only halves security; move to 256-bit keys / SHA-384+ where cheap.
 *  5. Make it stick: CBOM inventory, crypto-agility, CI gate.
 */
import { getAlgorithm } from "../knowledge";
import type { Finding, Primitive, QuantumRisk, ScanResult } from "../types";
import { algorithmName, atLeast, PRIMITIVE_LABEL } from "./format";
import { learnUrl } from "./site";

export interface PlanInput {
  /** A full scan result, when available. */
  result?: ScanResult;
  /** Or just algorithm ids/names seen (e.g. from a summary), with optional counts. */
  algorithms?: { id: string; count?: number; primitive?: Primitive; quantumRisk?: QuantumRisk }[];
  /** How long the protected data must stay confidential, in years. Drives HNDL urgency. */
  dataLifetimeYears?: number;
}

interface Item {
  id: string;
  name: string;
  primitive: Primitive | "unknown";
  risk: QuantumRisk | "unknown";
  count: number;
  files: Set<string>;
  examples: string[];
  replaceWith: string[];
  guideIds: Set<string>;
  prodCount: number;
}

function collect(input: PlanInput): Item[] {
  const items = new Map<string, Item>();
  const get = (id: string): Item => {
    let it = items.get(id);
    if (!it) {
      const a = getAlgorithm(id);
      it = {
        id,
        name: a?.name ?? id,
        primitive: a?.primitive ?? "unknown",
        risk: a?.quantumRisk ?? "unknown",
        count: 0,
        files: new Set(),
        examples: [],
        replaceWith: a?.replacements ?? [],
        guideIds: new Set(),
        prodCount: 0,
      };
      items.set(id, it);
    }
    return it;
  };
  const findings: Finding[] = input.result?.findings ?? [];
  for (const f of findings) {
    const it = get(f.algorithmId);
    // Trust the finding's own classification (it reflects context, e.g. RSA used for signing).
    if (it.primitive === "unknown" || f.primitive !== it.primitive) it.primitive = f.primitive;
    if (it.risk === "unknown") it.risk = f.quantumRisk;
    it.count++;
    it.files.add(f.file);
    if (!f.inTestOrVendor) it.prodCount++;
    if (it.examples.length < 3 && !f.inTestOrVendor) it.examples.push(`${f.file}:${f.line}`);
    if (f.remediation?.guideId) it.guideIds.add(f.remediation.guideId);
    if (!it.replaceWith.length && f.remediation?.replaceWith?.length) it.replaceWith = f.remediation.replaceWith;
  }
  if (!findings.length && input.result) {
    for (const inv of input.result.inventory) {
      const it = get(inv.algorithmId);
      it.count += inv.count;
      it.prodCount += inv.count;
    }
  }
  for (const a of input.algorithms ?? []) {
    const it = get(a.id);
    it.count += a.count ?? 1;
    it.prodCount += a.count ?? 1;
    if (a.primitive) it.primitive = a.primitive;
    if (a.quantumRisk) it.risk = a.quantumRisk;
  }
  return [...items.values()];
}

const KEX: (Primitive | "unknown")[] = ["key-exchange", "public-key-encryption", "protocol", "key-material"];
const SIG: (Primitive | "unknown")[] = ["signature", "certificate"];

function line(it: Item): string {
  const where = it.examples.length ? ` e.g. ${it.examples.join(", ")}` : "";
  const prod = it.prodCount < it.count ? ` (${it.prodCount} outside tests)` : "";
  const to = it.replaceWith.length ? ` -> ${it.replaceWith.map(algorithmName).join(" or ")}` : "";
  const guides = it.guideIds.size ? ` [guides: ${[...it.guideIds].join(", ")}]` : "";
  const prim = PRIMITIVE_LABEL[it.primitive] ?? it.primitive;
  return `- ${it.name} (${prim}): ${it.count} use${it.count === 1 ? "" : "s"}${prod}${where}${to}${guides}`;
}

export function buildReadinessPlan(input: PlanInput): string {
  const items = collect(input).sort((a, b) => b.prodCount - a.prodCount || b.count - a.count);
  const years = input.dataLifetimeYears;
  const out: string[] = [];
  out.push("# Post-quantum readiness plan");
  if (input.result) {
    const s = input.result.summary;
    out.push(`Current grade ${s.grade} (${s.score}/100). ${s.headline}`);
  }
  out.push("");

  const kex = items.filter((i) => i.risk === "broken" && KEX.includes(i.primitive));
  const sig = items.filter((i) => i.risk === "broken" && SIG.includes(i.primitive));
  const otherBroken = items.filter((i) => i.risk === "broken" && !KEX.includes(i.primitive) && !SIG.includes(i.primitive));
  const legacy = items.filter((i) => i.risk === "classically-broken");
  const weakened = items.filter((i) => i.risk === "weakened");
  const unknown = items.filter((i) => i.risk === "unknown");
  const good = items.filter((i) => i.risk === "safe" || i.risk === "pq-safe");

  if (!items.length) {
    out.push(
      "No cryptography was found in the input, so there is nothing to prioritise yet. That does not prove the system is quantum-safe: " +
        "check TLS endpoints (check_domain), dependencies, cloud KMS/HSM settings and protocols (SSH, VPN, S3/KMS envelope encryption).",
    );
    out.push(`Start here: ${learnUrl()}`);
    return out.join("\n");
  }

  let step = 1;
  const kexAll = [...kex, ...otherBroken];
  if (kexAll.length) {
    out.push(`## ${step++}. Key exchange and public-key encryption (do first)`);
    out.push(
      "Why first: harvest now, decrypt later. An attacker can record encrypted traffic or steal ciphertext today and decrypt it " +
        "once a cryptographically relevant quantum computer exists. Anything protected by RSA/ECDH/DH key exchange is exposed retroactively.",
    );
    if (years !== undefined) {
      out.push(
        `Your data must stay confidential for ~${years} years. Mosca's rule: if (years data must stay secret) + (years to migrate) > ` +
          `(years until a quantum computer), you are already late. ${years >= 5 ? "With this lifetime, treat this as urgent." : ""}`.trim(),
      );
    }
    out.push("What to do: use hybrid ML-KEM key exchange (X25519MLKEM768 in TLS 1.3; ML-KEM-768 + X25519 for custom protocols). " +
      "For TLS this is usually a library/CDN/load-balancer setting. Encrypt-to-recipient uses of RSA-OAEP/ECIES move to ML-KEM-based KEM+AEAD (HPKE).");
    out.push(...kexAll.map(line));
    out.push("");
  }

  if (legacy.length) {
    out.push(`## ${step++}. Already-broken classical crypto (quick wins)`);
    out.push(
      "These are insecure today, quantum or not (collisions, tiny keys, broken ciphers). They are usually small, low-risk changes, " +
        "so clear them early; auditors will flag them first.",
    );
    out.push(...legacy.map(line));
    out.push("");
  }

  if (sig.length) {
    out.push(`## ${step++}. Signatures and certificates`);
    out.push(
      "Signatures can't be broken retroactively the way recorded traffic can, so they come after key exchange. But trust anchors live " +
        "for years: prioritise root/intermediate CAs, firmware and code signing, and signed documents that must remain verifiable. " +
        "Targets: ML-DSA (FIPS 204), SLH-DSA (FIPS 205) for long-term roots; hybrid or composite signatures during transition. " +
        "Ordinary web PKI certificates will follow CA/browser support; build crypto-agility now so you can swap algorithms by config.",
    );
    out.push(...sig.map(line));
    out.push("");
  }

  if (weakened.length) {
    out.push(`## ${step++}. Symmetric ciphers and hashes (lower priority)`);
    out.push(
      "Grover's algorithm only halves effective strength, and is impractical at scale. AES-128 and SHA-256 are fine for most uses; " +
        "prefer AES-256 and SHA-384/512 for new designs and long-lived secrets, when it is cheap to switch.",
    );
    out.push(...weakened.map(line));
    out.push("");
  }

  if (unknown.length) {
    out.push(`## ${step++}. Needs review`);
    out.push("pqe could not classify these; check what they protect and for how long.");
    out.push(...unknown.map(line));
    out.push("");
  }

  out.push(`## ${step++}. Make it stick`);
  out.push("- Keep an inventory: generate a CBOM (generate_cbom / `pqe scan --cbom -o cbom.json`) and refresh it each release.");
  out.push("- Build crypto-agility: centralise algorithm choices in one module/config so the next swap is a one-line change.");
  out.push("- Gate CI: `pqe scan --fail-on high` (or the pqe GitHub Action) so new RSA/ECC usage doesn't creep back in.");
  out.push("- Don't 'fix' quantum risk by increasing RSA/ECC key sizes: Shor's algorithm breaks every size. Change the algorithm.");
  if (good.length) {
    out.push("");
    out.push(`Already fine: ${good.map((g) => g.name).join(", ")}.`);
  }
  const critical = input.result?.findings.filter((f) => atLeast(f.severity, "high") && !f.inTestOrVendor).length;
  if (critical !== undefined) {
    out.push("");
    out.push(`${critical} high/critical finding${critical === 1 ? "" : "s"} outside tests. Use get_migration_guide for before/after code, one algorithm at a time.`);
  }
  out.push(`Background: ${learnUrl()}`);
  return out.join("\n");
}
