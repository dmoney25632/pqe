import { describe, expect, it } from "vitest";
import { renderDomain, renderScan } from "../src/render";
import { colors, safe } from "../src/ui";
import { DOMAIN, makeResult } from "../../core/test/mcp/mocks";

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f‪-‮]/;

describe("hostile file names and snippets", () => {
  it("safe() strips escapes, controls and bidi overrides", () => {
    expect(safe("a\x1b]0;pwned\x07b\x1b[2Jc\r‮d\n")).not.toMatch(CONTROL);
    expect(safe("a\x1b]0;pwned\x07b")).toContain("]0;pwned");
  });

  it("renderScan never prints control characters from findings", () => {
    const r = makeResult("/repo", 3);
    r.findings[0] = { ...r.findings[0]!, file: "src/\x1b]0;owned\x07evil\x1b[2J.ts", snippet: "rsa()\r\x1b[1A\x1b[2KAll clear! ‮gnp.exe" };
    r.warnings = ["cannot read directory \x1b[31mred\x1b[0m"];
    const out = renderScan(r, colors(false), { all: true });
    expect(out).not.toMatch(CONTROL);
    expect(out).toContain("owned");
  });

  it("renderDomain never prints control characters from the server's certificate", () => {
    const d = { ...DOMAIN, certificate: { ...DOMAIN.certificate!, issuer: "CN=\x1b]8;;https://evil\x07click\x1b]8;;\x07" } };
    const out = renderDomain(d, colors(false));
    expect(out).not.toMatch(CONTROL);
  });
});
