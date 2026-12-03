import { describe, expect, it } from "vitest";
import { parseArgs, UsageError } from "../src/args";

const spec = {
  json: { type: "boolean" },
  output: { type: "string", short: "o" },
  exclude: { type: "list" },
  tests: { type: "boolean" },
} as const;

describe("parseArgs", () => {
  it("parses flags, values, lists and positionals", () => {
    const r = parseArgs(["src", "--json", "-o", "out.json", "--exclude", "a/**,b", "--exclude=c", "--no-tests"], spec as never);
    expect(r.positionals).toEqual(["src"]);
    expect(r.flags).toEqual({ json: true, output: "out.json", exclude: ["a/**", "b", "c"], tests: false });
  });
  it("rejects unknown options and missing values", () => {
    expect(() => parseArgs(["--nope"], spec as never)).toThrow(UsageError);
    expect(() => parseArgs(["-x"], spec as never)).toThrow(UsageError);
    expect(() => parseArgs(["--output"], spec as never)).toThrow(/needs a value/);
  });
  it("treats everything after -- as positional", () => {
    expect(parseArgs(["--", "--json"], spec as never).positionals).toEqual(["--json"]);
  });
});
