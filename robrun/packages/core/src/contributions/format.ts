import type { BalanceStatus, RatioKind } from './finance';

/**
 * Présentation des montants pour les canaux SANS React (commandes Discord). Mêmes règles que `apps/web/src/lib/money.ts`
 * (qui reste côté client : il ne peut pas importer ce paquet, qui contient l'accès à la base) ; un test compare les deux
 * implémentations pour éviter toute dérive. Montants toujours en chaînes d'entiers, jamais de flottant.
 */
export const CURRENCY_NAME = 'pièces';

export function formatAmount(value: string | null | undefined): string {
  if (!value || !/^\d+$/.test(value)) return '—';
  // Espace fine insécable (U+202F), comme `apps/web/src/lib/money.ts` : le montant ne se coupe jamais en fin de ligne.
  return value.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
}

export function formatAmountText(value: string | null | undefined): string {
  const f = formatAmount(value);
  return f === '—' ? f : `${f} ${CURRENCY_NAME}`;
}

/** Bénéfice net signé (« +1 200 pièces », « −300 pièces », « 0 pièce ») ; le vrai signe moins évite toute ambiguïté visuelle. */
export function formatSignedAmountText(value: string | null | undefined): string {
  if (!value || !/^-?\d+$/.test(value)) return '—';
  const negative = value.startsWith('-');
  const abs = negative ? value.slice(1) : value;
  if (/^0+$/.test(abs)) return `0 ${CURRENCY_NAME}`;
  return `${negative ? '−' : '+'}${formatAmount(abs)} ${CURRENCY_NAME}`;
}

/** « 2.5000 » -> « 2,50 » (virgule française, deux décimales au moins). */
export function formatRatioValue(ratio: string | null | undefined): string {
  if (!ratio || !/^\d+\.\d{4}$/.test(ratio)) return '—';
  const [int, frac] = ratio.split('.') as [string, string];
  let f = frac;
  while (f.length > 2 && f.endsWith('0')) f = f.slice(0, -1);
  return `${int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')},${f}`;
}

export function ratioText(kind: RatioKind, ratio: string | null): string {
  if (kind === 'unclassified') return 'non classé';
  if (kind === 'infinite') return 'infini (aucune dépense)';
  return formatRatioValue(ratio);
}

export const STATUS_LABEL: Record<BalanceStatus, string> = {
  profitable: 'Rentable',
  balanced: 'Équilibré',
  deficit: 'Déficitaire',
  unclassified: 'Non classé',
};
