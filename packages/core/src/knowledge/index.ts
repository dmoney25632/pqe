// OWNER: knowledge agent. Contract: see ../types.ts
//
// The knowledge base: algorithms (./algorithms.ts) and migration guides
// (./guides/*.ts). Learn articles live as Markdown in content/learn and are
// loaded at runtime by src/mcp/learn.ts; LEARN_SLUGS lists the ones the
// algorithm entries link to.
import type { Algorithm, Language, MigrationGuide } from "../types";
import { ALGORITHMS as ALGORITHM_DATA } from "./algorithms";
import { ALL_GUIDES } from "./guides";

export const ALGORITHMS: Algorithm[] = ALGORITHM_DATA;
export function getAlgorithm(id: string): Algorithm | undefined { return ALGORITHMS.find((a) => a.id === id); }
export const MIGRATION_GUIDES: MigrationGuide[] = ALL_GUIDES;
export function getMigrationGuide(id: string): MigrationGuide | undefined { return MIGRATION_GUIDES.find((g) => g.id === id); }
export function findMigrationGuides(q: { algorithmId?: string; language?: Language }): MigrationGuide[] {
  return MIGRATION_GUIDES.filter((g) => (!q.algorithmId || g.from.includes(q.algorithmId)) && (!q.language || g.language === q.language));
}

/** Slugs of the Learn articles in content/learn, in reading order. */
export const LEARN_SLUGS = [
  "what-is-encryption",
  "how-public-key-crypto-works",
  "what-quantum-computers-change",
  "harvest-now-decrypt-later",
  "the-new-standards",
  "hybrid-cryptography",
  "deadlines-and-regulations",
  "migration-playbook",
  "faq-and-myths",
] as const;
