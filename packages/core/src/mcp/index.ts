// OWNER: interfaces agent.
/**
 * The pqe MCP tools, resources and prompts. One definition, used by:
 *  - the local stdio server (`npx -y pqe-cli mcp`, allowFilesystem: true)
 *  - the remote HTTP server on the website (allowFilesystem: false: only tools that take content/hosts)
 */
import { closeSync, constants as fsConstants, lstatSync, mkdirSync, openSync, realpathSync, statSync, writeSync } from "node:fs";
import { isIP } from "node:net";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { ResourceTemplate, type McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { ALGORITHMS, findMigrationGuides, getAlgorithm, getMigrationGuide, MIGRATION_GUIDES } from "../knowledge";
import { toCBOM, toSARIF } from "../report";
import { scan, scanFiles } from "../scanner";
import { checkDomain } from "../tls";
import { checkSsh, parseSshTarget } from "../ssh";
import { formatSsh, sshNextSteps } from "./ssh";
import { blockedReason, HostInputError, isPublicTlsPort, normalizeHost, PUBLIC_TLS_PORTS } from "../tls/validate";
import type { Algorithm, DomainCheckResult, Language, MigrationGuide, ScanOptions, ScanResult, Severity } from "../types";
import { codeSpan, formatAlgorithm, formatDomain, formatGuide, formatScanSummary, nextSteps, oneLineUntrusted, toolCall } from "./format";
import { getLearnArticle, loadLearnArticles } from "./learn";
import { resolveAlgorithm, resolveLanguage } from "./lookup";
import { buildReadinessPlan } from "./plan";
import { learnUrl, SITE_URL } from "./site";

export * from "./site";
export * from "./format";
export { formatSsh, sshNextSteps } from "./ssh";
export { PUBLIC_TLS_PORTS, isPublicTlsPort } from "../tls/validate";
export { buildReadinessPlan, type PlanInput } from "./plan";
export { resolveAlgorithm, resolveLanguage, norm, type AlgorithmMatch } from "./lookup";
export { guideFor, guideIdFor, useOf, sectionOf, recommendation, effectiveLanguage, USE_LABEL, type Use, type Section } from "./triage";
export { loadLearnArticles, getLearnArticle, findLearnDir, learnDirCandidates, parseFrontMatter } from "./learn";

export interface PqeToolOptions {
  /**
   * true for the local stdio server (`npx pqe-cli mcp`): enables scan_path, which reads the user's disk.
   * false for the remote HTTP server on the website: only tools that take content/hosts as input.
   */
  allowFilesystem: boolean;
  /** Where the Learn Markdown lives, if not in one of the default places (see ./learn.ts). */
  learnDir?: string;
  /** Working directory that relative scan paths resolve against. Default process.cwd(). */
  cwd?: string;
  /**
   * Replaces the live TLS check (e.g. the website passes a cached, rate-limited one). It must keep
   * the SSRF protection of @pqe/core's checkDomain (never connect to non-public addresses).
   */
  checkDomain?: (host: string, port: number) => Promise<DomainCheckResult>;
  /**
   * Register check_ssh, which opens raw TCP connections to any port. Defaults to allowFilesystem
   * (local stdio server only). The hosted server must never enable it: unlike check_domain it has
   * no port allowlist, so it would be a port scanner.
   */
  allowNetworkProbe?: boolean;
}

const SEVERITY = z.enum(["critical", "high", "medium", "low", "info"]);
/** Upper bounds for pasted code: generous locally, tighter on the shared remote server. */
const LIMITS = {
  local: { files: 2000, bytes: 20_000_000 },
  remote: { files: 200, bytes: 2_000_000 },
};
/**
 * Largest tool result we return as one text block. Bigger JSON (format full/cbom/sarif on a large
 * repo) floods the agent's context; it should page the summary or write the report to a file instead.
 */
const MAX_OUTPUT_CHARS = { local: 1_000_000, remote: 500_000 };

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

const INTERNAL_HOST_MSG = "The hosted pqe server only checks public hosts. Run `npx -y pqe-cli check` locally for internal ones.";

/**
 * On the remote server, refuse unusual ports and obviously internal names/IPs up front. The
 * authoritative SSRF check (resolve once, refuse if any address is non-public, connect to the
 * checked IP) is in @pqe/core's checkDomain, which every path still goes through.
 */
function guardRemoteHost(host: string, port: number): string {
  if (!isPublicTlsPort(port)) {
    throw new Error(`The hosted pqe server only checks standard TLS ports (${PUBLIC_TLS_PORTS.join(", ")}). Run pqe locally (npx -y pqe-cli check <host> --port ${port}) for others.`);
  }
  let normalized: string;
  try {
    normalized = normalizeHost(host);
  } catch (e) {
    if (e instanceof HostInputError) throw new Error(/private|reserved/.test(e.message) ? INTERNAL_HOST_MSG : e.message);
    throw e;
  }
  if (isIP(normalized) && blockedReason(normalized)) throw new Error(INTERNAL_HOST_MSG);
  return normalized;
}

function scanOpts(a: { exclude?: string[]; minSeverity?: Severity; includeTests?: boolean }): Omit<ScanOptions, "root"> {
  const o: Omit<ScanOptions, "root"> = {};
  if (a.exclude?.length) o.exclude = a.exclude;
  if (a.minSeverity) o.minSeverity = a.minSeverity;
  if (a.includeTests !== undefined) o.includeTests = a.includeTests;
  return o;
}

type Format = "summary" | "full" | "cbom" | "sarif";

/** A JSON report as text, unless it is too big to hand to an agent in one piece. */
function bigText(t: string, max: number, what: string): CallToolResult {
  if (t.length <= max) return text(t);
  return fail(
    `The ${what} is ${t.length} characters, over this server's ${max}-character limit for one tool result. ` +
      `Use the default summary format (it is bounded; list every finding with offset/limit, or narrow with minSeverity/exclude), ` +
      `generate_cbom with outPath, or the CLI with -o to write the report to a file.`,
  );
}

function render(
  result: ScanResult,
  format: Format,
  page: { limit?: number; offset?: number },
  toolName: string,
  maxChars: number,
  baseArgs: Record<string, unknown>,
): CallToolResult {
  switch (format) {
    case "full":
      return bigText(JSON.stringify(result, null, 2), maxChars, "full JSON result");
    case "cbom":
      return bigText(JSON.stringify(toCBOM(result), null, 2), maxChars, "CBOM");
    case "sarif":
      return bigText(JSON.stringify(toSARIF(result), null, 2), maxChars, "SARIF report");
    default:
      return text(formatScanSummary(result, { limit: page.limit, offset: page.offset, toolName, baseArgs }));
  }
}

/** Is `child` (an absolute, real path) the same as or inside `parent`? */
function isInside(parent: string, child: string): boolean {
  const rel = relative(parent, child);
  return rel === "" || (!rel.startsWith(".." + sep) && rel !== ".." && !isAbsolute(rel));
}

/**
 * Write `data` to `outPath` (relative to `base`) without escaping `base`: the path must stay inside
 * it lexically and after resolving symlinks, the file must be .json, a symlink is never written
 * through, and an existing file is only replaced when `overwrite` is true.
 */
export function writeInside(base: string, outPath: string, data: string, overwrite: boolean): string {
  if (!outPath.trim() || outPath.includes("\0")) throw new Error("outPath is empty or invalid.");
  const realBase = realpathSync(base);
  const target = resolve(realBase, outPath);
  if (!isInside(realBase, target) || target === realBase) throw new Error(`outPath must be a file inside the scanned folder (${realBase}). Got ${target}.`);
  if (!/\.json$/i.test(target)) throw new Error("outPath must end in .json (e.g. cbom.json or cbom.cdx.json).");
  const dir = dirname(target);
  // Refuse to create directories through a symlink that leads outside the folder.
  let existing = dir;
  while (true) {
    try {
      lstatSync(existing);
      break;
    } catch {
      existing = dirname(existing);
    }
  }
  if (!isInside(realBase, realpathSync(existing))) throw new Error(`outPath must stay inside the scanned folder (${realBase}); a symlink leads elsewhere.`);
  mkdirSync(dir, { recursive: true });
  const realDir = realpathSync(dir);
  if (!isInside(realBase, realDir)) throw new Error(`outPath must stay inside the scanned folder (${realBase}); a symlink leads elsewhere.`);
  const finalPath = join(realDir, basename(target));
  let exists = false;
  try {
    const st = lstatSync(finalPath);
    exists = true;
    if (st.isSymbolicLink()) throw new Error(`Refusing to write through the symlink ${finalPath}.`);
    if (!st.isFile()) throw new Error(`${finalPath} exists and is not a regular file.`);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  if (exists && !overwrite) {
    throw new Error(`${finalPath} already exists. Pass overwrite: true to replace it (only if the user asked to), or choose another outPath.`);
  }
  // O_NOFOLLOW: never follow a symlink swapped in after the checks above. O_EXCL when not overwriting.
  const flags =
    fsConstants.O_WRONLY | fsConstants.O_CREAT | (fsConstants.O_NOFOLLOW ?? 0) | (overwrite ? fsConstants.O_TRUNC : fsConstants.O_EXCL);
  const fd = openSync(finalPath, flags, 0o644);
  try {
    writeSync(fd, data);
  } finally {
    closeSync(fd);
  }
  return finalPath;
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
    statSync(/*turbopackIgnore: true*/ root); // local paths only; never traced into the website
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
  if (q.language === "typescript" || q.language === "javascript") {
    const seen = new Set(guides.map((g) => g.id));
    const other = findMigrationGuides({ algorithmId: q.algorithmId, language: q.language === "typescript" ? "javascript" : "typescript" });
    guides = [...guides, ...other.filter((g) => !seen.has(g.id))];
  }
  if (!guides.length && q.language === "kotlin") guides = findMigrationGuides({ algorithmId: q.algorithmId, language: "java" });
  // Fall back to the algorithm's family (e.g. "rsa-2048" -> guides for "rsa").
  if (!guides.length && q.algorithmId) {
    const base = q.algorithmId.replace(/-[0-9]+.*$/, "");
    if (base !== q.algorithmId) guides = findMigrationGuides({ algorithmId: base, language: q.language });
  }
  const rank = { ready: 0, "available-experimental": 1, "not-yet": 2 } as const;
  const generic = (g: MigrationGuide) => (g.id === "crypto-agility-pattern" ? 1 : 0);
  return guides.slice().sort((a, b) => generic(a) - generic(b) || rank[a.maturity] - rank[b.maturity]);
}

const TLS_GUIDE = /tls|nginx|caddy|cloudflare|elb/;

function domainNextSteps(r: DomainCheckResult, fsOk: boolean): string {
  const host = r.port === 443 ? r.host : `${r.host}:${r.port}`;
  if (!r.reachable) return nextSteps([`${toolCall("check_domain", { host: r.host, port: r.port === 443 ? 8443 : 443 })} if the service listens on another port.`]);
  const steps: string[] = [];
  if (!r.pq.x25519mlkem768) {
    steps.push(`${toolCall("get_migration_guide", { algorithmId: "x25519", language: "config" })} for nginx/Caddy/Cloudflare/AWS settings that enable X25519MLKEM768 (or language: "go"/"java"/"javascript"/"python" if the app terminates TLS).`);
  }
  if (fsOk) steps.push(`${toolCall("scan_path", { path: "." })} to find TLS settings and crypto in the code behind ${oneLineUntrusted(host, 200)}.`);
  else steps.push(`${toolCall("scan_code", { files: "[{path, content}] of your TLS config or server code" })} to find what pins classical key exchange.`);
  steps.push(`Re-run ${toolCall("check_domain", { host })} after changing the config to confirm.`);
  return nextSteps(steps);
}

function algorithmNextSteps(a: Algorithm, fsOk: boolean): string {
  const steps: string[] = [];
  if (a.quantumRisk === "safe" || a.quantumRisk === "pq-safe") {
    steps.push(`${toolCall(fsOk ? "scan_path" : "scan_code", fsOk ? { path: "." } : { files: "[{path, content}]" })} to find the classical crypto that should move to it.`);
  } else {
    const guides = pickGuides({ algorithmId: a.id });
    const langs = [...new Set(guides.map((g) => g.language))];
    if (guides.length) {
      steps.push(
        `${toolCall("get_migration_guide", { algorithmId: a.id, language: langs.length === 1 ? langs[0] : "<your language>" })} for before/after code` +
          (langs.length > 1 ? ` (guides exist for: ${langs.join(", ")}).` : "."),
      );
    } else if (a.replacements[0]) {
      steps.push(`${toolCall("explain_algorithm", { algorithm: a.replacements[0] })} to learn about the replacement.`);
    }
    steps.push(`${toolCall(fsOk ? "scan_path" : "scan_code", fsOk ? { path: "." } : { files: "[{path, content}]" })} to find where ${a.name} is used.`);
  }
  return nextSteps(steps);
}

function guideNextSteps(g: MigrationGuide, alt: MigrationGuide | undefined, fsOk: boolean): string {
  const steps: string[] = [];
  steps.push(
    fsOk
      ? `Apply the change, then ${toolCall("scan_path", { path: "<changed file or folder>" })} to confirm the finding is gone.`
      : `Apply the change, then ${toolCall("scan_code", { files: "[{path, content}] of the changed files" })} to confirm the finding is gone.`,
  );
  if (TLS_GUIDE.test(g.id)) steps.push(`${toolCall("check_domain", { host: "<your host>" })} after deploying, to confirm X25519MLKEM768 is negotiated.`);
  if (alt) steps.push(`${toolCall("get_migration_guide", { id: alt.id })} for the next-best match (${alt.language}, ${alt.maturity}).`);
  return nextSteps(steps);
}

/** Registers every pqe tool, resource and prompt on a server. Shared by the local and remote MCP servers. */
export function registerPqeTools(server: McpServer, opts: PqeToolOptions): void {
  const fsOk = opts.allowFilesystem;
  const cwd = opts.cwd ?? process.cwd();
  const remote = !fsOk;
  const maxChars = remote ? MAX_OUTPUT_CHARS.remote : MAX_OUTPUT_CHARS.local;
  const runCheck = opts.checkDomain ?? ((host: string, port: number) => checkDomain(host, { port }));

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
          "Runs locally and nothing leaves the machine. Default output is a short prioritised summary (about 8K characters on any repo): " +
          "grade, a 'Fix first' list of the most urgent findings (file:line, replacement, migration guide id), everything else grouped " +
          "one line per algorithm and use, and the next tool calls. Pass offset/limit to page through every finding with why/fix. " +
          "Follow up with get_migration_guide {id} for code changes and pq_readiness_plan for the order of work. " +
          "format='full' gives raw JSON, 'cbom' CycloneDX, 'sarif' for code-scanning tools.",
        inputSchema: {
          path: z.string().optional().describe("Directory or file to scan. Absolute, or relative to the server's working directory. Default: working directory."),
          exclude: z.array(z.string()).optional().describe("Extra gitignore-style patterns to skip, e.g. [\"docs/**\", \"*.min.js\"]. .gitignore is always honoured."),
          minSeverity: SEVERITY.optional().describe("Drop findings below this severity. Default: keep all."),
          includeTests: z.boolean().optional().describe("Include tests, fixtures, examples and vendored code (at lowered severity). Default true."),
          format: z.enum(["summary", "full", "cbom", "sarif"]).optional().describe("summary (default, agent-friendly text) | full (ScanResult JSON) | cbom | sarif"),
          limit: z.number().int().min(1).max(500).optional().describe("Detail view: findings per page, with why/fix, in fix order. Setting limit or offset switches from the short summary to the detail view. Default 20."),
          offset: z.number().int().min(0).optional().describe("Detail view: skip this many findings (paging). Default 0."),
        },
        annotations: { title: "Scan a folder for quantum-vulnerable crypto", readOnlyHint: true, openWorldHint: false },
      },
      safe(async (a) => {
        const root = resolveRoot(cwd, a.path);
        const result = await scan({ root, ...scanOpts(a) });
        return render(result, a.format ?? "summary", a, "scan_path", maxChars, { path: root });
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
        "(e.g. 'src/auth.ts', 'requirements.txt', 'nginx.conf') so the right rules apply. Same output as scan_path: a short prioritised " +
        "summary with migration guide ids by default, every finding with why/fix when you pass offset/limit.",
      inputSchema: {
        files: z
          .array(z.object({ path: z.string().describe("File name/path, with extension."), content: z.string().describe("File contents.") }))
          .optional()
          .describe("Files to scan."),
        code: z.string().optional().describe("A single snippet, as an alternative to `files`."),
        filename: z.string().optional().describe("File name for `code`, e.g. 'main.go'. Needed to pick the language."),
        minSeverity: SEVERITY.optional().describe("Drop findings below this severity. Default: keep all."),
        includeTests: z.boolean().optional().describe("Include tests/fixtures/vendored code (at lowered severity). Default true."),
        format: z.enum(["summary", "full", "cbom", "sarif"]).optional().describe("summary (default) | full (ScanResult JSON) | cbom | sarif"),
        limit: z.number().int().min(1).max(500).optional().describe("Detail view: findings per page with why/fix. Setting limit or offset switches to the detail view. Default 20."),
        offset: z.number().int().min(0).optional().describe("Detail view: skip this many findings (paging). Default 0."),
      },
      annotations: { title: "Scan pasted code for quantum-vulnerable crypto", readOnlyHint: true, openWorldHint: false },
    },
    safe(async (a) => {
      const files = collectFiles(a, remote);
      const result = scanFiles(files, scanOpts(a));
      return render(result, a.format ?? "summary", a, "scan_code", maxChars, { files: "(the same files)" });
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
      const parsed = parseHostInput(a.host, a.port);
      const host = remote ? guardRemoteHost(parsed.host, parsed.port) : parsed.host;
      const r = await runCheck(host, parsed.port);
      return text(formatDomain(r) + "\n" + domainNextSteps(r, fsOk));
    }),
  );

  // ---------------------------------------------------------------- check_ssh (local only)
  if (opts.allowNetworkProbe ?? fsOk) {
    server.registerTool(
      "check_ssh",
      {
        title: "Check an SSH server for post-quantum key exchange",
        description:
          "Connect to an SSH server, read its key exchange offer (no login, no key exchange completed) and report whether it offers " +
          "post-quantum key exchange (mlkem768x25519-sha256, sntrup761x25519-sha512), weak algorithms (SHA-1 DH, ssh-rsa, CBC, MD5), " +
          "Terrapin exposure, a grade, and the sshd_config change plus commands to verify it. Use when the user asks if their SSH, " +
          "git host, bastion or servers are quantum-safe. Public hosts only. Runs from this machine and makes live network connections.",
        inputSchema: {
          host: z.string().describe("Host name, host:port, user@host or ssh:// address, e.g. 'github.com' or 'ssh://git.example.com:2222'."),
          port: z.number().int().min(1).max(65535).optional().describe("SSH port. Default 22, or the port in `host`."),
        },
        annotations: { title: "Check an SSH server for post-quantum key exchange", readOnlyHint: true, openWorldHint: true },
      },
      safe(async (a) => {
        const t = parseSshTarget(a.host);
        const r = await checkSsh(t.host, { port: a.port ?? t.port ?? 22 });
        return text(formatSsh(r) + "\n" + sshNextSteps(r));
      }),
    );
  }

  // ---------------------------------------------------------------- explain_algorithm
  server.registerTool(
    "explain_algorithm",
    {
      title: "Explain a cryptographic algorithm's quantum risk",
      description:
        "Plain-English explanation of an algorithm: what it does, whether quantum computers break it (Shor) or weaken it (Grover), " +
        "what to replace it with, and a link to learn more. Accepts ids or everyday names: 'RSA-2048', 'Kyber', 'ECDSA P-256', 'sha1', " +
        "'X25519MLKEM768', 'Dilithium'. Pass it as `algorithm` (`name` and `id` are accepted too). Use when the user asks " +
        "'is X quantum safe?', 'what is ML-KEM?', or to explain a scan finding.",
      inputSchema: {
        algorithm: z.string().optional().describe("Algorithm id or name, e.g. 'rsa', 'RSA-2048', 'Kyber', 'ECDSA P-256'."),
        name: z.string().optional().describe("Alias for `algorithm`."),
        id: z.string().optional().describe("Alias for `algorithm`."),
      },
      annotations: { title: "Explain a cryptographic algorithm's quantum risk", readOnlyHint: true, openWorldHint: false },
    },
    safe(async (a) => {
      const q = (a.algorithm ?? a.name ?? a.id ?? "").trim();
      if (!q) return fail("Pass `algorithm`, e.g. explain_algorithm {\"algorithm\": \"RSA-2048\"}.");
      const m = resolveAlgorithm(q);
      if (!m.algorithm) {
        const sugg = m.alternatives.length
          ? `Did you mean: ${m.alternatives.map((x) => `${x.name} (${x.id})`).join(", ")}?`
          : `Known ids include: ${ALGORITHMS.slice(0, 30).map((x) => x.id).join(", ")}${ALGORITHMS.length > 30 ? ", ..." : ""}.`;
        return fail([`No algorithm matching ${codeSpan(q, 100)} in pqe's knowledge base.`, ALGORITHMS.length ? sugg : "", `Learn: ${learnUrl()}`].filter(Boolean).join(" "));
      }
      const note = m.how === "fuzzy" ? `(Best match for ${codeSpan(q, 100)}.)\n\n` : "";
      return text(note + formatAlgorithm(m.algorithm, m.alternatives.slice(0, 4), "") + "\n" + algorithmNextSteps(m.algorithm, fsOk));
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
        "Use after a scan when proposing fixes: pass `id` with the guide id a scan finding or plan line cites (fastest), or " +
        "algorithmId + language to search. Call with no arguments to list every guide id.",
      inputSchema: {
        id: z.string().optional().describe("Guide id as cited by scan_path/scan_code/pq_readiness_plan, e.g. 'node-native-ml-kem'."),
        guideId: z.string().optional().describe("Alias for `id`."),
        algorithmId: z.string().optional().describe("Algorithm to migrate away from (id or name, e.g. 'rsa', 'ECDH')."),
        algorithm: z.string().optional().describe("Alias for `algorithmId`."),
        language: z.string().optional().describe("Language/stack, e.g. 'typescript', 'python', 'go', 'java', 'rust', 'csharp', 'config'."),
      },
      annotations: { title: "Get code migration guides to post-quantum crypto", readOnlyHint: true, openWorldHint: false },
    },
    safe(async (a) => {
      const guideId = (a.id ?? a.guideId)?.trim() || undefined;
      const algQuery = (a.algorithmId ?? a.algorithm)?.trim() || undefined;
      if (!algQuery && !a.language && !guideId) {
        const list = MIGRATION_GUIDES.map((g) => `- ${g.id}: ${g.title} [${g.language}, ${g.maturity}]`).join("\n");
        const first = MIGRATION_GUIDES[0]?.id ?? "node-native-ml-kem";
        return text(
          `Available guides (${MIGRATION_GUIDES.length}):\n${list}` +
            "\n" +
            nextSteps([`${toolCall("get_migration_guide", { id: first })} to read one guide (use any id above).`, `${toolCall("get_migration_guide", { algorithmId: "rsa", language: "python" })} to search by algorithm and language.`]),
        );
      }
      if (guideId && !getMigrationGuide(guideId)) {
        const near = MIGRATION_GUIDES.filter((g) => g.id.includes(guideId) || guideId.includes(g.id.split("-")[0]!)).slice(0, 5);
        return fail(
          `No migration guide with id ${codeSpan(guideId, 100)}.` +
            (near.length ? ` Similar: ${near.map((g) => g.id).join(", ")}.` : "") +
            " Call get_migration_guide with no arguments to list every id.",
        );
      }
      const algorithmId = algQuery ? (resolveAlgorithm(algQuery).algorithm?.id ?? algQuery) : undefined;
      const language = resolveLanguage(a.language);
      if (a.language && !language) return fail(`Unknown language "${a.language}". Try: javascript, typescript, python, go, java, kotlin, csharp, rust, c, cpp, php, ruby, swift, config.`);
      const guides = pickGuides({ algorithmId, language, guideId });
      if (!guides.length) {
        const forAlg = algorithmId ? pickGuides({ algorithmId }) : [];
        const alg = algorithmId ? getAlgorithm(algorithmId) : undefined;
        const lines = [`No migration guide for ${[alg?.name ?? algorithmId, language].filter(Boolean).join(" in ")} yet.`];
        if (forAlg.length) lines.push(`Guides for other languages: ${forAlg.map((g) => `${g.id} (${g.language})`).join(", ")}.`);
        if (alg?.replacements.length) lines.push(`General direction: replace ${alg.name} with ${alg.replacements.join(" or ")}. Call explain_algorithm for the reasoning.`);
        lines.push(`More: ${learnUrl()}`);
        const steps: string[] = [];
        if (forAlg[0]) steps.push(`${toolCall("get_migration_guide", { id: forAlg[0].id })} and adapt it (closest guide, ${forAlg[0].language}).`);
        if (algorithmId) steps.push(`${toolCall("explain_algorithm", { algorithm: algorithmId })} for what to replace it with and why.`);
        return text(lines.join("\n") + (steps.length ? "\n" + nextSteps(steps) : ""));
      }
      // One guide in full; the rest by id, so the agent's context isn't flooded.
      const [top, ...others] = guides;
      const more = others.length
        ? `\n\nOther matching guides: ${others.slice(0, 6).map((g) => `${g.id} (${g.language}, ${g.maturity})`).join(", ")}${others.length > 6 ? ", ..." : ""}.`
        : "";
      return text(formatGuide(top!) + more + "\n" + guideNextSteps(top!, others[0], fsOk));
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
          "or an artifact to track migration. Pass outPath to write it to a file (recommended: without it the whole CBOM JSON is " +
          "returned, which is large). outPath must be a .json file inside the scanned folder; an existing " +
            "file is only replaced with overwrite: true, which you should pass only when the user asked to replace it.",
        inputSchema: {
          path: z.string().optional().describe("Directory to scan. Default: working directory."),
          outPath: z.string().optional().describe("Optional .json file to write, e.g. 'cbom.json'. Relative to the scanned folder; must stay inside it."),
          overwrite: z.boolean().optional().describe("Replace outPath if it already exists. Default false. Only set when the user asked to replace the file."),
          exclude: z.array(z.string()).optional(),
          includeTests: z.boolean().optional().describe("Include tests/fixtures/vendored code. Default false for a CBOM."),
        },
        annotations: {
          title: "Generate a CBOM (CycloneDX crypto bill of materials)",
          readOnlyHint: false,
          // With overwrite: true it replaces an existing file.
          destructiveHint: true,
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
          const base = statSync(/*turbopackIgnore: true*/ root).isDirectory() ? root : dirname(root);
          let target: string;
          try {
            target = writeInside(base, a.outPath, json + "\n", a.overwrite === true);
          } catch (e) {
            return fail(errorMessage(e));
          }
          const rel = relative(realpathSync(base), target);
          const comps = Array.isArray((cbom as { components?: unknown[] }).components) ? (cbom as { components: unknown[] }).components.length : undefined;
          return text(
            `Wrote CycloneDX CBOM to ${codeSpan(target, 1000)}${comps !== undefined ? ` (${comps} components)` : ""}.\n` +
              `${result.summary.headline}\n` +
              nextSteps([
                `Add to CI so it stays current: \`npx -y pqe-cli scan --cbom -o ${oneLineUntrusted(rel, 200)} --no-tests\``,
                `${toolCall("pq_readiness_plan", { path: root })} for the order of work.`,
              ]),
          );
        }
        return bigText(json, maxChars, "CBOM");
      }),
    );
  }

  // ---------------------------------------------------------------- pq_readiness_plan
  server.registerTool(
    "pq_readiness_plan",
    {
      title: "Build a prioritised post-quantum migration plan",
      description:
        "Turn scan results into a prioritised migration plan, grouped by how each algorithm is actually used: key exchange and " +
        "encryption first (harvest-now-decrypt-later) -> ML-KEM / hybrid, then already-broken crypto, then signatures -> ML-DSA, " +
        "certificates (track CA support), SSH host/user keys, key material, symmetric/hash upgrades, and CI gates. Each line gives " +
        "one recommended replacement and a migration guide id. Use when the user asks 'where do we start?', 'what's our PQC roadmap?', " +
        "or wants a plan for their team. " +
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
      return text(buildReadinessPlan({ result, algorithms, dataLifetimeYears: a.dataLifetimeYears, toolArgs: args.path !== undefined && fsOk ? { path: result?.root } : undefined, fsOk }));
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
    ? `1. **Scan.** Call \`scan_path\` on ${target} (default summary: a "Fix first" list plus one line per algorithm and use). For every finding with why/fix, page with \`offset\`/\`limit\`, or narrow with \`minSeverity: "high"\`.`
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
    "4. **Propose fixes.** For the most important findings call `get_migration_guide` with the guide `id` the finding cites (or algorithmId + language) and propose concrete diffs. " +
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
