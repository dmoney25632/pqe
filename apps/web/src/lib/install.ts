import { GITHUB_URL, REMOTE_MCP_URL } from "./site";

/** How every client runs the local server. One place, so instructions can't drift apart. */
export const LOCAL_SERVER = { command: "npx", args: ["-y", "pqe", "mcp"] } as const;

const json = (v: unknown) => JSON.stringify(v, null, 2);

/**
 * Until `pqe` is on npm, `npx -y pqe` won't resolve. Run it from a clone instead: build the CLI once
 * and point the MCP config at the built file.
 */
export const FROM_SOURCE = {
  build: `git clone ${GITHUB_URL} && cd pqe && npm install && npm run build -w pqe`,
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

/** vscode:mcp/install?<url-encoded JSON that includes the name> */
/** VS Code requires "type" for stdio servers. */
const VSCODE_SERVER = { name: "pqe", type: "stdio", ...LOCAL_SERVER } as const;
export const VSCODE_DEEPLINK = `vscode:mcp/install?${encodeURIComponent(JSON.stringify(VSCODE_SERVER))}`;
export const VSCODE_INSIDERS_DEEPLINK = VSCODE_DEEPLINK.replace(/^vscode:/, "vscode-insiders:");

export type Block =
  | { kind: "text"; text: string }
  | { kind: "command"; command: string; label?: string }
  | { kind: "file"; path: string; lang: "json" | "toml" | "yaml" | "bash"; code: string; note?: string }
  | { kind: "button"; href: string; label: string; external?: boolean; secondary?: { href: string; label: string } };

export type Client = {
  id: string;
  name: string;
  group: "Coding assistants" | "Chat apps" | "Other ways";
  tagline: string;
  blocks: Block[];
  remote?: boolean;
};

const mcpServersJson = json({ mcpServers: { pqe: LOCAL_SERVER } });

export const CLIENTS: Client[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    group: "Coding assistants",
    tagline: "One command in your terminal.",
    blocks: [
      { kind: "command", command: "claude mcp add pqe -- npx -y pqe mcp" },
      { kind: "text", text: "Add `--scope project` to share it with your team through a checked-in `.mcp.json`. Then run `/mcp` in Claude Code to confirm pqe is connected." },
      { kind: "command", label: "Prefer the hosted server? (no local folder scanning)", command: `claude mcp add --transport http pqe ${REMOTE_MCP_URL}` },
    ],
  },
  {
    id: "claude-desktop",
    name: "Claude Desktop",
    group: "Chat apps",
    tagline: "Edit one config file, then restart.",
    blocks: [
      { kind: "text", text: "In Claude Desktop open Settings → Developer → Edit Config, and add pqe to `mcpServers`:" },
      {
        kind: "file",
        path: "claude_desktop_config.json",
        lang: "json",
        code: mcpServersJson,
        note: "macOS: ~/Library/Application Support/Claude/claude_desktop_config.json · Windows: %APPDATA%\\Claude\\claude_desktop_config.json",
      },
      { kind: "text", text: "Quit and reopen Claude Desktop. pqe's tools then appear in the chat box's tools menu. Requires Node.js 20+." },
    ],
  },
  {
    id: "cursor",
    name: "Cursor",
    group: "Coding assistants",
    tagline: "One click, or a project file.",
    blocks: [
      { kind: "button", href: CURSOR_DEEPLINK, label: "Add to Cursor" },
      { kind: "text", text: "Or add it by hand, for this project (`.cursor/mcp.json`) or for every project (`~/.cursor/mcp.json`):" },
      { kind: "file", path: ".cursor/mcp.json", lang: "json", code: mcpServersJson },
    ],
  },
  {
    id: "vscode",
    name: "VS Code",
    group: "Coding assistants",
    tagline: "GitHub Copilot agent mode.",
    blocks: [
      { kind: "button", href: VSCODE_DEEPLINK, label: "Install in VS Code", secondary: { href: VSCODE_INSIDERS_DEEPLINK, label: "Insiders" } },
      { kind: "command", label: "Or from a terminal", command: `code --add-mcp '${JSON.stringify(VSCODE_SERVER)}'` },
      {
        kind: "file",
        path: ".vscode/mcp.json",
        lang: "json",
        code: json({ servers: { pqe: { type: "stdio", ...LOCAL_SERVER } } }),
        note: "Note the top-level key is \"servers\" here, not \"mcpServers\".",
      },
    ],
  },
  {
    id: "windsurf",
    name: "Devin Desktop (Windsurf)",
    group: "Coding assistants",
    tagline: "Formerly Windsurf. Add it to the MCP config.",
    blocks: [
      { kind: "text", text: "Open Customize → MCPs and open the config file, or edit it directly (for one project use `.devin/mcp_config.json`):" },
      {
        kind: "file",
        path: "~/.config/devin/mcp_config.json",
        lang: "json",
        code: mcpServersJson,
        note: "Windows: %APPDATA%\\devin\\mcp_config.json. Older Windsurf releases use ~/.codeium/windsurf/mcp_config.json with the same format.",
      },
      { kind: "text", text: "Reload the MCP list to load pqe." },
    ],
  },
  {
    id: "codex",
    name: "Codex CLI",
    group: "Coding assistants",
    tagline: "OpenAI's coding agent.",
    blocks: [
      { kind: "command", command: "codex mcp add pqe -- npx -y pqe mcp" },
      { kind: "text", text: "Or add it to your config file by hand:" },
      {
        kind: "file",
        path: "~/.codex/config.toml",
        lang: "toml",
        code: `[mcp_servers.pqe]\ncommand = "npx"\nargs = ["-y", "pqe", "mcp"]\n`,
      },
    ],
  },
  {
    id: "gemini",
    name: "Gemini CLI",
    group: "Coding assistants",
    tagline: "Google's terminal agent.",
    blocks: [
      { kind: "command", command: "gemini mcp add --scope user pqe npx -- -y pqe mcp" },
      { kind: "text", text: "Drop `--scope user` to add it only to the current project (`.gemini/settings.json`). Or add it to your settings file by hand:" },
      { kind: "file", path: "~/.gemini/settings.json", lang: "json", code: mcpServersJson },
    ],
  },
  {
    id: "remote",
    name: "ChatGPT & Claude.ai",
    group: "Chat apps",
    tagline: "Hosted server, nothing to install.",
    remote: true,
    blocks: [
      { kind: "command", label: "Server URL", command: REMOTE_MCP_URL, },
      {
        kind: "text",
        text: "Claude.ai: Customize → Connectors → Add custom connector, paste the URL. ChatGPT: Settings → Apps → Advanced settings → turn on Developer mode, then Create app with the URL and no authentication. Developer mode is a beta; on Business and Enterprise plans an admin may need to enable it.",
      },
      {
        kind: "text",
        text: "The hosted server can check websites, scan code you paste into the chat, and explain algorithms. It can't read folders on your computer — for scanning a whole repository, use the local server in Claude Code, Cursor or VS Code.",
      },
    ],
  },
  {
    id: "skill",
    name: "Agent Skill",
    group: "Other ways",
    tagline: "Teach any agent the migration playbook.",
    blocks: [
      {
        kind: "text",
        text: "The `post-quantum-readiness` skill gives Claude (and other agents that support Agent Skills) a step-by-step playbook: inventory, prioritise by harvest-now risk, migrate, verify. It works best alongside the MCP server.",
      },
      {
        kind: "command",
        label: "Install for Claude Code (all projects)",
        command: `git clone --depth 1 ${GITHUB_URL} /tmp/pqe-skill && mkdir -p ~/.claude/skills && cp -r /tmp/pqe-skill/skill/post-quantum-readiness ~/.claude/skills/`,
      },
      {
        kind: "button",
        href: `${GITHUB_URL}/tree/main/skill/post-quantum-readiness`,
        label: "View the skill on GitHub",
        external: true,
      },
      { kind: "text", text: "For Claude.ai, zip the `post-quantum-readiness` folder (the folder itself, not just its contents) and upload it in Customize → Skills → + → Create skill → Upload a skill. Code execution must be enabled." },
    ],
  },
  {
    id: "cli",
    name: "CLI",
    group: "Other ways",
    tagline: "No AI needed.",
    blocks: [
      { kind: "command", command: "npx -y pqe scan ." },
      { kind: "text", text: "Scans the current folder and prints a graded report. Nothing leaves your machine." },
      { kind: "command", label: "Machine-readable output", command: "npx -y pqe scan --json -o pqe.json" },
      { kind: "command", label: "Accept today's findings, then fail only on new ones (commit .pqe-baseline.json)", command: "npx -y pqe scan --write-baseline && npx -y pqe scan --fail-on high" },
      { kind: "command", label: "Check a website", command: "npx -y pqe check example.com" },
      { kind: "command", label: "Explain an algorithm", command: "npx -y pqe explain rsa" },
    ],
  },
  {
    id: "github-action",
    name: "GitHub Action",
    group: "Other ways",
    tagline: "Catch new vulnerable crypto in every PR.",
    blocks: [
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
      - uses: dmoney25632/pqe@main
        with:
          fail-on: high
`,
      },
      { kind: "text", text: "Legacy crypto you can't change yet? Run this once and commit the file: the job then fails only on new findings, and accepted ones show as suppressed in code scanning. The action uses `.pqe-baseline.json` automatically when it exists." },
      { kind: "command", label: "Create the baseline", command: "npx -y pqe scan --write-baseline" },
    ],
  },
];

export const EXAMPLE_PROMPTS = [
  "Scan this repo for quantum-vulnerable crypto and propose fixes.",
  "Is cloudflare.com using post-quantum key exchange? What about our API domain?",
  "Explain why RSA-2048 is at risk and what we should replace it with.",
  "Make a migration plan for our Go services, most urgent first.",
  "Generate a crypto bill of materials (CBOM) for this project.",
];
