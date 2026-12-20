import { EMBED_LIMITS, neutralizeMentions } from '../announcements/discord-embed';
import { MESSAGE_ICON, bannerImage, iconThumbnail } from '../discord/icon-thumb';
import type { DiscordMessageBody } from '../discord/types';
import { eventButtonId, escapeMarkdown, neutralizeLinks } from '../events/embed';
import type { EventCounts, EventPhase } from '../events/service';
import { REGION_LABELS, SERVER_UNKNOWN_LABEL, type WipeRegion } from './constants';

const unix = (d: Date) => Math.floor(d.getTime() / 1000);
const clip = (t: string, max: number) => ([...t].length <= max ? t : `${[...t].slice(0, max - 1).join('')}…`);

export interface WipeMessageInput {
  id: string;
  startsAt: Date;
  serverName: string | null;
  region: WipeRegion;
  message: string;
  organizerName: string;
  phase: EventPhase;
  counts: EventCounts;
  siteName: string;
  primaryColor: string;
  siteUrl: string | null;
  /** Rôle à notifier : mentionné UNIQUEMENT à la création du message (une modification ne relance pas la notification). */
  mentionRoleId: string | null;
  firstPublication: boolean;
}

/** Message Discord du départ collectif : date, serveur (« À déterminer » tant qu'inconnu), décompte dynamique, réponses. */
export function buildWipeMessage(i: WipeMessageInput): DiscordMessageBody {
  const open = i.phase === 'upcoming';
  const cancelled = i.phase === 'cancelled';
  const color = cancelled ? 0x7f8c8d : /^#[0-9a-fA-F]{6}$/.test(i.primaryColor) ? parseInt(i.primaryColor.slice(1), 16) : 0xc0392b;
  const server = i.serverName ? escapeMarkdown(i.serverName) : SERVER_UNKNOWN_LABEL;
  const fields = [
    { name: 'Date et heure', value: `<t:${unix(i.startsAt)}:F>`, inline: false },
    {
      name: open ? 'Départ' : 'Statut',
      value: open ? `<t:${unix(i.startsAt)}:R>` : cancelled ? 'Annulé' : i.phase === 'started' ? 'En cours' : 'Terminé',
      inline: true,
    },
    { name: 'Serveur', value: clip(server, 100), inline: true },
    { name: 'Région', value: REGION_LABELS[i.region], inline: true },
    { name: 'Organisateur', value: clip(escapeMarkdown(i.organizerName), 100), inline: true },
    {
      name: 'Participants',
      value: `✅ Présents **${i.counts.present}** · ❔ Incertains **${i.counts.maybe}** · ❌ Absents **${i.counts.absent}**`,
      inline: false,
    },
  ];
  const link = i.siteUrl ? `${i.siteUrl}/operations` : null;
  const embed: Record<string, unknown> = {
    title: clip(`${cancelled ? '[Annulé] ' : ''}Départ collectif — Wipe`, EMBED_LIMITS.title),
    description: clip(i.message ? neutralizeLinks(i.message) : 'Le clan prépare son prochain départ sur ROB RUN.', 1800),
    color,
    author: { name: clip(neutralizeMentions(`${i.siteName} · Planification`), 256) },
    fields,
    footer: {
      text: open
        ? 'Répondez avec les boutons ci-dessous. Ceci est une planification : aucun Wipe n’est lancé et les finances ne changent pas.'
        : 'Les réponses sont closes.',
    },
    timestamp: i.startsAt.toISOString(),
  };
  if (link) embed.url = link;
  const thumb = iconThumbnail(i.siteUrl, MESSAGE_ICON.departure);
  if (thumb) embed.thumbnail = thumb;
  const banner = bannerImage(i.siteUrl, 'depart');
  if (banner) embed.image = banner;
  const buttons: unknown[] = open
    ? [
        { type: 2, style: 3, label: 'Présent', custom_id: eventButtonId(i.id, 'p') },
        { type: 2, style: 4, label: 'Absent', custom_id: eventButtonId(i.id, 'a') },
        { type: 2, style: 2, label: 'Incertain', custom_id: eventButtonId(i.id, 'm') },
        { type: 2, style: 2, label: 'Qui vient ?', custom_id: eventButtonId(i.id, 'l') },
      ]
    : [];
  if (link) buttons.push({ type: 2, style: 5, label: 'Ouvrir sur le site', url: link });
  const role = open && i.firstPublication && i.mentionRoleId && /^\d{17,20}$/.test(i.mentionRoleId) ? i.mentionRoleId : null;
  return {
    content: role ? `<@&${role}>` : '',
    embeds: [embed],
    allowed_mentions: { parse: [], roles: role ? [role] : [] },
    components: buttons.length ? [{ type: 1, components: buttons }] : [],
  };
}
