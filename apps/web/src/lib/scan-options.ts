export const MAX_SCAN_BYTES = 200 * 1024;

/** Languages offered in the paste-your-code picker. `ext` sets the virtual file name the scanner sees. */
export const LANGUAGE_OPTIONS = [
  { id: "typescript", label: "TypeScript", ext: ".ts", shiki: "typescript" },
  { id: "javascript", label: "JavaScript", ext: ".js", shiki: "javascript" },
  { id: "python", label: "Python", ext: ".py", shiki: "python" },
  { id: "go", label: "Go", ext: ".go", shiki: "go" },
  { id: "java", label: "Java", ext: ".java", shiki: "java" },
  { id: "kotlin", label: "Kotlin", ext: ".kt", shiki: "kotlin" },
  { id: "csharp", label: "C#", ext: ".cs", shiki: "csharp" },
  { id: "rust", label: "Rust", ext: ".rs", shiki: "rust" },
  { id: "c", label: "C", ext: ".c", shiki: "c" },
  { id: "cpp", label: "C++", ext: ".cpp", shiki: "cpp" },
  { id: "php", label: "PHP", ext: ".php", shiki: "php" },
  { id: "ruby", label: "Ruby", ext: ".rb", shiki: "ruby" },
  { id: "swift", label: "Swift", ext: ".swift", shiki: "swift" },
  { id: "nginx", label: "nginx config", ext: "nginx.conf", shiki: "nginx" },
  { id: "yaml", label: "YAML config", ext: ".yaml", shiki: "yaml" },
  { id: "package", label: "package.json", ext: "package.json", shiki: "json" },
  { id: "pem", label: "PEM / certificate", ext: ".pem", shiki: "text" },
] as const;

export type LanguageOption = (typeof LANGUAGE_OPTIONS)[number];

export function filenameFor(opt: LanguageOption): string {
  return opt.ext.startsWith(".") ? `snippet${opt.ext}` : opt.ext;
}
