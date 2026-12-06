import { MAX_DECLARED_AMOUNT } from './constants';

export type DeclaredAmountResult = { ok: true; value: string } | { ok: false; message: string };

/**
 * Montant DÉCLARÉ (solde initial, montant réellement disponible en jeu) : entier de 0 à 10¹⁸, chaîne de chiffres uniquement
 * (espaces de groupement tolérés). Contrairement à une opération, zéro est permis (caisse vide). BigInt exact, jamais de flottant.
 */
export function parseDeclaredAmount(input: unknown): DeclaredAmountResult {
  if (typeof input !== 'string') return { ok: false, message: 'Le montant doit être saisi sous forme de nombre entier.' };
  const compact = input.replace(/[\s\u00a0\u202f]/g, '');
  if (!/^\d{1,19}$/.test(compact))
    return { ok: false, message: 'Le montant doit être un nombre entier positif ou nul (chiffres uniquement).' };
  const n = BigInt(compact);
  if (n > MAX_DECLARED_AMOUNT)
    return { ok: false, message: `Le montant ne peut pas dépasser ${MAX_DECLARED_AMOUNT.toLocaleString('fr-FR')}.` };
  return { ok: true, value: n.toString() };
}
