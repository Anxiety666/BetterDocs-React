/**
 * Courbe de niveaux de la future phase 13.3 (préparation : fonctions PURES, aucune table, aucune permission, rien n'est branché).
 * Cumul d'expérience pour atteindre le niveau n : 50 · n · (n − 1) (niveau 1 = 0, niveau 2 = 100, niveau 3 = 300, niveau 10 = 4 500).
 * Un niveau n'attribue JAMAIS de rôle Discord ni de droit ; l'expérience ne dérive d'aucun montant d'argent.
 */
export const MAX_LEVEL = 50;

/** Expérience cumulée requise pour ATTEINDRE ce niveau (entier 1..MAX_LEVEL, sinon erreur). */
export function xpForLevel(level: number): number {
  if (!Number.isInteger(level) || level < 1 || level > MAX_LEVEL) throw new RangeError('Niveau hors limites');
  return 50 * level * (level - 1);
}

/** Niveau atteint avec cette expérience (plafonné ; expérience négative ou non finie = niveau 1). */
export function levelOf(xp: number): number {
  if (!Number.isFinite(xp) || xp <= 0) return 1;
  let level = Math.floor((1 + Math.sqrt(1 + (4 * xp) / 50)) / 2);
  level = Math.min(Math.max(level, 1), MAX_LEVEL);
  while (level < MAX_LEVEL && xp >= xpForLevel(level + 1)) level++;
  while (level > 1 && xp < xpForLevel(level)) level--;
  return level;
}

export interface LevelProgress {
  level: number;
  /** Expérience gagnée dans le niveau courant. */
  into: number;
  /** Expérience nécessaire pour passer au niveau suivant (0 au niveau maximal). */
  needed: number;
  /** Avancement 0..1 dans le niveau (1 au niveau maximal). */
  ratio: number;
}

export function levelProgress(xp: number): LevelProgress {
  const safe = Number.isFinite(xp) && xp > 0 ? Math.floor(xp) : 0;
  const level = levelOf(safe);
  if (level >= MAX_LEVEL) return { level, into: safe - xpForLevel(level), needed: 0, ratio: 1 };
  const base = xpForLevel(level);
  const needed = xpForLevel(level + 1) - base;
  return { level, into: safe - base, needed, ratio: (safe - base) / needed };
}
