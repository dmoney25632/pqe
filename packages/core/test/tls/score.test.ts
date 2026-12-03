import { describe, expect, it } from "vitest";
import { gradeFor, scoreDomain, type ScoreFacts } from "../../src/tls/score";

const cert = (o: Partial<NonNullable<ScoreFacts["certificate"]>> = {}) => ({
  subject: "CN=example.com",
  issuer: "CN=CA",
  keyType: "EC",
  keyBits: 256,
  curve: "P-256",
  signatureAlgorithm: "ecdsa-with-SHA256",
  validFrom: "2026-01-01T00:00:00.000Z",
  validTo: "2027-01-01T00:00:00.000Z",
  daysRemaining: 60,
  ...o,
});

const base = (o: Partial<ScoreFacts> = {}): ScoreFacts => ({
  pq: { x25519mlkem768: true, x25519kyber768Draft: false, otherGroups: [], negotiatedGroup: "X25519MLKEM768" },
  tls: { version: "TLSv1.3", supportsTls13: true, acceptsLegacyTls: false },
  certificate: cert(),
  pqPreferred: true,
  pqSupported: true,
  certAuthorized: true,
  legacyTested: true,
  ...o,
});

describe("scoreDomain", () => {
  it("PQ + TLS 1.3 + no legacy + good cert = 100, A", () => {
    const s = scoreDomain(base());
    expect(s.score).toBe(100);
    expect(s.grade).toBe("A");
    expect(s.headline).toMatch(/X25519MLKEM768/);
    expect(s.notes[0]).toMatchObject({ level: "good" });
    expect(s.notes[0]!.detail).toMatch(/can't be decrypted later/);
  });

  it("classical TLS 1.3 site = 60, C, PQ note is bad and first", () => {
    const s = scoreDomain(base({ pq: { x25519mlkem768: false, x25519kyber768Draft: false, otherGroups: [], negotiatedGroup: "X25519" }, pqPreferred: false, pqSupported: false }));
    expect(s.score).toBe(60);
    expect(s.grade).toBe("C");
    expect(s.notes[0]).toMatchObject({ level: "bad", title: expect.stringMatching(/Post-quantum/) });
    expect(s.headline).toMatch(/classical/);
  });

  it("PQ supported but not preferred is capped below A", () => {
    const s = scoreDomain(base({ pq: { x25519mlkem768: true, x25519kyber768Draft: false, otherGroups: [], negotiatedGroup: "X25519" }, pqPreferred: false }));
    expect(s.score).toBe(85);
    expect(s.grade).toBe("B");
    expect(s.notes[0]!.level).toBe("warn");
  });

  it("legacy TLS costs points", () => {
    const s = scoreDomain(base({ tls: { version: "TLSv1.3", supportsTls13: true, acceptsLegacyTls: true }, legacyVersionName: "TLSv1.1" }));
    expect(s.score).toBe(85);
    expect(s.notes.some((n) => n.level === "bad" && n.detail.includes("TLSv1.1"))).toBe(true);
  });

  it("legacy untested gets partial credit and an info note", () => {
    const s = scoreDomain(base({ tls: { version: "TLSv1.3", supportsTls13: true }, legacyTested: false }));
    expect(s.score).toBe(92);
    expect(s.notes.some((n) => n.title.includes("not tested"))).toBe(true);
  });

  it("TLS 1.2 only, no PQ = F", () => {
    const s = scoreDomain(base({ pq: { x25519mlkem768: false, x25519kyber768Draft: false, otherGroups: [] }, pqPreferred: false, pqSupported: false, tls: { version: "TLSv1.2", supportsTls13: false, acceptsLegacyTls: true } }));
    expect(s.score).toBe(20);
    expect(s.grade).toBe("F");
    expect(s.headline).toMatch(/no TLS 1.3/);
  });

  it("does not punish normal RSA/ECDSA certs, but explains them", () => {
    const s = scoreDomain(base({ certificate: cert({ keyType: "RSA", keyBits: 2048, curve: undefined }) }));
    expect(s.score).toBe(100);
    expect(s.notes.some((n) => n.level === "info" && /ML-DSA/.test(n.detail))).toBe(true);
  });

  it("weak RSA and expired / untrusted certs are penalised and capped", () => {
    expect(scoreDomain(base({ certificate: cert({ keyType: "RSA", keyBits: 1024 }) })).score).toBe(90);
    const expired = scoreDomain(base({ certificate: cert({ daysRemaining: -3 }) }));
    expect(expired.grade).toBe("D");
    const untrusted = scoreDomain(base({ certAuthorized: false, certAuthorizationError: "CERT_HAS_EXPIRED" }));
    expect(untrusted.grade).toBe("D");
    expect(scoreDomain(base({ certificate: cert({ daysRemaining: 5 }) })).score).toBe(95);
  });

  it("inconclusive PQ never claims support", () => {
    const s = scoreDomain(base({ pq: { x25519mlkem768: false, x25519kyber768Draft: false, otherGroups: [] }, pqPreferred: false, pqSupported: false, pqInconclusive: "timeout" }));
    expect(s.headline).toMatch(/Couldn't confirm/);
    expect(s.notes[0]!.level).toBe("warn");
  });

  it("grade thresholds", () => {
    expect([100, 90, 89, 75, 74, 60, 59, 40, 39, 0].map(gradeFor)).toEqual(["A", "A", "B", "B", "C", "C", "D", "D", "F", "F"]);
  });
});
