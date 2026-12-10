/**
 * Système de design d'El Zobbot (phase 12.6) : une seule source pour les couleurs, le pied de page et les petits éléments communs
 * (icône par type de message, séparateur, bloc de chiffres, bouton de lien vers le site). Données pures, aucune dépendance à Discord.
 *
 * Principes : rouge profond EL ZOBIUM pour l'identité, couleurs sémantiques réservées au sens (succès, attention, erreur, information),
 * titres courts, quelques champs courts côte à côte (lisibles sur mobile), jamais de mur de texte, au plus un emoji par titre.
 */
export const COLOR = {
  brand: 0xc0392b,
  success: 0x2e8b57,
  warning: 0xd68910,
  danger: 0xb03a2e,
  info: 0x5865f2,
  neutral: 0x6b7280,
} as const;

/** Pied de page commun : marque + rappel que l'argent est virtuel. */
export const FOOTER = 'EL ZOBIUM · argent virtuel du jeu';

/** Icône unique par type de message (jamais plusieurs emojis dans un même titre). */
export const KIND_ICON = {
  finance: '💰',
  bank: '🏦',
  ranking: '🏆',
  server: '🌐',
  wipe: '🗓️',
  operation: '⚔️',
  reminder: '🔔',
  tip: '💡',
  intelligence: '🧠',
  encyclopedia: '📖',
  technical: '🛠️',
  help: '❓',
  success: '✅',
  warning: '⚠️',
  error: '⛔',
} as const;
export type MessageKind = keyof typeof KIND_ICON;

/** Séparateur léger entre deux blocs d'une description (une ligne, lisible sur mobile). */
export const SEPARATOR = '───────────';

/** Titre structuré : `💰 Titre` ; le sous-titre devient la première ligne de la description, en italique. */
export const headline = (kind: MessageKind, title: string): string => `${KIND_ICON[kind]} ${title}`;
export const subtitle = (text: string): string => `_${text}_`;

/** Ligne de chiffre lisible : « **Libellé** · valeur » (pas de tableau ASCII, qui se brise sur mobile). */
export const statLine = (label: string, value: string): string => `**${label}** · ${value}`;

/** Bouton de lien vers une section du site (adresse https du site uniquement) ; `null` si le site n'est pas configuré. */
export function siteButton(
  siteUrl: string | null | undefined,
  path: string,
  label: string,
): { type: 2; style: 5; label: string; url: string } | null {
  if (!siteUrl || !/^https?:\/\//u.test(siteUrl)) return null;
  return { type: 2, style: 5, label: label.slice(0, 80), url: `${siteUrl.replace(/\/+$/u, '')}${path}` };
}
