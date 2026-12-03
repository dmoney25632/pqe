/**
 * Live network tests. Skipped unless PQE_LIVE=1.
 *   PQE_LIVE=1 npx vitest run test/tls/live.test.ts
 * Expectations were cross-checked against `openssl s_client -groups X25519MLKEM768` (OpenSSL 3.6)
 * on 2026-12-03; sites can change their configuration, so failures here may be real-world drift.
 */
import { describe, expect, it } from "vitest";
import { checkDomain } from "../../src/tls/index";

const live = process.env.PQE_LIVE === "1";

describe.skipIf(!live)("live checkDomain", () => {
  const show = (r: Awaited<ReturnType<typeof checkDomain>>) =>
    console.log(
      `${r.host.padEnd(28)} pq=${String(r.pq.x25519mlkem768).padEnd(5)} negotiated=${(r.pq.negotiatedGroup ?? "-").padEnd(15)} kyberDraft=${String(r.pq.x25519kyber768Draft).padEnd(5)} other=[${r.pq.otherGroups.join(",")}] ${r.tls.version} legacy=${r.tls.acceptsLegacyTls} cert=${r.certificate?.keyType}${r.certificate?.keyBits ?? ""}/${r.certificate?.signatureAlgorithm} ${r.score} ${r.grade} | ${r.headline}`,
    );

  it.each(["pq.cloudflareresearch.com", "cloudflare.com", "google.com"])("%s negotiates X25519MLKEM768", async (h) => {
    const r = await checkDomain(h);
    show(r);
    expect(r.reachable).toBe(true);
    expect(r.pq.x25519mlkem768).toBe(true);
    expect(r.pq.negotiatedGroup).toBe("X25519MLKEM768");
    expect(r.tls.supportsTls13).toBe(true);
  }, 30_000);

  it.each(["github.com", "chase.com", "amazon.com"])("%s: classical only (as of 2026-12)", async (h) => {
    const r = await checkDomain(h);
    show(r);
    expect(r.reachable).toBe(true);
    expect(r.pq.x25519mlkem768).toBe(false);
    expect(r.pq.negotiatedGroup).toBe("X25519");
  }, 30_000);

  it.each(["example.com", "microsoft.com", "wellsfargo.com", "bankofamerica.com"])("%s (report only)", async (h) => {
    const r = await checkDomain(h);
    show(r);
    expect(r.reachable).toBe(true);
  }, 30_000);

  it("unresolvable name", async () => {
    const r = await checkDomain("this-does-not-exist-pqe-test.invalid-tld-zzz");
    expect(r.reachable).toBe(false);
  }, 30_000);
});
