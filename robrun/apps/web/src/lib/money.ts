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
