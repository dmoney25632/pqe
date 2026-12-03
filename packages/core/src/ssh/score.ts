/**
 * Scoring, grading, plain-English notes and fix advice for an SSH server check.
 *
 * RUBRIC (100 points):
 *   40  Post-quantum key exchange offered. "Harvest now, decrypt later" applies to SSH exactly as
 *       to TLS: a recorded session can be decrypted once a large quantum computer exists.
 *         40 mlkem768x25519-sha256 (NIST ML-KEM hybrid; OpenSSH 9.9+, default from 10.0)
 *         35 sntrup761x25519-sha512 only (OpenSSH 9.0-9.9 default; sound, but not the NIST standard)
 *         25 only other/experimental PQ names
 *       In SSH the *client's* preference order picks the method from what both sides support, so
 *       "offered" is what the server controls.
 *   15  No weak key exchange (15; 5 if only deprecated SHA-1 DH; 0 if 1024-bit group1).
 *   15  No weak ciphers/MACs (15; 7 if only deprecated ones such as CBC or 96-bit MACs; 0 for RC4, 3DES, MD5, none).
 *       Low-severity legacy names (hmac-sha1, umac-64) are listed but cost nothing.
 *   15  Host keys: a modern signature type and no SHA-1 "ssh-rsa" (8) or DSA (0).
 *   15  Not exposed to Terrapin (CVE-2023-48795): strict KEX supported, or no affected cipher modes.
 *
 * GRADE: A >= 90, B >= 75, C >= 60, D >= 40, else F. An "A" needs PQ key exchange; any high-severity
 * weak algorithm caps the grade at D. So a stock OpenSSH 10 server scores 100 (A), OpenSSH 9.6 95 (A),
 * a tidy classical server 60 (C).
 */
import type { SshCheckResult, SshWeakAlgorithm } from "../types";
import { gradeFor } from "../tls/score";
import { isPqHostKey, MLKEM768X25519, openSshVersion } from "./algorithms";

type Note = SshCheckResult["notes"][number];
type Grade = SshCheckResult["grade"];

export interface SshScoreFacts {
  host: string;
  port: number;
  software?: string;
  pq: SshCheckResult["pq"];
  hostKeyAlgorithms: string[];
  strictKex: boolean;
  terrapin: boolean;
  weak: SshWeakAlgorithm[];
}

const ORDER: Grade[] = ["A", "B", "C", "D", "F"];
const capGrade = (g: Grade, cap: Grade): Grade => (ORDER.indexOf(g) < ORDER.indexOf(cap) ? cap : g);

/** The sshd_config line the brief and our Learn content recommend (OpenSSH 9.9+). */
export const SSHD_KEX_LINE = "KexAlgorithms mlkem768x25519-sha256,sntrup761x25519-sha512,sntrup761x25519-sha512@openssh.com,curve25519-sha256";
/** For OpenSSH 8.5-9.8, which know sntrup761 only under its @openssh.com name. */
const SSHD_KEX_LINE_SNTRUP = "KexAlgorithms sntrup761x25519-sha512@openssh.com,curve25519-sha256,curve25519-sha256@libssh.org";

const KIND_LABEL: Record<SshWeakAlgorithm["kind"], string> = { kex: "key exchange", hostkey: "host key", cipher: "cipher", mac: "MAC" };
const KIND_DIRECTIVE: Record<SshWeakAlgorithm["kind"], string> = { kex: "KexAlgorithms", hostkey: "HostKeyAlgorithms", cipher: "Ciphers", mac: "MACs" };

function worst(ws: SshWeakAlgorithm[]): SshWeakAlgorithm["severity"] | undefined {
  if (ws.some((w) => w.severity === "high")) return "high";
  if (ws.some((w) => w.severity === "medium")) return "medium";
  return ws.length ? "low" : undefined;
}

function target(host: string, port: number): string {
  return port === 22 ? host : `-p ${port} ${host}`;
}

export function scoreSsh(f: SshScoreFacts): Pick<SshCheckResult, "score" | "grade" | "headline" | "notes" | "fix"> {
  const notes: Note[] = [];
  let score = 0;
  const ver = openSshVersion(f.software);
  const verText = ver ? `OpenSSH ${ver[0]}.${ver[1]}` : undefined;

  // 1. Post-quantum key exchange.
  const pqNames = [
    ...(f.pq.mlkem768x25519 ? [MLKEM768X25519] : []),
    ...(f.pq.sntrup761x25519 ? ["sntrup761x25519-sha512"] : []),
    ...f.pq.otherPqKex,
  ];
  if (f.pq.mlkem768x25519) {
    score += 40;
    notes.push({
      level: "good",
      title: "Post-quantum key exchange: yes",
      detail: `The server offers hybrid post-quantum key exchange (${pqNames.join(", ")}). Clients on OpenSSH 10.0+ use mlkem768x25519-sha256 automatically and 9.0-9.9 clients use sntrup761x25519, so their sessions can't be decrypted later by a quantum computer. Older clients still fall back to classical key exchange; in SSH the client's preference decides.`,
    });
  } else if (f.pq.sntrup761x25519) {
    score += 35;
    notes.push({
      level: "good",
      title: "Post-quantum key exchange: yes (sntrup761x25519)",
      detail: `The server offers hybrid post-quantum key exchange (${pqNames.join(", ")}), the OpenSSH default since 9.0. Sessions with OpenSSH 9.0+ clients can't be decrypted later by a quantum computer.`,
    });
    notes.push({
      level: "info",
      title: "ML-KEM not offered yet",
      detail: "Add mlkem768x25519-sha256, the hybrid built on the NIST standard ML-KEM (FIPS 203). It needs OpenSSH 9.9+ and is the default in 10.0, so upgrading usually adds it. Compliance frameworks (CNSA 2.0, NIST) name ML-KEM.",
    });
  } else if (f.pq.otherPqKex.length) {
    score += 25;
    notes.push({
      level: "warn",
      title: "Post-quantum key exchange: non-standard only",
      detail: `The server offers only ${f.pq.otherPqKex.join(", ")}, which mainstream clients don't use. Offer mlkem768x25519-sha256 (OpenSSH 9.9+) so ordinary OpenSSH clients get post-quantum protection.`,
    });
  } else {
    notes.push({
      level: "bad",
      title: "Post-quantum key exchange: no",
      detail: `The server offers classical key exchange only${verText ? ` (${verText})` : ""}. Someone recording SSH sessions today could decrypt them, including any passwords, secrets and files sent, once large quantum computers exist ("harvest now, decrypt later"). The fix is offering mlkem768x25519-sha256 (OpenSSH 9.9+, the default in 10.0).`,
    });
  }

  // 2-4. Weak algorithms, one note per kind.
  const byKind = (k: SshWeakAlgorithm["kind"]) => f.weak.filter((w) => w.kind === k);
  const kexWeak = worst(byKind("kex"));
  score += kexWeak === "high" ? 0 : kexWeak === "medium" ? 5 : 15;
  const symWeak = worst([...byKind("cipher"), ...byKind("mac")]);
  score += symWeak === "high" ? 0 : symWeak === "medium" ? 7 : 15;
  const hostWeak = byKind("hostkey");
  const modernHostKey = f.hostKeyAlgorithms.some((h) => /^(ssh-ed25519|ssh-ed448|ecdsa-sha2-|rsa-sha2-|sk-|webauthn-)/.test(h) || isPqHostKey(h));
  score += !modernHostKey || hostWeak.some((w) => w.severity === "high") ? 0 : hostWeak.length ? 8 : 15;

  for (const kind of ["kex", "cipher", "mac", "hostkey"] as const) {
    const ws = byKind(kind);
    if (!ws.length) continue;
    const sev = worst(ws)!;
    const names = ws.map((w) => w.algorithm);
    const reasons = [...new Set(ws.map((w) => w.reason))].join(" ");
    notes.push({
      level: sev === "high" ? "bad" : sev === "medium" ? "warn" : "info",
      title: `${sev === "low" ? "Legacy" : "Weak"} ${KIND_LABEL[kind]}${names.length > 1 ? "s" : ""} offered`,
      detail: `${names.join(", ")}. ${reasons} ${sev === "low" ? "Optional to remove." : `Remove ${names.length > 1 ? "them" : "it"} from the server's configuration.`}`,
    });
  }

  // 5. Host keys: signatures, like TLS certificates.
  const pqHost = f.hostKeyAlgorithms.filter(isPqHostKey);
  if (pqHost.length) {
    notes.push({ level: "good", title: "Post-quantum host key", detail: `The server offers a post-quantum host key signature (${pqHost.join(", ")}).` });
  } else if (f.hostKeyAlgorithms.length) {
    const shown = f.hostKeyAlgorithms.filter((h) => !/-cert-v01@openssh\.com$/.test(h)).slice(0, 6);
    notes.push({
      level: "info",
      title: "Host keys: classical signatures",
      detail: `Host keys (${shown.join(", ")}) are signatures, like TLS certificates: a future quantum computer could forge one to impersonate the server, but can't use it to decrypt recorded sessions. That makes them lower urgency than key exchange; hybrid post-quantum host keys (such as ssh-mldsa44-ed25519) are only starting to appear in OpenSSH.`,
    });
  }

  // 6. Terrapin.
  if (f.terrapin) {
    notes.push({
      level: "warn",
      title: "Exposed to Terrapin (CVE-2023-48795)",
      detail: "The server offers ChaCha20-Poly1305 (or CBC with encrypt-then-MAC) without strict KEX, so an attacker in the network path can silently drop messages early in the handshake. Upgrade to OpenSSH 9.6+ (or a patched build), which adds strict KEX.",
    });
  } else {
    score += 15;
  }

  // 7. Old OpenSSH.
  if (ver && (ver[0] < 9 || (ver[0] === 9 && ver[1] < 9))) {
    notes.push({
      level: ver[0] < 9 ? "warn" : "info",
      title: `${verText} is behind`,
      detail: `${verText} ${ver[0] < 8 || (ver[0] === 8 && ver[1] < 5) ? "predates any post-quantum key exchange" : "can't offer mlkem768x25519-sha256"}. OpenSSH 10.0+ offers ML-KEM by default; distribution builds may backport fixes, so the banner version is a hint, not proof.`,
    });
  }

  let grade = gradeFor(score);
  if (!f.pq.offered) grade = capGrade(grade, "B");
  if (f.weak.some((w) => w.severity === "high")) grade = capGrade(grade, "D");

  const rank = { bad: 0, warn: 1, good: 2, info: 3 } as const;
  const [first, ...rest] = notes;
  rest.sort((a, b) => rank[a.level] - rank[b.level]);
  const sorted = first ? [first, ...rest] : rest;

  const headline = f.pq.mlkem768x25519
    ? "Offers post-quantum key exchange (mlkem768x25519-sha256)."
    : f.pq.sntrup761x25519
      ? "Offers post-quantum key exchange (sntrup761x25519-sha512), but not ML-KEM yet."
      : f.pq.otherPqKex.length
        ? "Offers only non-standard post-quantum key exchange."
        : "Not quantum-safe yet: classical SSH key exchange only.";

  const fix = buildFix(f, ver);
  return { score, grade, headline, notes: sorted, ...(fix ? { fix } : {}) };
}

function buildFix(f: SshScoreFacts, ver: [number, number] | undefined): SshCheckResult["fix"] | undefined {
  const toRemove = f.weak.filter((w) => w.severity !== "low" && w.kind !== "kex");
  if (f.pq.mlkem768x25519 && !toRemove.length && !f.terrapin && !f.weak.some((w) => w.kind === "kex" && w.severity !== "low")) return undefined;

  const summary: string[] = [];
  const config: string[] = [];
  const isOpenSsh = Boolean(ver) || /openssh/i.test(f.software ?? "");
  if (!f.pq.mlkem768x25519) {
    if (ver && ver[0] >= 10) {
      summary.push("OpenSSH 10 offers mlkem768x25519-sha256 by default, so a KexAlgorithms setting (in sshd_config, an Include'd file or a system crypto policy) is removing it. Drop that override or set the line below.");
      config.push(SSHD_KEX_LINE);
    } else if (ver && ver[0] === 9 && ver[1] >= 9) {
      summary.push("Add mlkem768x25519-sha256 to KexAlgorithms (supported since OpenSSH 9.9), or upgrade to 10.0+ where it is the default.");
      config.push(SSHD_KEX_LINE);
    } else if (ver) {
      summary.push("Upgrade OpenSSH to 10.0 or later: mlkem768x25519-sha256 is the default there, so upgrading is usually the whole fix (9.9 supports it with the KexAlgorithms line below).");
      config.push(`# OpenSSH 9.9+:\n${SSHD_KEX_LINE}`);
      if (ver[0] > 8 || (ver[0] === 8 && ver[1] >= 5)) {
        if (!f.pq.sntrup761x25519) config.push(`# Until you can upgrade (OpenSSH 8.5-9.8):\n${SSHD_KEX_LINE_SNTRUP}`);
      }
    } else {
      summary.push(
        `Update the SSH server${f.software ? ` (${f.software})` : ""} to a release that supports mlkem768x25519-sha256 (or at least sntrup761x25519-sha512) and enable it. On OpenSSH that means 10.0+, where it is the default, or 9.9 with the line below.`,
      );
      config.push(SSHD_KEX_LINE);
    }
    config[config.length - 1] += "\n# Keep any classical methods your oldest clients still need after these.";
  }
  const weakKex = f.weak.filter((w) => w.kind === "kex" && w.severity !== "low");
  if (weakKex.length && f.pq.mlkem768x25519) {
    summary.push(`Stop offering ${weakKex.map((w) => w.algorithm).join(", ")}.`);
    config.push(`KexAlgorithms -${weakKex.map((w) => w.algorithm).join(",")}`);
  } else if (weakKex.length) {
    summary.push(`The KexAlgorithms line also drops ${weakKex.map((w) => w.algorithm).join(", ")}.`);
  }
  for (const kind of ["cipher", "mac", "hostkey"] as const) {
    const ws = toRemove.filter((w) => w.kind === kind);
    if (!ws.length) continue;
    summary.push(`Stop offering weak ${KIND_LABEL[kind]}s: ${ws.map((w) => w.algorithm).join(", ")}.`);
    config.push(`${KIND_DIRECTIVE[kind]} -${ws.map((w) => w.algorithm).join(",")}`);
  }
  if (f.terrapin) summary.push("Upgrade to OpenSSH 9.6+ (or a patched build) for strict KEX, the Terrapin fix.");

  const t = target(f.host, f.port);
  const verify = [
    "sudo sshd -t   # test the config before reloading sshd (unknown algorithm names stop it starting)",
    "ssh -Q kex   # what your local OpenSSH supports (look for mlkem768x25519-sha256)",
    `ssh -vv ${t} 2>&1 | grep 'kex: algorithm'   # what a real connection negotiates`,
    `npx -y pqe-cli ssh ${f.port === 22 ? f.host : `${f.host} --port ${f.port}`}`,
  ];
  return {
    summary: summary.join(" "),
    ...(config.length ? { sshdConfig: (isOpenSsh ? "" : "# If the server is OpenSSH:\n") + config.join("\n") } : {}),
    verify,
  };
}
