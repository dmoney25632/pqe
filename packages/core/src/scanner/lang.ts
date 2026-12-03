import type { Language } from "../types";
import type { CommentStyle } from "./text";

export type FileKind = "code" | "config" | "dependency" | "pem";

export interface FileType {
  language: Language;
  kind: FileKind;
  style: CommentStyle;
  /** Sub-type for config/dependency files, e.g. "package.json", "nginx", "terraform". */
  flavor?: string;
}

const EXT: Record<string, FileType> = {
  js: { language: "javascript", kind: "code", style: "js" },
  mjs: { language: "javascript", kind: "code", style: "js" },
  cjs: { language: "javascript", kind: "code", style: "js" },
  jsx: { language: "javascript", kind: "code", style: "js" },
  vue: { language: "javascript", kind: "code", style: "js" },
  svelte: { language: "javascript", kind: "code", style: "js" },
  ts: { language: "typescript", kind: "code", style: "js" },
  tsx: { language: "typescript", kind: "code", style: "js" },
  mts: { language: "typescript", kind: "code", style: "js" },
  cts: { language: "typescript", kind: "code", style: "js" },
  py: { language: "python", kind: "code", style: "python" },
  pyw: { language: "python", kind: "code", style: "python" },
  go: { language: "go", kind: "code", style: "c" },
  java: { language: "java", kind: "code", style: "c" },
  kt: { language: "kotlin", kind: "code", style: "c" },
  kts: { language: "kotlin", kind: "code", style: "c" },
  scala: { language: "java", kind: "code", style: "c" },
  groovy: { language: "java", kind: "code", style: "c" },
  cs: { language: "csharp", kind: "code", style: "c" },
  rs: { language: "rust", kind: "code", style: "rust" },
  c: { language: "c", kind: "code", style: "c" },
  h: { language: "c", kind: "code", style: "c" },
  cc: { language: "cpp", kind: "code", style: "c" },
  cpp: { language: "cpp", kind: "code", style: "c" },
  cxx: { language: "cpp", kind: "code", style: "c" },
  hpp: { language: "cpp", kind: "code", style: "c" },
  hh: { language: "cpp", kind: "code", style: "c" },
  hxx: { language: "cpp", kind: "code", style: "c" },
  m: { language: "c", kind: "code", style: "c" },
  mm: { language: "cpp", kind: "code", style: "c" },
  php: { language: "php", kind: "code", style: "php" },
  rb: { language: "ruby", kind: "code", style: "ruby" },
  swift: { language: "swift", kind: "code", style: "c" },
  // Key material
  pem: { language: "pem", kind: "pem", style: "none" },
  crt: { language: "pem", kind: "pem", style: "none" },
  cer: { language: "pem", kind: "pem", style: "none" },
  key: { language: "pem", kind: "pem", style: "none" },
  pub: { language: "pem", kind: "pem", style: "none" },
  csr: { language: "pem", kind: "pem", style: "none" },
  asc: { language: "pem", kind: "pem", style: "none" },
  // Config
  conf: { language: "config", kind: "config", style: "hash", flavor: "conf" },
  cnf: { language: "config", kind: "config", style: "hash", flavor: "openssl" },
  cfg: { language: "config", kind: "config", style: "ini", flavor: "ini" },
  ini: { language: "config", kind: "config", style: "ini", flavor: "ini" },
  yaml: { language: "config", kind: "config", style: "hash", flavor: "yaml" },
  yml: { language: "config", kind: "config", style: "hash", flavor: "yaml" },
  tf: { language: "config", kind: "config", style: "hcl", flavor: "terraform" },
  hcl: { language: "config", kind: "config", style: "hcl", flavor: "terraform" },
  tfvars: { language: "config", kind: "config", style: "hcl", flavor: "terraform" },
  sh: { language: "config", kind: "config", style: "hash", flavor: "shell" },
  bash: { language: "config", kind: "config", style: "hash", flavor: "shell" },
  zsh: { language: "config", kind: "config", style: "hash", flavor: "shell" },
  ps1: { language: "config", kind: "config", style: "hash", flavor: "shell" },
  toml: { language: "config", kind: "config", style: "hash", flavor: "toml" },
  properties: { language: "config", kind: "config", style: "hash", flavor: "properties" },
  json: { language: "config", kind: "config", style: "none", flavor: "json" },
  template: { language: "config", kind: "config", style: "none", flavor: "json" },
  env: { language: "config", kind: "config", style: "hash", flavor: "env" },
};

const NAMES: Record<string, FileType> = {
  "package.json": { language: "dependency", kind: "dependency", style: "none", flavor: "package.json" },
  "requirements.txt": { language: "dependency", kind: "dependency", style: "hash", flavor: "requirements" },
  "pyproject.toml": { language: "dependency", kind: "dependency", style: "hash", flavor: "pyproject" },
  pipfile: { language: "dependency", kind: "dependency", style: "hash", flavor: "pyproject" },
  "setup.py": { language: "dependency", kind: "dependency", style: "python", flavor: "setup.py" },
  "go.mod": { language: "dependency", kind: "dependency", style: "c", flavor: "go.mod" },
  "cargo.toml": { language: "dependency", kind: "dependency", style: "hash", flavor: "cargo" },
  "pom.xml": { language: "dependency", kind: "dependency", style: "none", flavor: "pom" },
  "build.gradle": { language: "dependency", kind: "dependency", style: "c", flavor: "gradle" },
  "build.gradle.kts": { language: "dependency", kind: "dependency", style: "c", flavor: "gradle" },
  gemfile: { language: "dependency", kind: "dependency", style: "hash", flavor: "gemfile" },
  "composer.json": { language: "dependency", kind: "dependency", style: "none", flavor: "composer" },
  "packages.config": { language: "dependency", kind: "dependency", style: "none", flavor: "nuget" },
  dockerfile: { language: "config", kind: "config", style: "hash", flavor: "dockerfile" },
  containerfile: { language: "config", kind: "config", style: "hash", flavor: "dockerfile" },
  makefile: { language: "config", kind: "config", style: "hash", flavor: "shell" },
  sshd_config: { language: "config", kind: "config", style: "hash", flavor: "ssh" },
  ssh_config: { language: "config", kind: "config", style: "hash", flavor: "ssh" },
  authorized_keys: { language: "pem", kind: "pem", style: "none" },
  authorized_keys2: { language: "pem", kind: "pem", style: "none" },
  known_hosts: { language: "pem", kind: "pem", style: "none" },
  "openssl.cnf": { language: "config", kind: "config", style: "hash", flavor: "openssl" },
  ".env": { language: "config", kind: "config", style: "hash", flavor: "env" },
};

/** Lock files and generated manifests: huge, noisy and never hand-written crypto. */
const SKIP_NAMES = new Set([
  "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "npm-shrinkwrap.json", "cargo.lock", "go.sum",
  "poetry.lock", "pipfile.lock", "composer.lock", "gemfile.lock", "bun.lockb", "tsconfig.json",
  "jsconfig.json", ".eslintrc.json", "tsconfig.tsbuildinfo", ".pqe-baseline.json",
]);

export function detectFileType(relPath: string): FileType | undefined {
  const base = relPath.slice(relPath.lastIndexOf("/") + 1);
  const lower = base.toLowerCase();
  if (SKIP_NAMES.has(lower)) return undefined;
  if (/\.min\.(js|css|mjs)$/.test(lower) || lower.endsWith(".map") || lower.endsWith(".d.ts")) return undefined;
  const named = NAMES[lower];
  if (named) return named;
  if (lower.endsWith(".csproj") || lower.endsWith(".fsproj") || lower.endsWith(".vbproj")) {
    return { language: "dependency", kind: "dependency", style: "none", flavor: "nuget" };
  }
  if (/^requirements[\w.-]*\.(txt|in)$/.test(lower)) return NAMES["requirements.txt"];
  if (lower.startsWith("dockerfile") || lower.endsWith(".dockerfile")) return NAMES["dockerfile"];
  if (/^sshd?_config(\.|$)/.test(lower) || relPath.includes("/sshd_config.d/")) return NAMES["sshd_config"];
  if (lower.startsWith(".env.")) return NAMES[".env"];
  const dot = lower.lastIndexOf(".");
  if (dot < 0) return undefined;
  const ext = lower.slice(dot + 1);
  const t = EXT[ext];
  if (!t) return undefined;
  if (t.flavor === "conf") {
    if (/nginx|sites-(available|enabled)/.test(relPath.toLowerCase())) return { ...t, flavor: "nginx" };
    if (/apache|httpd|ssl\.conf$/.test(relPath.toLowerCase())) return { ...t, flavor: "apache" };
  }
  if (t.flavor === "json" && /package\.json$/.test(lower)) return NAMES["package.json"];
  return t;
}
