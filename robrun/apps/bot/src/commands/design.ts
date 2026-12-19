import { iconThumbnail } from '@robrun/core';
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
const KIND_ICON = {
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

/* ── Composants réutilisables (phase 12.8) ─────────────────────────────────────────────────────────────────────────────────────
 * Tous les messages du bot se composent avec ces briques : même vocabulaire visuel partout, textes courts, rien de dépendant de Discord. */

/** Encart d'information : une ligne en citation, avec l'icône du sens (✅ succès, ⚠️ attention, ⛔ erreur, 💡 conseil). */
export const callout = (kind: MessageKind, text: string): string => `> ${KIND_ICON[kind]} ${text}`;

/** Jauge de 10 crans (▰ plein, ▱ vide) pour montrer une part ; valeurs négatives ou nulles = jauge vide. */
export function meter(part: number, total: number, width = 10): string {
  const ratio = total > 0 && part > 0 ? Math.min(1, part / total) : 0;
  const filled = Math.round(ratio * width);
  return '▰'.repeat(filled) + '▱'.repeat(width - filled);
}

/** Pas suivant : une phrase qui dit quoi faire ensuite (commande ou page), toujours en fin de description. */
export const nextStep = (text: string): string => `**Et ensuite ?** ${text}`;

/** Bloc « problème / cause / solution » des messages d'erreur : jamais un code brut, toujours une issue. */
export function problemBlock(p: { problem: string; cause?: string; fix: string }): string {
  return [p.problem, p.cause ? `**Pourquoi :** ${p.cause}` : null, `**Que faire :** ${p.fix}`].filter(Boolean).join('\n');
}

/** Légende d'une rangée de chiffres : « Libellé : valeur » séparés par des points médians (une seule ligne sur mobile). */
export const inlineStats = (pairs: readonly (readonly [string, string])[]): string => pairs.map(([k, v]) => `${k} **${v}**`).join(' · ');

/**
 * Vignette d'une icône premium ORIGINALE (illustration générée, jamais une image du jeu) pour un embed : seulement si le site est en
 * https (Discord ne charge pas les autres) ; les icônes `/icons/` sont publiques. Identifiant au format du catalogue, validé.
 */
export function iconThumb(siteUrl: string | null | undefined, iconId: string, size: 64 | 96 | 128 = 128): { url: string } | null {
  return iconThumbnail(siteUrl, iconId, size);
}

/** Icône d'un embed d'erreur (⛔) d'après son contenu : droit refusé, introuvable ou erreur générale. */
export function errorIconId(title: string | undefined, description: string | undefined): string | null {
  if (!title?.startsWith('⛔')) return null;
  const text = `${title} ${description ?? ''}`;
  if (/permission|droit|autoris|accès|acces|réservé|reserve/iu.test(text)) return 'erreur-verrou';
  if (/introuvable|inconnu|aucun résultat|aucun resultat|n’existe|n'existe/iu.test(text)) return 'erreur-introuvable';
  return 'erreur-serveur';
}

/** Ajoute la vignette d'erreur aux embeds ⛔ sans vignette (site https seulement ; sinon message strictement inchangé). */
export function withErrorIcons<T extends { embeds: { title?: string; description?: string; thumbnail?: { url: string } }[] }>(
  payload: T,
  siteUrl: string | null | undefined,
): T {
  if (!siteUrl || !payload.embeds.some((e) => !e.thumbnail && e.title?.startsWith('⛔'))) return payload;
  return {
    ...payload,
    embeds: payload.embeds.map((e) => {
      if (e.thumbnail) return e;
      const id = errorIconId(e.title, e.description);
      const thumb = id ? iconThumbnail(siteUrl, id, 96) : null;
      return thumb ? { ...e, thumbnail: thumb } : e;
    }),
  };
}
