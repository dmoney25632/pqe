// OWNER: interfaces agent.
/**
 * The pqe MCP tools, resources and prompts. One definition, used by:
 *  - the local stdio server (`npx -y pqe mcp`, allowFilesystem: true)
 *  - the remote HTTP server on the website (allowFilesystem: false: only tools that take content/hosts)
 */
import { lookup } from "node:dns/promises";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { isIP } from "node:net";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { ResourceTemplate, type McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { ALGORITHMS, findMigrationGuides, getAlgorithm, getMigrationGuide, MIGRATION_GUIDES } from "../knowledge";
import { toCBOM, toSARIF } from "../report";
import { scan, scanFiles } from "../scanner";
import { checkDomain } from "../tls";
import type { Language, MigrationGuide, ScanOptions, ScanResult, Severity } from "../types";
import { formatAlgorithm, formatDomain, formatGuide, formatScanSummary } from "./format";
import { getLearnArticle, loadLearnArticles } from "./learn";
import { resolveAlgorithm, resolveLanguage } from "./lookup";
import { buildReadinessPlan } from "./plan";
import { learnUrl, SITE_URL } from "./site";

export * from "./site";
export * from "./format";
export { buildReadinessPlan, type PlanInput } from "./plan";
export { resolveAlgorithm, resolveLanguage, norm, type AlgorithmMatch } from "./lookup";
export { loadLearnArticles, getLearnArticle, findLearnDir, learnDirCandidates, parseFrontMatter } from "./learn";

export interface PqeToolOptions {
  /**
   * true for the local stdio server (`npx pqe mcp`): enables scan_path, which reads the user's disk.
   * false for the remote HTTP server on the website: only tools that take content/hosts as input.
   */
  allowFilesystem: boolean;
  /** Where the Learn Markdown lives, if not in one of the default places (see ./learn.ts). */
  learnDir?: string;
  /** Working directory that relative scan paths resolve against. Default process.cwd(). */
  cwd?: string;
}

const SEVERITY = z.enum(["critical", "high", "medium", "low", "info"]);
/** Upper bounds for pasted code: generous locally, tighter on the shared remote server. */
const LIMITS = {
  local: { files: 2000, bytes: 20_000_000 },
  remote: { files: 200, bytes: 2_000_000 },
};
/** Ports the remote server may probe (avoid turning the website into a port scanner). */
const REMOTE_PORTS = new Set([443, 8443, 465, 563, 636, 853, 989, 990, 992, 993, 994, 995, 5061, 6697, 8883]);

function text(t: string): CallToolResult {
  return { content: [{ type: "text", text: t }] };
}

function fail(message: string): CallToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

function errorMessage(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/not implemented/i.test(m)) return "This pqe build does not implement that yet (" + m + "). Please update pqe.";
  return m;
}

/** Run a handler, turning thrown errors into a readable tool error instead of a protocol error. */
function safe<A>(fn: (args: A) => Promise<CallToolResult> | CallToolResult) {
  return async (args: A): Promise<CallToolResult> => {
    try {
      return await fn(args);
    } catch (e) {
      return fail(`pqe error: ${errorMessage(e)}`);
    }
  };
}

/** "https://Example.com:8443/path" -> { host: "example.com", port: 8443 } */
export function parseHostInput(input: string, port?: number): { host: string; port: number } {
  let s = input.trim();
  let p = port;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
    const u = new URL(s);
    s = u.hostname;
    if (!p && u.port) p = Number(u.port);
  } else {
    s = s.replace(/[/?#].*$/, "");
    const m = /^\[([^\]]+)\](?::(\d+))?$/.exec(s) ?? (s.split(":").length === 2 ? /^([^:]+):(\d+)$/.exec(s) : null);
    if (m) {
      s = m[1]!;
      if (!p && m[2]) p = Number(m[2]);
    }
  }
  s = s.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  if (!s) throw new Error(`"${input}" is not a host name.`);
  return { host: s, port: p ?? 443 };
}

function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number) as [number, number];
    return (
      a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224
    );
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return isPrivateAddress(v.slice(7));
  return v === "::" || v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("ff");
}

/** On the remote server, refuse internal hosts and unusual ports. */
async function guardRemoteHost(host: string, port: number): Promise<void> {
  if (!REMOTE_PORTS.has(port)) {
    throw new Error(`The hosted pqe server only checks standard TLS ports (${[...REMOTE_PORTS].join(", ")}). Run pqe locally (npx -y pqe check ${host} --port ${port}) for others.`);
  }
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("The hosted pqe server only checks public hosts. Run `npx -y pqe check` locally for internal ones.");
  }
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (addrs.length === 0 || addrs.some((a) => isPrivateAddress(a.address))) {
    throw new Error("The hosted pqe server only checks public hosts. Run `npx -y pqe check` locally for internal ones.");
  }
}

function scanOpts(a: { exclude?: string[]; minSeverity?: Severity; includeTests?: boolean }): Omit<ScanOptions, "root"> {
  const o: Omit<ScanOptions, "root"> = {};
  if (a.exclude?.length) o.exclude = a.exclude;
  if (a.minSeverity) o.minSeverity = a.minSeverity;
  if (a.includeTests !== undefined) o.includeTests = a.includeTests;
  return o;
}

type Format = "summary" | "full" | "cbom" | "sarif";

function render(result: ScanResult, format: Format, page: { limit?: number; offset?: number }, toolName: string): CallToolResult {
  switch (format) {
    case "full":
      return text(JSON.stringify(result, null, 2));
    case "cbom":
      return text(JSON.stringify(toCBOM(result), null, 2));
    case "sarif":
      return text(JSON.stringify(toSARIF(result), null, 2));
    default:
      return text(formatScanSummary(result, { ...page, toolName }));
  }
}

function collectFiles(
  a: { files?: { path: string; content: string }[]; code?: string; filename?: string },
  remote: boolean,
): { path: string; content: string }[] {
  const files = [...(a.files ?? [])];
  if (a.code !== undefined) files.push({ path: a.filename?.trim() || "snippet.txt", content: a.code });
  if (!files.length) throw new Error("Pass `files` ([{path, content}]) or `code` (with a `filename` so the language can be detected).");
  const lim = remote ? LIMITS.remote : LIMITS.local;
  if (files.length > lim.files) throw new Error(`Too many files (${files.length}); the limit is ${lim.files}. Split the request.`);
  const bytes = files.reduce((n, f) => n + Buffer.byteLength(f.content, "utf8"), 0);
  if (bytes > lim.bytes) throw new Error(`Too much code (${bytes} bytes); the limit is ${lim.bytes}. Split the request.`);
  return files;
}

function resolveRoot(cwd: string, p: string | undefined): string {
  const root = resolve(cwd, p?.trim() || ".");
  try {
    statSync(root);
  } catch {
    throw new Error(`Path not found: ${root}. Pass an absolute path, or one relative to ${cwd}.`);
  }
  return root;
}

/** Pick the best migration guides for an algorithm and/or language. */
export function pickGuides(q: { algorithmId?: string; language?: Language; guideId?: string }): MigrationGuide[] {
  if (q.guideId) {
    const g = getMigrationGuide(q.guideId);
    return g ? [g] : [];
  }
  let guides = findMigrationGuides({ algorithmId: q.algorithmId, language: q.language });
  // Treat TypeScript and JavaScript as one ecosystem.
  if (!guides.length && q.language && (q.language === "typescript" || q.language === "javascript")) {
    guides = findMigrationGuides({ algorithmId: q.algorithmId, language: q.language === "typescript" ? "javascript" : "typescript" });
  }
  // Fall back to the algorithm's family (e.g. "rsa-2048" -> guides for "rsa").
  if (!guides.length && q.algorithmId) {
    const base = q.algorithmId.replace(/-[0-9]+.*$/, "");
    if (base !== q.algorithmId) guides = findMigrationGuides({ algorithmId: base, language: q.language });
  }
  const rank = { ready: 0, "available-experimental": 1, "not-yet": 2 } as const;
  return guides.slice().sort((a, b) => rank[a.maturity] - rank[b.maturity]);
}

/** Registers every pqe tool, resource and prompt on a server. Shared by the local and remote MCP servers. */
export function registerPqeTools(server: McpServer, opts: PqeToolOptions): void {
  const fsOk = opts.allowFilesystem;
  const cwd = opts.cwd ?? process.cwd();
  const remote = !fsOk;

  // ---------------------------------------------------------------- scan_path
  if (fsOk) {
    server.registerTool(
      "scan_path",
      {
        title: "Scan a folder for quantum-vulnerable crypto",
        description:
          "Scan a local directory or file for cryptography that quantum computers will break (RSA, ECDSA/ECDH, DH, DSA) " +
          "or that is already weak (MD5, SHA-1, DES, RC4, small keys). Use this FIRST when the user asks about post-quantum (PQC) " +
          "readiness, quantum risk, crypto inventory, CBOM, ML-KEM/Kyber migration, or 'what crypto do we use'. " +
          "Runs locally and nothing leaves the machine. Default output is a compact summary: grade, findings grouped by severity with " +
          "file:line, why each matters and the fix. Then use explain_algorithm, get_migration_guide and pq_readiness_plan. " +
          "Use format='full' for raw JSON, 'cbom' for CycloneDX, 'sarif' for code-scanning tools.",
        inputSchema: {
          path: z.string().optional().describe("Directory or file to scan. Absolute, or relative to the server's working directory. Default: working directory."),
          exclude: z.array(z.string()).optional().describe("Extra gitignore-style patterns to skip, e.g. [\"docs/**\", \"*.min.js\"]. .gitignore is always honoured."),
          minSeverity: SEVERITY.optional().describe("Drop findings below this severity. Default: keep all."),
          includeTests: z.boolean().optional().describe("Include tests, fixtures, examples and vendored code (at lowered severity). Default true."),
          format: z.enum(["summary", "full", "cbom", "sarif"]).optional().describe("summary (default, agent-friendly text) | full (ScanResult JSON) | cbom | sarif"),
          limit: z.number().int().min(1).max(500).optional().describe("Summary only: max findings to list. Default 50."),
          offset: z.number().int().min(0).optional().describe("Summary only: skip this many findings, for paging. Default 0."),
        },
        annotations: { title: "Scan a folder for quantum-vulnerable crypto", readOnlyHint: true, openWorldHint: false },
      },
      safe(async (a) => {
        const root = resolveRoot(cwd, a.path);
        const result = await scan({ root, ...scanOpts(a) });
        return render(result, a.format ?? "summary", a, "scan_path");
      }),
    );
  }

  // ---------------------------------------------------------------- scan_code
  server.registerTool(
    "scan_code",
    {
      title: "Scan pasted code for quantum-vulnerable crypto",
      description:
        "Scan source code passed as text (no disk access) for quantum-vulnerable or weak cryptography. Use for snippets the user pasted, " +
        "files you have open, a diff, or when scan_path isn't available (e.g. hosted/remote use). Give real file names with extensions " +
        "(e.g. 'src/auth.ts', 'requirements.txt', 'nginx.conf') so the right rules apply. Same output formats as scan_path.",
      inputSchema: {
        files: z
          .array(z.object({ path: z.string().describe("File name/path, with extension."), content: z.string().describe("File contents.") }))
          .optional()
          .describe("Files to scan."),
        code: z.string().optional().describe("A single snippet, as an alternative to `files`."),
        filename: z.string().optional().describe("File name for `code`, e.g. 'main.go'. Needed to pick the language."),
        minSeverity: SEVERITY.optional(),
        includeTests: z.boolean().optional(),
        format: z.enum(["summary", "full", "cbom", "sarif"]).optional(),
        limit: z.number().int().min(1).max(500).optional(),
        offset: z.number().int().min(0).optional(),
      },
      annotations: { title: "Scan pasted code for quantum-vulnerable crypto", readOnlyHint: true, openWorldHint: false },
    },
    safe(async (a) => {
      const files = collectFiles(a, remote);
      const result = scanFiles(files, scanOpts(a));
      return render(result, a.format ?? "summary", a, "scan_code");
    }),
  );

  // ---------------------------------------------------------------- check_domain
  server.registerTool(
    "check_domain",
    {
      title: "Check a website's TLS for post-quantum key exchange",
      description:
        "Connect to a public host over TLS and report whether it supports hybrid post-quantum key exchange (X25519MLKEM768), its TLS " +
        "version, certificate key/signature algorithm, legacy TLS, and a grade with plain-English notes. Use when the user asks if a " +
        "site/API/domain is quantum-safe or PQ-ready, or to check their own endpoints after a scan. Makes live network connections.",
      inputSchema: {
        host: z.string().describe("Host name or URL, e.g. 'example.com' or 'https://api.example.com'."),
        port: z.number().int().min(1).max(65535).optional().describe("TLS port. Default 443."),
      },
      annotations: { title: "Check a website's TLS for post-quantum key exchange", readOnlyHint: true, openWorldHint: true },
    },
    safe(async (a) => {
      const { host, port } = parseHostInput(a.host, a.port);
      if (remote) await guardRemoteHost(host, port);
      const r = await checkDomain(host, { port });
      return text(formatDomain(r));
    }),
  );

  // ---------------------------------------------------------------- explain_algorithm
  server.registerTool(
    "explain_algorithm",
    {
      title: "Explain a cryptographic algorithm's quantum risk",
      description:
        "Plain-English explanation of an algorithm: what it does, whether quantum computers break it (Shor) or weaken it (Grover), " +
        "what to replace it with, and a link to learn more. Accepts ids or everyday names: 'RSA-2048', 'Kyber', 'ECDSA P-256', 'sha1', " +
        "'X25519MLKEM768', 'Dilithium'. Use when the user asks 'is X quantum safe?', 'what is ML-KEM?', or to explain a scan finding.",
      inputSchema: {
        algorithm: z.string().describe("Algorithm id or name, e.g. 'rsa', 'RSA-2048', 'Kyber', 'ECDSA P-256'."),
      },
      annotations: { title: "Explain a cryptographic algorithm's quantum risk", readOnlyHint: true, openWorldHint: false },
    },
    safe(async (a) => {
      const m = resolveAlgorithm(a.algorithm);
      if (!m.algorithm) {
        const sugg = m.alternatives.length
          ? `Did you mean: ${m.alternatives.map((x) => `${x.name} (${x.id})`).join(", ")}?`
          : `Known ids include: ${ALGORITHMS.slice(0, 30).map((x) => x.id).join(", ")}${ALGORITHMS.length > 30 ? ", ..." : ""}.`;
        return fail([`No algorithm matching "${a.algorithm}" in pqe's knowledge base.`, ALGORITHMS.length ? sugg : "", `Learn: ${learnUrl()}`].filter(Boolean).join(" "));
      }
      const note = m.how === "fuzzy" ? `(Best match for "${a.algorithm}".)\n\n` : "";
      return text(note + formatAlgorithm(m.algorithm, m.alternatives.slice(0, 4)));
    }),
  );

  // ---------------------------------------------------------------- get_migration_guide
  server.registerTool(
    "get_migration_guide",
    {
      title: "Get code migration guides to post-quantum crypto",
      description:
        "Concrete, language-specific migration guides with before/after code (e.g. Node RSA key exchange -> ML-KEM hybrid, Go TLS -> " +
        "X25519MLKEM768, Python cryptography RSA signatures -> ML-DSA), including whether the PQ option is production-ready on that stack. " +
        "Use after a scan when proposing fixes: pass the finding's algorithmId and the file's language, or the guideId the finding suggests.",
      inputSchema: {
        algorithmId: z.string().optional().describe("Algorithm to migrate away from (id or name, e.g. 'rsa', 'ECDH')."),
        language: z.string().optional().describe("Language/stack, e.g. 'typescript', 'python', 'go', 'java', 'rust', 'csharp', 'config'."),
        guideId: z.string().optional().describe("A specific guide id, as given in a finding's fix line."),
      },
      annotations: { title: "Get code migration guides to post-quantum crypto", readOnlyHint: true, openWorldHint: false },
    },
    safe(async (a) => {
      if (!a.algorithmId && !a.language && !a.guideId) {
        const list = MIGRATION_GUIDES.map((g) => `- ${g.id}: ${g.title} [${g.language}, ${g.maturity}]`).join("\n");
        return text(`Pass algorithmId and/or language (or guideId). Available guides (${MIGRATION_GUIDES.length}):\n${list}`);
      }
      const algorithmId = a.algorithmId ? (resolveAlgorithm(a.algorithmId).algorithm?.id ?? a.algorithmId) : undefined;
      const language = resolveLanguage(a.language);
      if (a.language && !language) return fail(`Unknown language "${a.language}". Try: javascript, typescript, python, go, java, kotlin, csharp, rust, c, cpp, php, ruby, swift, config.`);
      const guides = pickGuides({ algorithmId, language, guideId: a.guideId });
      if (!guides.length) {
        const forAlg = algorithmId ? pickGuides({ algorithmId }) : [];
        const alg = algorithmId ? getAlgorithm(algorithmId) : undefined;
        const lines = [`No migration guide for ${[alg?.name ?? algorithmId, language].filter(Boolean).join(" in ")} yet.`];
        if (forAlg.length) lines.push(`Guides for other languages: ${forAlg.map((g) => `${g.id} (${g.language})`).join(", ")}.`);
        if (alg?.replacements.length) lines.push(`General direction: replace ${alg.name} with ${alg.replacements.join(" or ")}. Call explain_algorithm for the reasoning.`);
        lines.push(`More: ${learnUrl()}`);
        return text(lines.join("\n"));
      }
      const top = guides.slice(0, 3);
      const more = guides.length > top.length ? `\n\n(${guides.length - top.length} more: ${guides.slice(3).map((g) => g.id).join(", ")}. Pass guideId to read one.)` : "";
      return text(top.map(formatGuide).join("\n\n---\n\n") + more);
    }),
  );

  // ---------------------------------------------------------------- generate_cbom
  if (fsOk) {
    server.registerTool(
      "generate_cbom",
      {
        title: "Generate a CBOM (CycloneDX crypto bill of materials)",
        description:
          "Scan a local folder and produce a CycloneDX 1.6 Cryptographic Bill of Materials: every algorithm found, where, and its quantum " +
          "status. Use when the user asks for a CBOM, crypto inventory for compliance (e.g. NSM-10, CNSA 2.0, EU PQC roadmap, OMB M-23-02), " +
          "or an artifact to track migration. Optionally writes it to outPath (must be inside the scanned folder).",
        inputSchema: {
          path: z.string().optional().describe("Directory to scan. Default: working directory."),
          outPath: z.string().optional().describe("Optional file to write, e.g. 'cbom.json'. Relative to the scanned folder; must stay inside it."),
          exclude: z.array(z.string()).optional(),
          includeTests: z.boolean().optional().describe("Include tests/fixtures/vendored code. Default false for a CBOM."),
        },
        annotations: {
          title: "Generate a CBOM (CycloneDX crypto bill of materials)",
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      safe(async (a) => {
        const root = resolveRoot(cwd, a.path);
        const result = await scan({ root, ...scanOpts({ exclude: a.exclude, includeTests: a.includeTests ?? false }) });
        const cbom = toCBOM(result);
        const json = JSON.stringify(cbom, null, 2);
        if (a.outPath) {
          const base = statSync(root).isDirectory() ? root : dirname(root);
          const target = resolve(base, a.outPath);
          const rel = relative(base, target);
          if (!rel || rel.startsWith("..") || isAbsolute(rel)) {
            return fail(`outPath must be inside the scanned folder (${base}). Got ${target}.`);
          }
          mkdirSync(dirname(target), { recursive: true });
          writeFileSync(target, json + "\n");
          const comps = Array.isArray((cbom as { components?: unknown[] }).components) ? (cbom as { components: unknown[] }).components.length : undefined;
          return text(
            `Wrote CycloneDX CBOM to ${target}${comps !== undefined ? ` (${comps} components)` : ""}.\n` +
              `${result.summary.headline}\nCommit it and regenerate on each release (or in CI: \`npx -y pqe scan --cbom -o ${rel}\`).`,
          );
        }
        return text(json);
      }),
    );
  }

  // ---------------------------------------------------------------- pq_readiness_plan
  server.registerTool(
    "pq_readiness_plan",
    {
      title: "Build a prioritised post-quantum migration plan",
      description:
        "Turn scan results into a prioritised, explained migration plan: key exchange first (harvest-now-decrypt-later), then already-broken " +
        "crypto, then signatures/certificates, then symmetric/hash upgrades, then inventory, crypto-agility and CI gates. Use when the " +
        "user asks 'where do we start?', 'what's our PQC roadmap?', or wants a plan for their team. " +
        (fsOk ? "Pass `path` to scan a folder, " : "") +
        "pass `files` to scan code, or `algorithms` (ids/names you already know are in use, e.g. from a scan summary).",
      inputSchema: {
        ...(fsOk ? { path: z.string().optional().describe("Folder to scan and plan for.") } : {}),
        files: z.array(z.object({ path: z.string(), content: z.string() })).optional().describe("Code to scan and plan for."),
        algorithms: z.array(z.string()).optional().describe("Algorithms in use, e.g. ['RSA-2048', 'ECDH P-256', 'SHA-1', 'AES-128-GCM']."),
        dataLifetimeYears: z.number().min(0).max(100).optional().describe("How many years the data must stay confidential. Sharpens harvest-now-decrypt-later urgency."),
        includeTests: z.boolean().optional().describe("Count tests/fixtures. Default false."),
      },
      annotations: { title: "Build a prioritised post-quantum migration plan", readOnlyHint: true, openWorldHint: false },
    },
    safe(async (a) => {
      const args = a as typeof a & { path?: string };
      let result: ScanResult | undefined;
      const o = scanOpts({ includeTests: a.includeTests ?? false });
      if (args.path !== undefined && fsOk) result = await scan({ root: resolveRoot(cwd, args.path), ...o });
      else if (a.files?.length) result = scanFiles(collectFiles({ files: a.files }, remote), o);
      const algorithms = (a.algorithms ?? []).map((s) => {
        const m = resolveAlgorithm(s);
        return { id: m.algorithm?.id ?? s };
      });
      if (!result && !algorithms.length) {
        if (fsOk) result = await scan({ root: resolveRoot(cwd, "."), ...o });
        else return fail("Pass `files` (code to scan) or `algorithms` (names of algorithms in use).");
      }
      return text(buildReadinessPlan({ result, algorithms, dataLifetimeYears: a.dataLifetimeYears }));
    }),
  );

  // ---------------------------------------------------------------- resources
  const articles = () => loadLearnArticles(opts.learnDir);
  server.registerResource(
    "learn",
    new ResourceTemplate("pqe://learn/{slug}", {
      list: async () => ({
        resources: articles().map((a) => ({
          uri: `pqe://learn/${a.slug}`,
          name: a.slug,
          title: a.title,
          description: `${a.description} (${a.level})`,
          mimeType: "text/markdown",
        })),
      }),
      complete: { slug: (v) => articles().map((a) => a.slug).filter((s) => s.startsWith(v)) },
    }),
    {
      title: "pqe Learn articles",
      description: "Plain-English articles on post-quantum cryptography: why it matters, harvest-now-decrypt-later, ML-KEM, ML-DSA, migration.",
      mimeType: "text/markdown",
    },
    async (uri, vars) => {
      const slug = String(Array.isArray(vars.slug) ? vars.slug[0] : vars.slug);
      const a = getLearnArticle(slug, opts.learnDir);
      if (!a) throw new Error(`No Learn article "${slug}". Available: ${articles().map((x) => x.slug).join(", ") || "(none found)"}`);
      return {
        contents: [
          { uri: uri.href, mimeType: "text/markdown", text: `# ${a.title}\n\n${a.body}\n\n---\nOnline: ${learnUrl(a.slug)}\n` },
        ],
      };
    },
  );

  server.registerResource(
    "algorithms",
    "pqe://algorithms",
    {
      title: "pqe algorithm knowledge base",
      description: "Every algorithm pqe knows: quantum risk, primitive, replacements, standards (JSON).",
      mimeType: "application/json",
    },
    async (uri) => ({
      contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(ALGORITHMS, null, 2) }],
    }),
  );

  // ---------------------------------------------------------------- prompt
  server.registerPrompt(
    "pq-audit",
    {
      title: "Post-quantum readiness audit",
      description: "Walk through a full post-quantum audit: scan, triage, explain, propose concrete code changes, and produce a CBOM.",
      argsSchema: {
        path: z.string().optional().describe("Folder to audit (default: the project root)."),
        focus: z.string().optional().describe("Optional focus, e.g. 'TLS only', 'the auth service', 'signatures'."),
      },
    },
    (a) => ({
      messages: [
        {
          role: "user",
          content: { type: "text", text: auditPrompt({ path: a.path, focus: a.focus, fsOk }) },
        },
      ],
    }),
  );
}

export function auditPrompt(a: { path?: string; focus?: string; fsOk: boolean }): string {
  const target = a.path ? `\`${a.path}\`` : "this project";
  const scanStep = a.fsOk
    ? `1. **Scan.** Call \`scan_path\` on ${target} (default summary format). If there are many findings, page with \`offset\` or use \`minSeverity: "high"\` first.`
    : `1. **Scan.** Ask me for the relevant files (or use the ones in context) and call \`scan_code\` with real file names.`;
  return [
    `Run a post-quantum cryptography readiness audit of ${target} using the pqe tools.${a.focus ? ` Focus: ${a.focus}.` : ""}`,
    "",
    scanStep,
    "2. **Triage.** Separate production code from tests/fixtures/vendored code (marked [test]). Group by what the crypto does: " +
      "key exchange / encryption first (harvest-now-decrypt-later), then already-broken classical crypto (MD5, SHA-1, DES, RC4), " +
      "then signatures, then symmetric/hash. Read the surrounding code for the top findings to confirm they are real uses, not comments or dead code.",
    "3. **Explain.** For each distinct algorithm that matters, call `explain_algorithm` and tell me in 1-2 sentences why it is at risk *here* " +
      "(what data it protects, how long that data must stay secret).",
    "4. **Propose fixes.** For the most important findings call `get_migration_guide` (algorithmId + language) and propose concrete diffs. " +
      "Prefer hybrid ML-KEM (X25519MLKEM768) for key exchange and ML-DSA for signatures; say when the stack's PQ support is experimental. " +
      "Never 'fix' quantum risk by increasing RSA/ECC key sizes, and don't change wire formats or stored data without flagging compatibility and rollout.",
    "5. **Plan.** Call `pq_readiness_plan` and summarise the order of work with the reasoning.",
    a.fsOk
      ? "6. **Inventory.** Call `generate_cbom` (optionally with `outPath: \"cbom.json\"`) so the crypto inventory can be tracked."
      : "6. **Inventory.** Offer a CBOM via `scan_code` with `format: \"cbom\"`.",
    "7. If the project has public endpoints, offer to run `check_domain` on them.",
    "",
    "Rules: never claim something is quantum-safe without evidence from the tools or the code; say what pqe cannot see " +
      "(dependencies' internals, infrastructure, KMS/HSM, TLS terminators). Keep the final report short: grade, top risks, the plan, and the diffs.",
    `Background reading: ${SITE_URL}/learn`,
  ].join("\n");
}
