/**
 * Courbe de niveaux d'EL ZOBIUM PROGRESSION (phase 13.3) : fonctions PURES, 100 niveaux, extensible en relevant MAX_LEVEL (la table se recalcule).
 * Expérience cumulée pour ATTEINDRE le niveau n : arrondie à 5 près de 12·(n−1)^1,75 (l'arrondi rend le résultat insensible aux écarts de dernier bit
 * des moteurs JavaScript). Niveau 2 = 10, niveau 3 = 40 (un module d'Académie y mène), niveau 10 = 560, niveau 25 = 3 125, niveau 50 = 10 890, niveau 100 = 37 285.
 * Rythme mesuré par simulation du VRAI moteur (`npm run progression:simuler`, docs/EQUILIBRAGE-PROGRESSION-13-3.md) : en un an, un membre occasionnel
 * atteint environ le niveau 25, un régulier le niveau 40, un très assidu le niveau 57 ; le niveau 100 demande plus de 3 ans d'activité maximale.
 * Un niveau n'attribue JAMAIS de rôle Discord ni de droit ; l'expérience ne dérive d'aucun montant d'argent.
 */
export const MAX_LEVEL = 100;

const TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 1; n <= MAX_LEVEL; n++) t.push(n === 1 ? 0 : Math.round((12 * Math.pow(n - 1, 1.75)) / 5) * 5);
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
