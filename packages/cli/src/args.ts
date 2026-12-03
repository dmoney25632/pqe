/**
 * Tiny argument parser: flags (--x, --x=v, --x v, -o v), repeatable options, --no-<flag>,
 * and positionals. Unknown flags are errors, so typos don't silently do nothing.
 */
export interface FlagSpec {
  /**
   * "boolean" flags take no value; "string" take one; "list" is a repeatable/comma-separated string.
   * "optional" takes a value only as `--x=v` or when the next argument ends in `.json` (so `--x src` keeps
   * `src` as a positional); bare `--x` is `true`, `--no-x` is `false`.
   */
  type: "boolean" | "string" | "list" | "optional";
  short?: string;
}

export interface Parsed {
  flags: Record<string, string | boolean | string[] | undefined>;
  positionals: string[];
}

export class UsageError extends Error {}

export function parseArgs(argv: string[], spec: Record<string, FlagSpec>): Parsed {
  const flags: Parsed["flags"] = {};
  const positionals: string[] = [];
  const byShort = new Map(Object.entries(spec).filter(([, s]) => s.short).map(([k, s]) => [s.short!, k]));
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--") {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    let name: string | undefined;
    let value: string | undefined;
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      name = eq >= 0 ? arg.slice(2, eq) : arg.slice(2);
      value = eq >= 0 ? arg.slice(eq + 1) : undefined;
      const negated = spec[name.slice(3)]?.type;
      if (!(name in spec) && name.startsWith("no-") && (negated === "boolean" || negated === "optional")) {
        flags[name.slice(3)] = false;
        continue;
      }
    } else if (/^-[A-Za-z]$/.test(arg)) {
      name = byShort.get(arg.slice(1));
      if (!name) throw new UsageError(`Unknown option ${arg}`);
    } else {
      positionals.push(arg);
      continue;
    }
    const s = spec[name];
    if (!s) throw new UsageError(`Unknown option --${name}`);
    if (s.type === "boolean") {
      if (value !== undefined) flags[name] = !/^(false|0|no)$/i.test(value);
      else flags[name] = true;
      continue;
    }
    if (s.type === "optional") {
      if (value === undefined && argv[i + 1] !== undefined && /\.json$/i.test(argv[i + 1]!) && !argv[i + 1]!.startsWith("-")) value = argv[++i];
      if (value === "") throw new UsageError(`Option --${name} needs a value after "="`);
      flags[name] = value ?? true;
      continue;
    }
    if (value === undefined) {
      value = argv[++i];
      if (value === undefined || (value.startsWith("-") && value.length > 1)) throw new UsageError(`Option --${name} needs a value`);
    }
    if (s.type === "list") {
      const prev = (flags[name] as string[] | undefined) ?? [];
      flags[name] = [...prev, ...value.split(",").map((v) => v.trim()).filter(Boolean)];
    } else flags[name] = value;
  }
  return { flags, positionals };
}
