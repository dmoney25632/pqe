/**
 * Scoring, grading and plain-English notes for a domain check.
 *
 * RUBRIC (100 points):
 *   40  Post-quantum key exchange. This is the "harvest now, decrypt later" defence: traffic
 *       recorded today can't be decrypted by a future quantum computer.
 *         40 if a hybrid PQ group (e.g. X25519MLKEM768) is what the server picks for a
 *            Chrome-like client offer;
 *         25 if the server supports one when it is the only option, but picks a classical
 *            group when offered both (so real browsers don't get PQ protection).
 *   25  TLS 1.3 supported (required for every PQ key exchange in use on the web).
 *   15  TLS 1.0/1.1 refused. 7 if we couldn't test; 0 if accepted.
 *   10  Certificate: chain validates for this name and the key is classically strong
 *       (RSA >= 2048 bits, ECDSA >= P-256, Ed25519/Ed448, ML-DSA). Today *every* public web
 *       certificate is RSA or ECDSA, which a quantum computer could forge later. That is
 *       expected for now and NOT penalised; we note it and say to watch for ML-DSA certificates.
 *   10  Certificate expiry: 10 if > 14 days left, 5 if 0-14 days, 0 if expired.
 *
 * GRADE: A >= 90, B >= 75, C >= 60, D >= 40, else F. Caps: an "A" needs PQ key exchange
 * by default; an untrusted or expired certificate caps the grade at D.
 * So: X25519MLKEM768 + TLS 1.3 + no legacy + good cert = 100 (A). A well-run classical TLS 1.3
 * site = 60 (C). TLS 1.2-only = 35 or less (F).
 */
import type { DomainCheckResult } from "../types";

type Note = DomainCheckResult["notes"][number];
type Grade = DomainCheckResult["grade"];

export interface ScoreFacts {
  pq: DomainCheckResult["pq"];
  tls: DomainCheckResult["tls"];
  certificate?: DomainCheckResult["certificate"];
  /** Server picks a PQ group for a browser-like offer. */
  pqPreferred: boolean;
  /** Server accepts a PQ group when it's the only one offered. */
  pqSupported: boolean;
  /** We could not reach a firm answer on PQ support (probes failed). */
  pqInconclusive?: string;
  certAuthorized?: boolean;
  certAuthorizationError?: string;
  legacyTested: boolean;
  legacyVersionName?: string;
  /** Extra info notes (e.g. probe trouble), appended at the end. */
  extraNotes?: Note[];
}

export function gradeFor(score: number): Grade {
  return score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : score >= 40 ? "D" : "F";
}

const ORDER: Grade[] = ["A", "B", "C", "D", "F"];
const capGrade = (g: Grade, cap: Grade): Grade => (ORDER.indexOf(g) < ORDER.indexOf(cap) ? cap : g);

function certKeyStrong(c: NonNullable<DomainCheckResult["certificate"]>): boolean | undefined {
  if (c.keyType === "RSA") return c.keyBits === undefined ? undefined : c.keyBits >= 2048;
  if (c.keyType === "EC") return c.keyBits === undefined ? undefined : c.keyBits >= 256;
  if (c.keyType === "Ed25519" || c.keyType === "Ed448" || c.keyType.startsWith("ML-DSA")) return true;
  if (c.keyType === "DSA") return false;
  return undefined;
}

export function scoreDomain(f: ScoreFacts): Pick<DomainCheckResult, "score" | "grade" | "headline" | "notes"> {
  const notes: Note[] = [];
  let score = 0;
  const group = f.pq.negotiatedGroup;

  // 1. Post-quantum key exchange.
  if (f.pqPreferred && group) {
    score += 40;
    notes.push({
      level: "good",
      title: "Post-quantum key exchange: yes",
      detail: `Connections to this site use hybrid post-quantum key exchange (${group}). Traffic recorded today can't be decrypted later by a quantum computer.`,
    });
  } else if (f.pqSupported) {
    score += 25;
    notes.push({
      level: "warn",
      title: "Post-quantum key exchange: supported, but not preferred",
      detail: `The server accepts hybrid post-quantum key exchange (${[...(f.pq.x25519mlkem768 ? ["X25519MLKEM768"] : []), ...f.pq.otherGroups].join(", ")}) when it is the only option, but when a browser offers it alongside classic options the server picks ${group ?? "a classical group"}. In practice most visitors still get classical key exchange, which a future quantum computer could break on recorded traffic. The fix is a server-side preference change.`,
    });
  } else if (f.pqInconclusive) {
    notes.push({
      level: "warn",
      title: "Post-quantum key exchange: couldn't confirm",
      detail: `We couldn't get a clear answer about post-quantum key exchange (${f.pqInconclusive}). We are not reporting it as supported. Try again later.`,
    });
  } else {
    notes.push({
      level: "bad",
      title: "Post-quantum key exchange: no",
      detail: `This site uses classical key exchange only${group ? ` (${group})` : ""}. Someone recording traffic today could decrypt it once large quantum computers exist ("harvest now, decrypt later"). The fix is enabling the hybrid group X25519MLKEM768, which current Chrome, Firefox, Safari and Edge already support.`,
    });
  }
  if (f.pq.x25519kyber768Draft && !f.pqSupported) {
    notes.push({
      level: "info",
      title: "Only the old draft Kyber group",
      detail: "The server still accepts the pre-standard X25519Kyber768Draft00 group, which browsers have dropped. It should move to the standard X25519MLKEM768.",
    });
  }
  if (f.pq.otherGroups.length > 0) {
    notes.push({
      level: "info",
      title: "Other post-quantum groups",
      detail: `The server also accepts: ${f.pq.otherGroups.join(", ")}.`,
    });
  }

  // 2. TLS 1.3.
  if (f.tls.supportsTls13) {
    score += 25;
    notes.push({ level: "good", title: "TLS 1.3: yes", detail: "The site supports TLS 1.3, the current version of the protocol and the one post-quantum key exchange is built on." });
  } else {
    notes.push({
      level: "bad",
      title: "TLS 1.3: no",
      detail: `The best version this site offers is ${f.tls.version ?? "older than TLS 1.3"}. Post-quantum key exchange needs TLS 1.3, so upgrading is the first step.`,
    });
  }

  // 3. Legacy TLS.
  if (f.tls.acceptsLegacyTls === true) {
    notes.push({
      level: "bad",
      title: "Old TLS versions still accepted",
      detail: `The server still agrees to ${f.legacyVersionName ?? "TLS 1.0/1.1"}, which were retired in 2021 (RFC 8996) and have known weaknesses. Turn them off.`,
    });
  } else if (f.tls.acceptsLegacyTls === false) {
    score += 15;
    notes.push({ level: "good", title: "Old TLS versions refused", detail: "The server refuses TLS 1.0 and 1.1." });
  } else {
    score += 7;
    notes.push({
      level: "info",
      title: "Old TLS versions not tested",
      detail: f.legacyTested ? "We couldn't tell whether the server still accepts TLS 1.0/1.1." : "We didn't test for TLS 1.0/1.1 this time.",
    });
  }

  // 4 + 5. Certificate.
  let capAt: Grade | undefined;
  const c = f.certificate;
  if (c) {
    const strong = certKeyStrong(c);
    const keyDesc = c.keyType === "RSA" ? `RSA ${c.keyBits ?? "?"}-bit` : c.keyType === "EC" ? `ECDSA ${c.curve ?? `${c.keyBits ?? "?"}-bit`}` : c.keyType;
    if (f.certAuthorized === false) {
      capAt = "D";
      notes.push({
        level: "bad",
        title: "Certificate not trusted",
        detail: `Browsers would show a warning for this certificate${f.certAuthorizationError ? ` (${f.certAuthorizationError})` : ""}.`,
      });
    } else if (strong === false) {
      notes.push({ level: "bad", title: "Weak certificate key", detail: `The certificate uses ${keyDesc}, which is too weak even against today's computers.` });
    } else {
      score += 10;
    }
    if (c.keyType.startsWith("ML-DSA")) {
      notes.push({ level: "good", title: "Post-quantum certificate", detail: `The certificate is signed with ${c.keyType}, a post-quantum signature.` });
    } else if (strong !== false) {
      notes.push({
        level: "info",
        title: `Certificate: ${keyDesc}`,
        detail: `Like every public website today, the certificate uses ${keyDesc}, which a large quantum computer could eventually forge. That's expected for now: post-quantum (ML-DSA) certificates aren't issued by public CAs yet. Unlike key exchange, a forged certificate can't unlock past traffic, so this is lower urgency. Watch for ML-DSA certificate support.`,
      });
    }
    if (c.daysRemaining < 0) {
      capAt = "D";
      notes.push({ level: "bad", title: "Certificate expired", detail: `The certificate expired ${-c.daysRemaining} day(s) ago.` });
    } else if (c.daysRemaining <= 14) {
      score += 5;
      notes.push({ level: "warn", title: "Certificate expires soon", detail: `The certificate expires in ${c.daysRemaining} day(s).` });
    } else {
      score += 10;
    }
  } else {
    notes.push({ level: "info", title: "Certificate not read", detail: "We couldn't read the server's certificate." });
  }

  let grade = gradeFor(score);
  if (!f.pqPreferred) grade = capGrade(grade, "B");
  if (capAt) grade = capGrade(grade, capAt);

  if (f.extraNotes) notes.push(...f.extraNotes);
  const rank = { bad: 0, warn: 1, good: 2, info: 3 } as const;
  // Keep the PQ note first (it is the headline topic), then most important first.
  const [first, ...rest] = notes;
  rest.sort((a, b) => rank[a.level] - rank[b.level]);
  const sorted = first ? [first, ...rest] : rest;

  const headline = f.pqPreferred
    ? `Protected with post-quantum key exchange (${group}).`
    : f.pqSupported
      ? "Supports post-quantum key exchange, but doesn't use it by default."
      : f.pqInconclusive
        ? "Couldn't confirm post-quantum key exchange support."
        : f.tls.supportsTls13
          ? "Not quantum-safe yet: uses classical key exchange only."
          : "Not quantum-safe: no TLS 1.3 and no post-quantum key exchange.";

  return { score, grade, headline, notes: sorted };
}
