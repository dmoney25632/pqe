/** The one place the public URL lives. Override with NEXT_PUBLIC_SITE_URL. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://pqe.dev").replace(/\/$/, "");
export const SITE_NAME = "pqe";
export const SITE_TITLE = "pqe — get ready for post-quantum cryptography";
export const SITE_DESCRIPTION =
  "Free, open-source tools to find quantum-vulnerable cryptography and fix it: check any website, scan your code, add pqe to your AI assistant, and learn what to do before 2030.";
export const GITHUB_URL = "https://github.com/dmoney25632/pqe";
export const REMOTE_MCP_URL = `${SITE_URL}/api/mcp`;
