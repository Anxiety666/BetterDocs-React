import type { AnnouncementImportance } from '@robrun/db';
import { MESSAGE_ICON, iconThumbnail } from '../discord/icon-thumb';
import type { DiscordMessageBody } from '../discord/types';

/**
 * Construction du message Discord d'une annonce. UNE SEULE fonction sert l'aperçu (site) et la publication (bot) : ce que
 * l'administrateur voit est exactement ce qui sera envoyé. Aucun contenu n'est interprété : mentions neutralisées dans le texte,
 * `allowed_mentions` explicite (aucune mention, sauf le rôle demandé).
 */
export const EMBED_LIMITS = { title: 256, description: 3800, footer: 2048, authorName: 256 } as const;

const IMPORTANCE_LABEL: Record<AnnouncementImportance, string> = {
  INFO: 'Annonce',
  IMPORTANT: 'Annonce importante',
  URGENT: 'Annonce urgente',
};
const IMPORTANCE_COLOR: Record<Exclude<AnnouncementImportance, 'INFO'>, number> = { IMPORTANT: 0xd4a017, URGENT: 0xff3b30 };

export interface DiscordAnnouncementInput {
  title: string;
  content: string;
  importance: AnnouncementImportance;
  author: string;
  publishAt: Date;
  /** Nom d'affichage du clan (réglage du site). */
  siteName: string;
  /** Couleur du clan `#rrggbb` (réglage du site). */
  primaryColor: string;
  /** URL publique du site (sans barre finale) ; `null` : pas de lien. */
  siteUrl: string | null;
  /** Rôle à mentionner (demande explicite, déjà validé), ou `null`. */
  mentionRoleId: string | null;
}

/** Empêche toute mention (@everyone, @here, utilisateurs, rôles) de s'activer à partir d'un texte saisi. */
export function neutralizeMentions(text: string): string {
  return text.replace(/@/g, '@​');
}

function truncate(text: string, max: number): string {
  const chars = [...text];
  return chars.length <= max
    ? text
    : `${chars
        .slice(0, max - 1)
        .join('')
        .trimEnd()}…`;
}

function colorOf(importance: AnnouncementImportance, primary: string): number {
  if (importance !== 'INFO') return IMPORTANCE_COLOR[importance];
  return /^#[0-9a-fA-F]{6}$/.test(primary) ? parseInt(primary.slice(1), 16) : 0xc0392b;
}

export function buildDiscordAnnouncement(input: DiscordAnnouncementInput): DiscordMessageBody {
  const link = input.siteUrl ? `${input.siteUrl}/annonces` : null;
  const body = neutralizeMentions(input.content);
  const tooLong = [...body].length > EMBED_LIMITS.description;
  const description = tooLong ? `${truncate(body, EMBED_LIMITS.description)}\n\n**Suite de l'annonce sur le site.**` : body;
  const embed: Record<string, unknown> = {
    title: truncate(neutralizeMentions(input.title), EMBED_LIMITS.title),
    description,
    color: colorOf(input.importance, input.primaryColor),
    author: { name: truncate(neutralizeMentions(`${input.siteName} · ${IMPORTANCE_LABEL[input.importance]}`), EMBED_LIMITS.authorName) },
    footer: { text: truncate(neutralizeMentions(`Publié par ${input.author}`), EMBED_LIMITS.footer) },
    timestamp: input.publishAt.toISOString(),
  };
  if (link) {
    embed.url = link;
    embed.fields = [{ name: 'Site du clan', value: `[Ouvrir les annonces](${link})`, inline: false }];
  }
  const thumb = iconThumbnail(input.siteUrl, MESSAGE_ICON.announcement);
  if (thumb) embed.thumbnail = thumb;
  const roles = input.mentionRoleId ? [input.mentionRoleId] : [];
  return {
    ...(input.mentionRoleId ? { content: `<@&${input.mentionRoleId}>` } : {}),
    embeds: [embed],
    allowed_mentions: { parse: [], roles },
  };
}
