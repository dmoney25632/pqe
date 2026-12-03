// OWNER: knowledge agent. Contract: see ../types.ts
import type { Algorithm, Language, MigrationGuide } from "../types";
export const ALGORITHMS: Algorithm[] = [];
export function getAlgorithm(id: string): Algorithm | undefined { return ALGORITHMS.find((a) => a.id === id); }
export const MIGRATION_GUIDES: MigrationGuide[] = [];
export function getMigrationGuide(id: string): MigrationGuide | undefined { return MIGRATION_GUIDES.find((g) => g.id === id); }
export function findMigrationGuides(q: { algorithmId?: string; language?: Language }): MigrationGuide[] {
  return MIGRATION_GUIDES.filter((g) => (!q.algorithmId || g.from.includes(q.algorithmId)) && (!q.language || g.language === q.language));
}
