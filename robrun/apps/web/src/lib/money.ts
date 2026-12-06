/**
 * Montants des contributions : toujours des CHAÎNES d'entiers (jamais de flottant, jamais de Number sur la valeur).
 * Le groupement par milliers se fait sur la chaîne, donc il est exact quelle que soit la taille du montant.
 */
export function formatAmount(value: string | null | undefined): string {
  if (!value || !/^\d+$/.test(value)) return '—';
  const trimmed = value.replace(/^0+(?=\d)/, '');
  return trimmed.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** Libellé lu par les lecteurs d'écran : le symbole de monnaie est décoratif. */
export const CURRENCY_NAME = 'pièces';

/** « 1 250 pièces » pour les textes (jamais présenté comme de l'argent réel). */
export function formatAmountText(value: string | null | undefined): string {
  const f = formatAmount(value);
  return f === '—' ? f : `${f} ${CURRENCY_NAME}`;
}

/** Date locale (fuseau du navigateur) -> valeur de champ datetime-local. */
export function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ------------------------------------------------------------------------------------------------ comptabilité

/** Bénéfice net (peut être négatif) : signe, valeur absolue groupée, sans flottant. */
export function splitSigned(value: string | null | undefined): { sign: '+' | '-' | ''; abs: string } | null {
  if (!value || !/^-?\d+$/.test(value)) return null;
  if (value.startsWith('-')) return { sign: '-', abs: value.slice(1) };
  return { sign: /^0+$/.test(value) ? '' : '+', abs: value };
}

/** Ratio exact « 2.5000 » (chaîne du serveur) -> « 2,50 » : virgule française, zéros de fin retirés mais deux décimales au moins. */
export function formatRatioValue(ratio: string | null | undefined): string {
  if (!ratio || !/^\d+\.\d{4}$/.test(ratio)) return '—';
  const [int, frac] = ratio.split('.') as [string, string];
  let f = frac;
  while (f.length > 2 && f.endsWith('0')) f = f.slice(0, -1);
  return `${int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')},${f}`;
}

export type RatioKind = 'unclassified' | 'infinite' | 'finite';
export type BalanceStatus = 'profitable' | 'balanced' | 'deficit' | 'unclassified';

/** Texte complet du ratio pour les lecteurs d'écran et les exports. */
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
