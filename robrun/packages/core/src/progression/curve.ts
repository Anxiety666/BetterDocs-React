/**
 * Courbe de niveaux d'EL ZOBIUM PROGRESSION (fonctions PURES, 100 niveaux, extensible en relevant MAX_LEVEL : la table se recalcule).
 * Expérience cumulée pour ATTEINDRE le niveau n : arrondie à 5 près de 5,3·(n−1)^1,75 (l'arrondi rend le résultat insensible aux écarts de dernier bit
 * des moteurs JavaScript). Niveau 100 = 16 470 points.
 * Recalibrage 13.3.1 (courbe « A » de docs/COURBES-EXPERIENCE-13-3-1.md, choisie parmi trois sur le VRAI moteur) : un joueur très actif atteint le niveau 100 en
 * ≈ 15 mois, un régulier en ≈ 2,4 ans ; un occasionnel progresse régulièrement (≈ niveau 40 après un an) sans viser le maximum.
 * La courbe d'origine (12·(n−1)^1,75, niveau 100 = 37 285) est conservée en `legacyXpForLevel` : la nouvelle est PARTOUT moins chère, donc l'expérience déjà
 * acquise ne fait JAMAIS baisser un niveau (test), et rien n'est réécrit dans le registre.
 * Un niveau n'attribue JAMAIS de rôle Discord ni de droit ; l'expérience ne dérive d'aucun montant d'argent.
 */
export const MAX_LEVEL = 100;
/** Coefficient de la courbe courante (phase 13.3.1) ; 12 pour la courbe d'origine (13.3). */
const CURVE_COEFFICIENT = 5.3;
/** Courbe d'origine de la phase 13.3 (documentation et test de non-régression des niveaux acquis). */
export function legacyXpForLevel(level: number): number {
  if (!Number.isInteger(level) || level < 1 || level > MAX_LEVEL) throw new RangeError('Niveau hors limites');
  return level === 1 ? 0 : Math.round((12 * Math.pow(level - 1, 1.75)) / 5) * 5;
}

const TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 1; n <= MAX_LEVEL; n++) t.push(n === 1 ? 0 : Math.round((CURVE_COEFFICIENT * Math.pow(n - 1, 1.75)) / 5) * 5);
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

/**
 * Écusson d'un palier de niveau (icônes premium, phase 13.4.2) : les 9 paliers partagent 5 écussons (acier, bronze, argent, or,
 * légendaire), le dernier étant le seul à porter le rendu légendaire. Cosmétique pur, partagé par le site et le bot.
 */
export const LEVEL_EMBLEM_BY_BAND = [
  'niveau-1',
  'niveau-1',
  'niveau-2',
  'niveau-2',
  'niveau-3',
  'niveau-3',
  'niveau-4',
  'niveau-4',
  'niveau-5',
] as const;
/**
 * Identité visuelle des 100 niveaux (phase 13.7) : un écusson tous les 5 niveaux (`ecusson-5` … `ecusson-100`, du blindage nu aux ailes puis à la
 * couronne) et un jalon monumental aux niveaux 25, 50, 75 et 100. Cosmétique pur : aucun droit, aucune règle d'attribution.
 */
export const LEVEL_CREST_STEP = 5;
export const levelCrestId = (level: number): string => {
  const lv = Math.max(1, Math.min(100, Math.floor(Number.isFinite(level) ? level : 1)));
  return `ecusson-${Math.ceil(lv / LEVEL_CREST_STEP) * LEVEL_CREST_STEP}`;
};
export const LEVEL_MILESTONES = [25, 50, 75, 100] as const;
/** Jalon monumental atteint (le plus élevé ≤ niveau), ou `null` avant le niveau 25. */
export const levelMilestoneId = (level: number): string | null => {
  const m = [...LEVEL_MILESTONES].reverse().find((x) => level >= x);
  return m ? `jalon-${m}` : null;
};
/** Coupe d'un trophée selon la rareté (site, carte exportée et Discord partagent cette table). */
export const TROPHY_ICON_BY_RARITY = {
  COMMON: 'trophee-bronze',
  UNCOMMON: 'trophee-bronze',
  RARE: 'trophee-argent',
  EPIC: 'trophee-or',
  LEGENDARY: 'trophee-couronne',
} as const;
export const levelEmblemId = (bandIndex: number): string =>
  LEVEL_EMBLEM_BY_BAND[Math.max(0, Math.min(bandIndex, LEVEL_EMBLEM_BY_BAND.length - 1))]!;
