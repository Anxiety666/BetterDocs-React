/**
 * Montants d'argent VIRTUEL (jamais de monnaie réelle). Calculs EXACTS : un montant circule sous forme de chaîne d'entiers
 * décimaux, est stocké en NUMERIC(24,0) et additionné par PostgreSQL / decimal.js. Aucun `number` ni flottant n'intervient.
 * Hypothèse documentée : la monnaie du jeu est comptée en unités entières (une évolution vers des décimales = une migration).
 */

/** Plafond d'UNE contribution (aussi imposé par la base : contrainte `Contribution_amount_range`). */
export const MAX_CONTRIBUTION_AMOUNT = 1_000_000_000_000_000n;
export const MAX_COMMENT_LENGTH = 300;
export const MIN_REASON_LENGTH = 5;
export const MAX_REASON_LENGTH = 300;
/** Les dons ne peuvent pas être datés plus de 5 minutes dans le futur (dérive d'horloge tolérée). */
export const MAX_FUTURE_SKEW_MS = 5 * 60_000;
/** Aucun don n'est antérieur à cette date (borne de cohérence, pas une règle du jeu). */
export const EARLIEST_CONTRIBUTION = new Date('2000-01-01T00:00:00.000Z');

export type AmountResult = { ok: true; value: string } | { ok: false; message: string };

/**
 * Valide un montant saisi : chaîne de chiffres uniquement (espaces de groupement tolérés), de 1 à 1 000 000 000 000 000.
 * Les nombres JSON, les décimales, les signes, les exposants, `NaN`/`Infinity` sont refusés.
 */
export function parseAmount(input: unknown): AmountResult {
  if (typeof input !== 'string') return { ok: false, message: 'Le montant doit être saisi sous forme de nombre entier.' };
  const compact = input.replace(/[\s\u00a0\u202f]/g, '');
  if (!/^\d{1,19}$/.test(compact)) return { ok: false, message: 'Le montant doit être un nombre entier positif (chiffres uniquement).' };
  const n = BigInt(compact);
  if (n < 1n) return { ok: false, message: 'Le montant doit être supérieur à zéro.' };
  if (n > MAX_CONTRIBUTION_AMOUNT) {
    return { ok: false, message: `Le montant d'un don ne peut pas dépasser ${MAX_CONTRIBUTION_AMOUNT.toLocaleString('fr-FR')}.` };
  }
  return { ok: true, value: n.toString() };
}
