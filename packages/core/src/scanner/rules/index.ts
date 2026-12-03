import type { Language } from "../../types";
import { configRules } from "./config";
import { crossRules } from "./crosslang";
import { dotnetRules } from "./dotnet";
import { goRules } from "./go";
import { javascriptRules } from "./javascript";
import { jvmRules } from "./jvm";
import { nativeRules } from "./native";
import { pythonRules } from "./python";
import { rustRules } from "./rust";
import { phpRules, rubyRules, swiftRules } from "./scripting";
import type { Rule } from "./types";

export const ALL_RULES: Rule[] = [
  ...javascriptRules,
  ...pythonRules,
  ...goRules,
  ...jvmRules,
  ...dotnetRules,
  ...rustRules,
  ...nativeRules,
  ...phpRules,
  ...rubyRules,
  ...swiftRules,
  ...configRules,
  ...crossRules,
];

const byLanguage = new Map<Language, Rule[]>();
for (const r of ALL_RULES) {
  for (const l of r.languages) {
    if (!byLanguage.has(l)) byLanguage.set(l, []);
    byLanguage.get(l)!.push(r);
  }
}

export function rulesFor(language: Language): Rule[] {
  return byLanguage.get(language) ?? [];
}

export type { Rule, Pick } from "./types";
