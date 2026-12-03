/**
 * Turns a scan (or a list of algorithms seen) into a prioritised post-quantum migration plan.
 *
 * Each algorithm is split by how it is actually used (finding.primitive / ruleId), because the
 * replacement depends on the use: RSA for encryption moves to ML-KEM, RSA for signatures to ML-DSA.
 *
 * Order and reasoning:
 *  1. Key exchange and encryption: "harvest now, decrypt later" means traffic and stored ciphertext
 *     recorded TODAY is exposed the day a quantum computer arrives. -> ML-KEM / hybrids.
 *  2. Already-broken classical crypto (MD5, SHA-1, DES, RC4, small RSA, old TLS): exploitable now.
 *  3. Signatures and authentication: not retroactively attackable, but trust anchors take years. -> ML-DSA.
 *     SSH host/user keys sit here at lower priority: OpenSSH's recorded-traffic risk is the key exchange.
 *  4. Certificates: follow CA support. 5. Key material in the repo: depends on use.
 *  6. Symmetric ciphers and hashes: Grover only halves security.
 *  7. Make it stick: CBOM inventory, crypto-agility, CI gate.
 */
import { getAlgorithm } from "../knowledge";
import type { Finding, Primitive, QuantumRisk, ScanResult } from "../types";
import { algorithmName, atLeast, nextSteps, oneLineUntrusted, prioritise, toolCall } from "./format";
import { learnUrl } from "./site";
import { guideIdFor, recommendation, sectionOf, USE_LABEL, useOf, type Section, type Use } from "./triage";

export interface PlanInput {
  /** A full scan result, when available. */
  result?: ScanResult;
  /** Or just algorithm ids/names seen (e.g. from a summary), with optional counts. */
  algorithms?: { id: string; count?: number; primitive?: Primitive; quantumRisk?: QuantumRisk }[];
  /** How long the protected data must stay confidential, in years. Drives HNDL urgency. */
  dataLifetimeYears?: number;
  /** Arguments that identify the scanned target, for the suggested follow-up calls (e.g. { path }). */
  toolArgs?: Record<string, unknown>;
  /** Whether filesystem tools (scan_path, generate_cbom) are available. Default true. */
  fsOk?: boolean;
}

interface Item {
  id: string;
  name: string;
  use: Use;
  section: Section;
  count: number;
  prodCount: number;
  examples: string[];
  /** Guide id -> how many findings it fits, so the most common one is cited first. */
  guides: Map<string, number>;
}

function shortName(id: string): string {
  return algorithmName(id).replace(/\s*\([^)]*\)\s*$/, "");
}

function collect(input: PlanInput): Item[] {
  const items = new Map<string, Item>();
  const get = (id: string, use: Use, risk: QuantumRisk | "unknown"): Item => {
    const key = `${id}|${use}`;
    let it = items.get(key);
    if (!it) {
      it = { id, name: shortName(id), use, section: sectionOf(risk, use), count: 0, prodCount: 0, examples: [], guides: new Map() };
      items.set(key, it);
    }
    return it;
  };
  const findings: Finding[] = prioritise(input.result?.findings ?? []).map((t) => t.f);
  for (const f of findings) {
    const use = useOf(f);
    const it = get(f.algorithmId, use, f.quantumRisk);
    it.count++;
    if (!f.inTestOrVendor) it.prodCount++;
    if (it.examples.length < 3 && !f.inTestOrVendor) it.examples.push(`${oneLineUntrusted(f.file, 120)}:${f.line}`);
    const g = guideIdFor(f);
    if (g) it.guides.set(g, (it.guides.get(g) ?? 0) + 1);
  }
  if (!findings.length && input.result) {
    for (const inv of input.result.inventory) {
      const a = getAlgorithm(inv.algorithmId);
      const prim = a?.primitive ?? "unknown";
      const it = get(inv.algorithmId, useOf({ algorithmId: inv.algorithmId, primitive: prim }), a?.quantumRisk ?? "unknown");
      it.count += inv.count;
      it.prodCount += inv.count;
    }
  }
  for (const x of input.algorithms ?? []) {
    const a = getAlgorithm(x.id);
    const prim = x.primitive ?? a?.primitive ?? "unknown";
    const use = useOf({ algorithmId: x.id, primitive: prim });
    const it = get(x.id, use, x.quantumRisk ?? a?.quantumRisk ?? "unknown");
    it.count += x.count ?? 1;
    it.prodCount += x.count ?? 1;
    if (!it.guides.size) {
      // No language known: only language-neutral guides (OpenSSH, config, X.509) fit.
      const g = guideIdFor({ algorithmId: x.id, primitive: prim });
      if (g) it.guides.set(g, 1);
    }
  }
  return [...items.values()];
}

function guideList(it: Item, max = 2): string {
  const ids = [...it.guides.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  if (!ids.length) return "";
  return ` | guide${ids.length > 1 ? "s" : ""}: ${ids.slice(0, max).join(", ")}${ids.length > max ? ` +${ids.length - max} more` : ""}`;
}

function line(it: Item, withRec = true): string {
  const where = it.examples.length ? ` e.g. ${it.examples.join(", ")}` : "";
  const prod = it.prodCount < it.count ? ` (${it.prodCount} outside tests)` : "";
  const rec = withRec ? recommendation(it.id, it.use) : "";
  return `- ${it.name}, ${USE_LABEL[it.use]}: ${it.count} use${it.count === 1 ? "" : "s"}${prod}${where}${rec ? ` -> ${rec}` : ""}${guideList(it)}`;
}

/** The guide id to read first: the most-cited guide of the first item in the most urgent section. */
function firstGuide(sections: Item[][]): string | undefined {
  for (const items of sections) {
    for (const it of items) {
      const g = [...it.guides.entries()].sort((a, b) => b[1] - a[1])[0];
      if (g) return g[0];
    }
  }
  return undefined;
}

export function buildReadinessPlan(input: PlanInput): string {
  const fsOk = input.fsOk ?? true;
  const items = collect(input).sort((a, b) => b.prodCount - a.prodCount || b.count - a.count);
  const years = input.dataLifetimeYears;
  const out: string[] = [];
  out.push("# Post-quantum readiness plan");
  if (input.result) {
    const s = input.result.summary;
    out.push(`Current grade ${s.grade} (${s.score}/100). ${s.headline}`);
  }

  const by = (s: Section) => items.filter((i) => i.section === s);
  const kex = by("kex");
  const legacy = by("legacy");
  const sig = by("signature");
  const ssh = by("ssh");
  const cert = by("certificate");
  const keys = by("keys");
  const sym = by("symmetric");
  const review = by("review");
  const good = by("inventory");

  if (!items.length) {
    out.push("");
    out.push(
      "No cryptography was found in the input, so there is nothing to prioritise yet. That does not prove the system is quantum-safe: " +
        "check TLS endpoints (check_domain), dependencies, cloud KMS/HSM settings and protocols (SSH, VPN, S3/KMS envelope encryption).",
    );
    out.push(`Start here: ${learnUrl()}`);
    out.push(nextSteps([`${toolCall("check_domain", { host: "<your public host>" })} to check live TLS endpoints.`]));
    return out.join("\n");
  }
  if (input.result?.findings.length) {
    out.push("Each line: algorithm, how it is used, count, examples -> the one replacement to use | migration guide id(s) for get_migration_guide {id}.");
  }
  out.push("");

  let step = 1;
  if (kex.length) {
    out.push(`## ${step++}. Key exchange and encryption (do first)`);
    out.push(
      "Why first: harvest now, decrypt later. Traffic and ciphertext recorded today can be decrypted once a quantum computer exists, " +
        "so RSA/ECDH/DH key exchange and encryption are exposed retroactively. Use hybrid ML-KEM: X25519MLKEM768 in TLS " +
        "(usually a library/CDN/load-balancer setting), ML-KEM-768 + X25519 in custom protocols, ML-KEM KEM + AEAD instead of RSA-OAEP/ECIES.",
    );
    if (years !== undefined) {
      out.push(
        `Your data must stay confidential for ~${years} years. Mosca's rule: if (years data must stay secret) + (years to migrate) > ` +
          `(years until a quantum computer), you are already late. ${years >= 5 ? "With this lifetime, treat this as urgent." : ""}`.trim(),
      );
    }
    out.push(...kex.map((i) => line(i)));
    out.push("");
  }

  if (legacy.length) {
    out.push(`## ${step++}. Already-broken classical crypto (quick wins)`);
    out.push("Insecure today, quantum or not (collisions, tiny keys, broken ciphers, old TLS). Usually small changes; auditors flag them first.");
    out.push(...legacy.map((i) => line(i)));
    out.push("");
  }

  if (sig.length || ssh.length) {
    out.push(`## ${step++}. Signatures and authentication`);
    if (sig.length) {
      out.push(
        "Signatures can't be attacked retroactively, so they come after key exchange. But trust anchors live for years: prioritise " +
          "firmware/code signing, long-lived signing keys and signed documents. Target ML-DSA-65 (FIPS 204); SLH-DSA (FIPS 205) for " +
          "long-lived roots; hybrid/composite during the transition.",
      );
      out.push(...sig.map((i) => line(i)));
    }
    if (ssh.length) {
      out.push("SSH host and user keys (lower priority):");
      out.push(
        "SSH signatures are checked live, so recorded sessions don't expose them; the recorded-traffic risk is the key exchange. " +
          "Now: enable " +
          "mlkem768x25519-sha256 (OpenSSH 9.9+, default in 10.0) or sntrup761x25519-sha512 KexAlgorithms, keep Ed25519 keys " +
          "(replace RSA/ECDSA keys with Ed25519). Later: the hybrid ssh-mldsa44-ed25519 key type (OpenSSH 10.6+) once every client and server you use supports it." +
          (fsOk ? ` Verify each server with ${toolCall("check_ssh", { host: "<your ssh host>" })}.` : " Verify each server with `npx -y pqe-cli ssh <host>`."),
      );
      out.push(...ssh.map((i) => line(i, false)));
    }
    out.push("");
  }

  if (cert.length) {
    out.push(`## ${step++}. Certificates (track CA support)`);
    out.push(
      "Public web PKI certificates move when CAs and browsers support ML-DSA; nothing to deploy yet. Make issuance and rotation " +
        "automated (ACME, cert-manager) so the switch is routine; private PKI can pilot ML-DSA-65 certificates now.",
    );
    out.push(...cert.map((i) => line(i, false)));
    out.push("");
  }

  if (keys.length) {
    out.push(`## ${step++}. Key material in the repository`);
    out.push(
      "Keys and key files: the replacement depends on what each key does (TLS, signing, encryption), so find its use first. " +
        "Private keys don't belong in source control; move them to a secret store and rotate them.",
    );
    out.push(...keys.map((i) => line(i, false)));
    out.push("");
  }

  if (sym.length) {
    out.push(`## ${step++}. Symmetric ciphers and hashes (lower priority)`);
    out.push("Grover only halves effective strength. AES-128/SHA-256 are fine for most uses; prefer AES-256 and SHA-384+ for long-lived secrets when cheap.");
    out.push(...sym.map((i) => line(i)));
    out.push("");
  }

  if (review.length) {
    out.push(`## ${step++}. Needs review`);
    out.push("pqe could not classify these; check what they protect and for how long.");
    out.push(...review.map((i) => line(i, false)));
    out.push("");
  }

  out.push(`## ${step++}. Make it stick`);
  out.push("- Inventory: a CBOM (generate_cbom / `pqe scan --cbom -o cbom.json`) refreshed each release.");
  out.push("- Crypto-agility: centralise algorithm choices in one module/config so the next swap is a config change.");
  out.push("- CI gate: `pqe scan --fail-on high` (or the pqe GitHub Action) so new RSA/ECC usage doesn't creep back in.");
  out.push("- Bigger RSA/ECC keys don't fix quantum risk: Shor's algorithm breaks every size. Change the algorithm.");
  if (good.length) out.push(`Already fine: ${good.map((g) => g.name).join(", ")}.`);
  const urgent = input.result?.findings.filter((f) => atLeast(f.severity, "high") && !f.inTestOrVendor).length;
  if (urgent !== undefined) out.push(`${urgent} high/critical finding${urgent === 1 ? "" : "s"} outside tests.`);

  const steps: string[] = [];
  const g = firstGuide([kex, legacy, sig, cert, ssh, keys, sym]);
  const firstItem = [kex, legacy, sig, cert, ssh, keys, sym].find((x) => x.length)?.[0];
  if (g) steps.push(`${toolCall("get_migration_guide", { id: g })} for before/after code for the most urgent item that has a guide.`);
  else if (firstItem) steps.push(`${toolCall("get_migration_guide", { algorithmId: firstItem.id, language: "<your language>" })} for before/after code for step 1.`);
  const args = input.toolArgs ?? {};
  if (input.result) {
    steps.push(
      fsOk && args.path
        ? `${toolCall("scan_path", { ...args, minSeverity: "high" })} for the exact file:line list to work through.`
        : `${toolCall(fsOk ? "scan_path" : "scan_code", fsOk ? { path: "." } : { files: "(the same files)" })} for the exact file:line list to work through.`,
    );
  } else {
    steps.push(`${toolCall(fsOk ? "scan_path" : "scan_code", fsOk ? { path: "." } : { files: "[{path, content}]" })} to find where these algorithms are used.`);
  }
  if (fsOk && input.result) steps.push(`${toolCall("generate_cbom", { ...args, outPath: "cbom.json" })} to record the inventory.`);
  else if (!steps.length) steps.push(`Read ${learnUrl()}.`);
  out.push(nextSteps(steps));
  return out.join("\n");
}
