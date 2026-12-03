import { describe, expect, it } from "vitest";
import { resolveAlgorithm, resolveLanguage } from "../../src/mcp/lookup";
import { parseFrontMatter } from "../../src/mcp/learn";
import { ALGS } from "./mocks";

describe("resolveAlgorithm (with an explicit list)", () => {
  it.each([
    ["rsa", "rsa", "id"],
    ["RSA", "rsa", "id"],
    ["RSA-2048", "rsa", "alias"],
    ["Kyber", "ml-kem-768", "alias"],
    ["ML-KEM", "ml-kem-768", "alias"],
    ["X25519Kyber768", "x25519mlkem768", "alias"],
    ["ECDSA P-256", "ecdsa", "alias"],
    ["aes128", "aes-128-gcm", "alias"],
  ])("%s -> %s", (q, id, how) => {
    const m = resolveAlgorithm(q, ALGS);
    expect(m.algorithm?.id).toBe(id);
    expect(m.how).toBe(how);
  });
  it("returns none for garbage", () => {
    expect(resolveAlgorithm("qqqq", ALGS).how).toBe("none");
  });
  it("languages", () => {
    expect(resolveLanguage("TS")).toBe("typescript");
    expect(resolveLanguage("golang")).toBe("go");
    expect(resolveLanguage("C#")).toBe("csharp");
    expect(resolveLanguage("klingon")).toBeUndefined();
  });
});

describe("parseFrontMatter", () => {
  it("parses simple keys", () => {
    const r = parseFrontMatter("---\ntitle: \"Hi: there\"\norder: 3\n---\n\nBody");
    expect(r.data).toEqual({ title: "Hi: there", order: "3" });
    expect(r.body.trim()).toBe("Body");
  });
});
