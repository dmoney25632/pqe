import { GITHUB_URL, REMOTE_MCP_URL, SITE_URL } from "./site";

/** How every client runs the local server. One place, so instructions can't drift apart. */
export const LOCAL_SERVER = { command: "npx", args: ["-y", "pqe-cli", "mcp"] } as const;

const json = (v: unknown) => JSON.stringify(v, null, 2);

/**
 * If `pqe-cli` isn't on npm (checked hourly), `npx -y pqe-cli` won't resolve: run it from a clone instead. Build the CLI once
 * and point the MCP config at the built file.
 */
export const FROM_SOURCE = {
  build: `git clone ${GITHUB_URL} && cd pqe && npm install && npm run build -w pqe-cli`,
  path: "/absolute/path/to/pqe/packages/cli/dist/index.js",
  get server() {
    return { command: "node", args: [this.path, "mcp"] };
  },
  get claudeCode() {
    return `claude mcp add pqe -- node ${this.path} mcp`;
  },
  get config() {
    return json({ mcpServers: { pqe: this.server } });
  },
};

function base64(s: string): string {
  // Works on server and client, ASCII-only input.
  return typeof btoa === "function" ? btoa(s) : Buffer.from(s, "utf8").toString("base64");
}

/** cursor://anysphere.cursor-deeplink/mcp/install?name=…&config=<base64 of the server config> */
export const CURSOR_DEEPLINK = `cursor://anysphere.cursor-deeplink/mcp/install?name=pqe&config=${encodeURIComponent(
  base64(JSON.stringify(LOCAL_SERVER)),
)}`;

/** Hosted server: works today in every client that speaks streamable HTTP, nothing to install. */
export const CURSOR_REMOTE_DEEPLINK = `cursor://anysphere.cursor-deeplink/mcp/install?name=pqe&config=${encodeURIComponent(
  base64(JSON.stringify({ url: REMOTE_MCP_URL })),
)}`;
const VSCODE_REMOTE = { name: "pqe", type: "http", url: REMOTE_MCP_URL } as const;
export const VSCODE_REMOTE_DEEPLINK = `vscode:mcp/install?${encodeURIComponent(JSON.stringify(VSCODE_REMOTE))}`;

/** What `pqe scan` prints, shown on the Install page: an example based on a real run on a deliberately vulnerable app (counts real, paths illustrative). */
export const SAMPLE_OUTPUT = `╭─────────────────────────────────╮
│ pqe post-quantum readiness      │
│                                 │
│  Grade F   Not ready yet  8/100 │
│                                 │
│ 39 files checked in 30 ms       │
╰─────────────────────────────────╯

  What pqe found
  ✗  32  Fix first    quantum-breakable key exchange or encryption
  !  47  Fix now      broken today (MD5, SHA-1, DES, TLS 1.0, small RSA keys)
  ~  27  Plan to fix  signatures, certificates and keys
  ✓   6  Good         already post-quantum or quantum-safe

  Top issues
  1. RSA public-key encryption  · 17 places · fix first
     src/crypto/keys.ts:12 +16 more
     → Replace RSA with ML-KEM-768 (encryption) and ML-DSA-65 (signatures).
  2. ECDH / ECDHE key exchange  · 8 places · fix first
     config/nginx/nginx.conf:9 +7 more
     → Move key exchange to hybrid X25519MLKEM768.
  3. MD5 hash  · 10 places · fix now
     src/legacy/checksum.py:4 +9 more
     → Use SHA-256 or stronger.

  Next
    pqe scan --details  every finding, with file, line, why and how to fix
    pqe explain rsa     what RSA is and what replaces it`;

/** One-click download of the Agent Skill, built from skills/ at build time. */
export const SKILL_ZIP_PATH = "/downloads/post-quantum-readiness.zip";

/** vscode:mcp/install?<url-encoded JSON that includes the name> */
/** VS Code requires "type" for stdio servers. */
const VSCODE_SERVER = { name: "pqe", type: "stdio", ...LOCAL_SERVER } as const;
export const VSCODE_DEEPLINK = `vscode:mcp/install?${encodeURIComponent(JSON.stringify(VSCODE_SERVER))}`;
export const VSCODE_INSIDERS_DEEPLINK = VSCODE_DEEPLINK.replace(/^vscode:/, "vscode-insiders:");

export type Block =
  | { kind: "heading"; text: string; tone?: "hosted" | "local" }
  | { kind: "text"; text: string }
  | { kind: "command"; command: string; label?: string }
  | { kind: "file"; path: string; lang: "json" | "toml" | "yaml" | "bash" | "ts" | "text"; code: string; note?: string }
  | { kind: "button"; href: string; label: string; external?: boolean; download?: boolean; secondary?: { href: string; label: string } };

export type Client = {
  id: string;
  name: string;
  group: "Coding assistants" | "Chat apps" | "Other ways";
  tagline: string;
  blocks: Block[];
  /** Has a hosted, nothing-to-install option. */
  remote?: boolean;
};

const mcpServersJson = json({ mcpServers: { pqe: LOCAL_SERVER } });

const HOSTED = (what = "Works right now, nothing to install."): Block => ({ kind: "heading", tone: "hosted", text: `Hosted · ${what}` });
const LOCAL: Block = { kind: "heading", tone: "local", text: "Local · scans your whole repository" };
const LOCAL_PENDING: Block = {
  kind: "text",
  text: "The local server reads folders on your machine, so your AI can scan a whole repository. It installs with `npx` once the `pqe-cli` package is on npm; until then, run it from source (below on this page). The hosted server above already checks sites, scans code you paste and explains every algorithm.",
};
const HOSTED_LIMITS: Block = {
  kind: "text",
  text: "The hosted server checks websites, scans code you paste or your AI reads, explains algorithms and gives migration guides. It never sees your files unless your AI sends them.",
};

/**
 * Install instructions for every client. `npmLive` is whether `pqe-cli` is on npm: until it is, the
 * `npx -y pqe-cli` commands can't work, so the hosted server leads and local setup points at the source build.
 */
export function buildClients(npmLive: boolean): Client[] {
  const local = (...blocks: Block[]): Block[] => [LOCAL, ...(npmLive ? blocks : [LOCAL_PENDING])];
  const npxNote = npmLive ? [] : [{ kind: "text", text: "Available once the `pqe-cli` package is published to npm. Until then, see Run it from source below." } as Block];

  return [
    {
      id: "claude-code",
      name: "Claude Code",
      group: "Coding assistants",
      tagline: "One command in your terminal.",
      remote: true,
      blocks: [
        ...(npmLive ? [LOCAL, { kind: "command", command: "claude mcp add pqe -- npx -y pqe-cli mcp" } as Block,
          { kind: "text", text: "Add `--scope project` to share it with your team through a checked-in `.mcp.json`. Run `/mcp` in Claude Code to confirm pqe is connected." } as Block] : []),
        HOSTED(npmLive ? "no Node.js needed." : undefined),
        { kind: "command", command: `claude mcp add --transport http pqe ${REMOTE_MCP_URL}` },
        ...(npmLive ? [] : [{ kind: "text", text: "Run `/mcp` in Claude Code to confirm pqe is connected, then ask it to check your code." } as Block, ...local()]),
        { kind: "text", text: "Pair it with the Agent Skill (Other ways → Agent Skill) for a step-by-step migration playbook." },
      ],
    },
    {
      id: "cursor",
      name: "Cursor",
      group: "Coding assistants",
      tagline: "One click.",
      remote: true,
      blocks: [
        HOSTED(),
        { kind: "button", href: CURSOR_REMOTE_DEEPLINK, label: "Add to Cursor" },
        { kind: "file", path: "~/.cursor/mcp.json (or .cursor/mcp.json for one project)", lang: "json", code: json({ mcpServers: { pqe: { url: REMOTE_MCP_URL } } }) },
        ...local(
          { kind: "button", href: CURSOR_DEEPLINK, label: "Add local server to Cursor" },
          { kind: "file", path: ".cursor/mcp.json", lang: "json", code: mcpServersJson },
        ),
      ],
    },
    {
      id: "vscode",
      name: "VS Code",
      group: "Coding assistants",
      tagline: "GitHub Copilot agent mode.",
      remote: true,
      blocks: [
        HOSTED(),
        { kind: "button", href: VSCODE_REMOTE_DEEPLINK, label: "Install in VS Code", secondary: { href: VSCODE_REMOTE_DEEPLINK.replace(/^vscode:/, "vscode-insiders:"), label: "Insiders" } },
        { kind: "command", label: "Or from a terminal", command: `code --add-mcp '${JSON.stringify(VSCODE_REMOTE)}'` },
        ...local(
          { kind: "button", href: VSCODE_DEEPLINK, label: "Install local server", secondary: { href: VSCODE_INSIDERS_DEEPLINK, label: "Insiders" } },
          {
            kind: "file",
            path: ".vscode/mcp.json",
            lang: "json",
            code: json({ servers: { pqe: { type: "stdio", ...LOCAL_SERVER } } }),
            note: "Note the top-level key is \"servers\" here, not \"mcpServers\".",
          },
        ),
      ],
    },
    {
      id: "codex",
      name: "Codex CLI",
      group: "Coding assistants",
      tagline: "OpenAI's coding agent.",
      remote: true,
      blocks: [
        HOSTED(),
        { kind: "command", command: `codex mcp add pqe --url ${REMOTE_MCP_URL}` },
        { kind: "file", path: "~/.codex/config.toml", lang: "toml", code: `[mcp_servers.pqe]\nurl = "${REMOTE_MCP_URL}"\n` },
        ...local(
          { kind: "command", command: "codex mcp add pqe -- npx -y pqe-cli mcp" },
          { kind: "file", path: "~/.codex/config.toml", lang: "toml", code: `[mcp_servers.pqe]\ncommand = "npx"\nargs = ["-y", "pqe-cli", "mcp"]\n` },
        ),
      ],
    },
    {
      id: "gemini",
      name: "Gemini CLI",
      group: "Coding assistants",
      tagline: "Google's terminal agent.",
      remote: true,
      blocks: [
        HOSTED(),
        { kind: "command", command: `gemini mcp add --scope user --transport http pqe ${REMOTE_MCP_URL}` },
        { kind: "file", path: "~/.gemini/settings.json", lang: "json", code: json({ mcpServers: { pqe: { httpUrl: REMOTE_MCP_URL } } }) },
        ...local(
          { kind: "command", command: "gemini mcp add --scope user pqe npx -- -y pqe mcp" },
          { kind: "text", text: "Drop `--scope user` to add it only to the current project (`.gemini/settings.json`)." },
        ),
      ],
    },
    {
      id: "windsurf",
      name: "Devin Desktop (Windsurf)",
      group: "Coding assistants",
      tagline: "Formerly Windsurf.",
      remote: true,
      blocks: [
        HOSTED(),
        { kind: "text", text: "Open Customize → MCPs → open the config file (for one project use `.devin/mcp_config.json`), add pqe, then reload the MCP list:" },
        {
          kind: "file",
          path: "~/.config/devin/mcp_config.json",
          lang: "json",
          code: json({ mcpServers: { pqe: { serverUrl: REMOTE_MCP_URL } } }),
          note: "Windows: %APPDATA%\\devin\\mcp_config.json. Older Windsurf releases use ~/.codeium/windsurf/mcp_config.json with the same format.",
        },
        ...local({ kind: "file", path: "~/.config/devin/mcp_config.json", lang: "json", code: mcpServersJson }),
      ],
    },
    {
      id: "claude",
      name: "Claude (web & desktop)",
      group: "Chat apps",
      tagline: "Add a custom connector. No install.",
      remote: true,
      blocks: [
        HOSTED(),
        { kind: "command", label: "Connector URL", command: REMOTE_MCP_URL },
        { kind: "text", text: "On claude.ai or in Claude Desktop: Customize → Connectors → + → Add custom connector. Name it `pqe`, paste the URL and click Add. Then turn pqe on from the tools menu in a chat. On Team and Enterprise plans an owner adds it once for everyone in Organization settings → Connectors." },
        HOSTED_LIMITS,
        ...local(
          { kind: "text", text: "Claude Desktop can also run pqe locally so it can read folders: Settings → Developer → Edit Config, add pqe to `mcpServers`, then quit and reopen Claude. Requires Node.js 20+." },
          { kind: "file", path: "claude_desktop_config.json", lang: "json", code: mcpServersJson, note: "macOS: ~/Library/Application Support/Claude/claude_desktop_config.json · Windows: %APPDATA%\\Claude\\claude_desktop_config.json" },
        ),
      ],
    },
    {
      id: "chatgpt",
      name: "ChatGPT",
      group: "Chat apps",
      tagline: "Add pqe as an app. No install.",
      remote: true,
      blocks: [
        HOSTED(),
        { kind: "command", label: "Server URL", command: REMOTE_MCP_URL },
        { kind: "text", text: "Settings → Apps → Advanced settings → turn on Developer mode. Then Create app: name it `pqe`, paste the URL, choose No authentication and save. In a chat, pick pqe from the + menu. Developer mode is a beta; on Business and Enterprise plans an admin may need to enable it." },
        HOSTED_LIMITS,
      ],
    },
    {
      id: "skill",
      name: "Agent Skill",
      group: "Other ways",
      tagline: "Teach your agent the migration playbook.",
      blocks: [
        {
          kind: "text",
          text: "The `post-quantum-readiness` skill gives Claude (and other agents that support Agent Skills) a step-by-step playbook: inventory, prioritise by harvest-now risk, migrate, verify. It works best alongside the MCP server.",
        },
        { kind: "button", href: SKILL_ZIP_PATH, label: "Download the skill (.zip)", download: true, secondary: { href: `${GITHUB_URL}/tree/main/skills/post-quantum-readiness`, label: "View source" } },
        { kind: "text", text: "Claude.ai and Claude Desktop: Customize → Skills → + → Upload a skill, and choose the zip. Code execution must be on." },
        {
          kind: "command",
          label: "Claude Code (all projects)",
          command: `curl -fsSL ${SITE_URL}${SKILL_ZIP_PATH} -o /tmp/pqe-skill.zip && mkdir -p ~/.claude/skills && unzip -oq /tmp/pqe-skill.zip -d ~/.claude/skills`,
        },
        { kind: "text", text: "Use `.claude/skills` instead of `~/.claude/skills` to commit it to one project for your whole team." },
        {
          kind: "command",
          label: "Any agent with the skills CLI (Claude Code, Cursor, Codex, Gemini CLI and more)",
          command: "npx skills add dmoney25632/pqe",
        },
      ],
    },
    {
      id: "cli",
      name: "CLI",
      group: "Other ways",
      tagline: "Scan your code. No AI needed.",
      blocks: [
        ...npxNote,
        { kind: "text", text: "You need Node.js 20 or newer (from nodejs.org). Open a terminal in your project's folder and run:" },
        { kind: "command", label: "1. Scan your project", command: "npx -y pqe-cli scan ." },
        { kind: "text", text: "It checks every file in the folder and gives you a grade with the top issues to fix. Your code never leaves your machine." },
        { kind: "file", path: "What you'll see", lang: "text", code: SAMPLE_OUTPUT },
        { kind: "command", label: "2. See every finding, with file, line, why and how to fix", command: "npx -y pqe-cli scan . --details" },
        { kind: "command", label: "3. Learn what an algorithm is and what replaces it", command: "npx -y pqe-cli explain rsa" },
        { kind: "command", label: "Check websites and SSH servers", command: "npx -y pqe-cli check example.com && npx -y pqe-cli ssh git.example.com" },
        { kind: "command", label: "Install it, then just type pqe", command: "npm install -g pqe-cli && pqe scan ." },
        { kind: "command", label: "In CI: accept today's findings, then fail only on new ones (commit .pqe-baseline.json)", command: "npx -y pqe-cli scan --write-baseline && npx -y pqe-cli scan --fail-on high" },
        { kind: "command", label: "Reports for tools: JSON, SARIF (GitHub code scanning), CycloneDX CBOM, Markdown", command: "npx -y pqe-cli scan --sarif -o pqe.sarif" },
        {
          kind: "file",
          path: "As a library: npm install pqe-cli",
          lang: "ts",
          code: `import { scan, checkDomain } from "pqe-cli";

const result = await scan(".");
console.log(result.summary.grade, result.summary.headline);

const site = await checkDomain("example.com");
console.log(site.pq.x25519mlkem768 ? "post-quantum TLS" : "classical only");`,
        },
      ],
    },
    {
      id: "github-action",
      name: "GitHub Action",
      group: "Other ways",
      tagline: "Catch new vulnerable crypto in every PR.",
      blocks: [
        ...npxNote,
        { kind: "text", text: "Run pqe on every push and pull request. Findings show up inline in GitHub code scanning (SARIF upload is on by default)." },
        {
          kind: "file",
          path: ".github/workflows/pqe.yml",
          lang: "yaml",
          code: `name: Post-quantum readiness
on: [push, pull_request]

permissions:
  contents: read
  security-events: write

jobs:
  pqe:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: dmoney25632/pqe@v0
        with:
          fail-on: high
`,
        },
        { kind: "text", text: "Legacy crypto you can't change yet? Run this once and commit the file: the job then fails only on new findings, and accepted ones show as suppressed in code scanning. The action uses `.pqe-baseline.json` automatically when it exists." },
        { kind: "command", label: "Create the baseline", command: "npx -y pqe-cli scan --write-baseline" },
      ],
    },
  ];
}

/** Whether `pqe-cli` is published on npm, checked at most once an hour. Never throws. */
export async function isOnNpm(): Promise<boolean> {
  try {
    const res = await fetch("https://registry.npmjs.org/pqe-cli", {
      headers: { accept: "application/vnd.npm.install-v1+json" },
      signal: AbortSignal.timeout(3000),
      next: { revalidate: 3600 },
    });
    return res.ok;
  } catch {
    return false;
  }
}

export const EXAMPLE_PROMPTS = [
  "Scan this repo for quantum-vulnerable crypto and propose fixes.",
  "Is cloudflare.com using post-quantum key exchange? What about our API domain?",
  "Explain why RSA-2048 is at risk and what we should replace it with.",
  "Make a migration plan for our Go services, most urgent first.",
  "Generate a crypto bill of materials (CBOM) for this project.",
];
