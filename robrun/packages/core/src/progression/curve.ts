/**
 * Courbe de niveaux d'EL ZOBIUM PROGRESSION (phase 13.3) : fonctions PURES, 100 niveaux, extensible en relevant MAX_LEVEL (la table se recalcule).
 * Expérience cumulée pour ATTEINDRE le niveau n : arrondie à 5 près de 30·(n−1)^1,75 (l'arrondi rend le résultat insensible aux écarts de dernier bit
 * des moteurs JavaScript). Niveau 2 = 30 (un module d'Académie), niveau 10 = 1 405, niveau 25 = 7 805, niveau 50 = 27 225, niveau 100 = 93 215.
 * Rythme visé : un membre actif (~150 à 200 XP par semaine) atteint le niveau 25 en un an et le niveau 50 en 2 à 3 ans ; un membre occasionnel
 * (~50 XP par semaine) le niveau 12 en un an ; le niveau 100 est une distinction de très long terme.
 * Un niveau n'attribue JAMAIS de rôle Discord ni de droit ; l'expérience ne dérive d'aucun montant d'argent.
 */
export const MAX_LEVEL = 100;

const TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 1; n <= MAX_LEVEL; n++) t.push(n === 1 ? 0 : Math.round((30 * Math.pow(n - 1, 1.75)) / 5) * 5);
  return t;
})();

/** Expérience cumulée requise pour ATTEINDRE ce niveau (entier 1..MAX_LEVEL, sinon erreur). */
export function xpForLevel(level: number): number {
  if (!Number.isInteger(level) || level < 1 || level > MAX_LEVEL) throw new RangeError('Niveau hors limites');
  return TABLE[level - 1]!;
}

/** Niveau atteint avec cette expérience (plafonné ; expérience négative ou non finie = niveau 1). */
export function levelOf(xp: number): number {
  if (!Number.isFinite(xp) || xp <= 0) return 1;
  let lo = 1;
  let hi = MAX_LEVEL;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (TABLE[mid - 1]! <= xp) lo = mid;
    else hi = mid - 1;
  }
  return lo;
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

/** Paliers d'emblème (un tous les 10 niveaux) : cosmétique pur. */
export const LEVEL_BANDS = [
  { from: 1, name: 'Recrue' },
  { from: 10, name: 'Éclaireur' },
  { from: 20, name: 'Combattant' },
  { from: 30, name: 'Vétéran' },
  { from: 40, name: 'Tacticien' },
  { from: 50, name: 'Maître' },
  { from: 60, name: 'Champion' },
  { from: 75, name: 'Légende' },
  { from: 90, name: 'Mythe' },
] as const;

export function levelBand(level: number): { index: number; name: string } {
  let idx = 0;
  LEVEL_BANDS.forEach((b, i) => {
    if (level >= b.from) idx = i;
  });
  return { index: idx, name: LEVEL_BANDS[idx]!.name };
}
