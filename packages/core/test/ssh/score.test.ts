import { describe, expect, it } from "vitest";
import { classifyKex, findWeak, terrapinExposed } from "../../src/ssh/algorithms";
import { scoreSsh, SSHD_KEX_LINE, type SshScoreFacts } from "../../src/ssh/score";

const MODERN_HOSTKEYS = ["ssh-ed25519", "ecdsa-sha2-nistp256", "rsa-sha2-512", "rsa-sha2-256"];

function facts(kex: string[], o: { software?: string; hostKeys?: string[]; ciphers?: string[]; macs?: string[]; strictKex?: boolean } = {}): SshScoreFacts {
  const cls = classifyKex(kex);
  const hostKeys = o.hostKeys ?? MODERN_HOSTKEYS;
  const ciphers = o.ciphers ?? ["aes256-gcm@openssh.com", "aes128-ctr"];
  const macs = o.macs ?? ["hmac-sha2-256-etm@openssh.com"];
  const strictKex = o.strictKex ?? true;
  return {
    host: "ssh.example.com",
    port: 22,
    ...(o.software ? { software: o.software } : {}),
    pq: { ...cls, offered: cls.mlkem768x25519 || cls.sntrup761x25519 || cls.otherPqKex.length > 0 },
    hostKeyAlgorithms: hostKeys,
    strictKex,
    terrapin: terrapinExposed(ciphers, macs, strictKex),
    weak: findWeak({ kex, hostKey: hostKeys, ciphers, macs }),
  };
}

describe("classifyKex", () => {
  it("recognises both sntrup names, mlkem and other PQ names", () => {
    expect(classifyKex(["sntrup761x25519-sha512@openssh.com"])).toEqual({ mlkem768x25519: false, sntrup761x25519: true, otherPqKex: [] });
    expect(classifyKex(["mlkem768x25519-sha256", "mlkem1024nistp384-sha384", "curve25519-sha256"])).toEqual({
      mlkem768x25519: true,
      sntrup761x25519: false,
      otherPqKex: ["mlkem1024nistp384-sha384"],
    });
  });
});

describe("scoreSsh", () => {
  it("OpenSSH 10 defaults: 100, A, no fix", () => {
    const s = scoreSsh(facts(["mlkem768x25519-sha256", "sntrup761x25519-sha512", "sntrup761x25519-sha512@openssh.com", "curve25519-sha256"], { software: "OpenSSH_10.0" }));
    expect(s.score).toBe(100);
    expect(s.grade).toBe("A");
    expect(s.headline).toMatch(/mlkem768x25519-sha256/);
    expect(s.notes[0]).toMatchObject({ level: "good", title: expect.stringMatching(/Post-quantum key exchange: yes/) });
    expect(s.fix).toBeUndefined();
    expect(s.notes.some((n) => /Host keys/.test(n.title) && /lower urgency/.test(n.detail))).toBe(true);
  });

  it("sntrup only (OpenSSH 9.6): A, but suggests ML-KEM and an upgrade", () => {
    const s = scoreSsh(facts(["sntrup761x25519-sha512@openssh.com", "curve25519-sha256"], { software: "OpenSSH_9.6p1 Ubuntu-3ubuntu13" }));
    expect(s.score).toBe(95);
    expect(s.grade).toBe("A");
    expect(s.notes.some((n) => n.title === "ML-KEM not offered yet")).toBe(true);
    expect(s.fix?.summary).toMatch(/Upgrade OpenSSH to 10\.0/);
    expect(s.fix?.sshdConfig).toContain(SSHD_KEX_LINE);
    expect(s.fix?.verify.join("\n")).toMatch(/ssh -Q kex/);
    expect(s.fix?.verify.join("\n")).toMatch(/grep 'kex: algorithm'/);
  });

  it("classical only: C at best, bad PQ note first, harvest-now-decrypt-later explained", () => {
    const s = scoreSsh(facts(["curve25519-sha256", "ecdh-sha2-nistp256"], { software: "OpenSSH_8.2p1" }));
    expect(s.score).toBe(60);
    expect(s.grade).toBe("C");
    expect(s.notes[0]).toMatchObject({ level: "bad", title: "Post-quantum key exchange: no" });
    expect(s.notes[0]!.detail).toMatch(/harvest now, decrypt later/);
    expect(s.headline).toMatch(/classical/);
    expect(s.fix?.summary).toMatch(/Upgrade OpenSSH/);
    // 8.5+ can do sntrup in the meantime; 8.2 can't, so no stopgap line.
    expect(s.fix?.sshdConfig).not.toMatch(/8\.5-9\.8/);
    expect(s.notes.some((n) => /OpenSSH 8\.2 is behind/.test(n.title) && /predates/.test(n.detail))).toBe(true);
  });

  it("OpenSSH 10 with PQ removed blames a config override", () => {
    const s = scoreSsh(facts(["curve25519-sha256"], { software: "OpenSSH_10.0p2" }));
    expect(s.fix?.summary).toMatch(/override/);
    expect(s.fix?.sshdConfig).toContain(SSHD_KEX_LINE);
  });

  it("non-OpenSSH servers get generic advice", () => {
    const s = scoreSsh(facts(["curve25519-sha256"], { software: "dropbear_2020.81" }));
    expect(s.fix?.summary).toMatch(/Update the SSH server \(dropbear_2020\.81\)/);
  });

  it("weak legacy configuration: listed, penalised and capped at D", () => {
    const f = facts(["mlkem768x25519-sha256", "diffie-hellman-group1-sha1", "diffie-hellman-group14-sha1"], {
      hostKeys: ["ssh-rsa", "ssh-dss", "rsa-sha2-256"],
      ciphers: ["aes128-cbc", "3des-cbc", "chacha20-poly1305@openssh.com"],
      macs: ["hmac-md5", "hmac-sha1", "hmac-sha2-256-etm@openssh.com"],
      strictKex: false,
    });
    expect(f.terrapin).toBe(true);
    const names = f.weak.map((w) => w.algorithm);
    expect(names).toEqual(expect.arrayContaining(["diffie-hellman-group1-sha1", "diffie-hellman-group14-sha1", "ssh-rsa", "ssh-dss", "aes128-cbc", "3des-cbc", "hmac-md5", "hmac-sha1"]));
    expect(f.weak.find((w) => w.algorithm === "hmac-sha1")?.severity).toBe("low");
    const s = scoreSsh(f);
    expect(s.score).toBe(40);
    expect(s.grade).toBe("D");
    expect(s.notes.some((n) => /Terrapin/.test(n.title))).toBe(true);
    expect(s.notes.some((n) => n.level === "bad" && /Weak key exchanges offered/.test(n.title))).toBe(true);
    expect(s.fix?.sshdConfig).toMatch(/KexAlgorithms -diffie-hellman-group1-sha1,diffie-hellman-group14-sha1/);
    expect(s.fix?.sshdConfig).toMatch(/Ciphers -aes128-cbc,3des-cbc/);
    expect(s.fix?.sshdConfig).toMatch(/MACs -hmac-md5$/m);
    expect(s.fix?.sshdConfig).toMatch(/HostKeyAlgorithms -ssh-rsa,ssh-dss/);
    expect(s.fix?.summary).toMatch(/strict KEX/);
  });

  it("no strict KEX is fine without affected ciphers", () => {
    expect(terrapinExposed(["aes256-gcm@openssh.com", "aes128-ctr"], ["hmac-sha2-256-etm@openssh.com"], false)).toBe(false);
    expect(terrapinExposed(["aes128-cbc"], ["hmac-sha2-256-etm@openssh.com"], false)).toBe(true);
    expect(terrapinExposed(["chacha20-poly1305@openssh.com"], [], true)).toBe(false);
  });

  it("uses the port in verify commands", () => {
    const f = { ...facts(["curve25519-sha256"]), port: 2222 };
    const s = scoreSsh(f);
    expect(s.fix?.verify.join("\n")).toMatch(/ssh -vv -p 2222 ssh\.example\.com/);
    expect(s.fix?.verify.join("\n")).toMatch(/npx -y pqe-cli ssh ssh\.example\.com --port 2222/);
  });
});
