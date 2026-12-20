import { EMBED_LIMITS, neutralizeMentions } from '../announcements/discord-embed';
import { MESSAGE_ICON, bannerImage, iconThumbnail } from '../discord/icon-thumb';
import type { DiscordMessageBody } from '../discord/types';
import type { EventCounts, EventPhase } from './service';

/**
 * Messages Discord des opérations. Les dates utilisent les horodatages Discord (`<t:…>`) : chacun voit l'heure dans SON fuseau, avec
 * décompte automatique — rien à recalculer lors du passage heure d'été/hiver. Aucun texte saisi n'est interprété (mentions neutralisées).
 */
/**
 * Texte libre rédigé par un organisateur (description, objectif, titre) : le gras/italique restent permis, mais les liens
 * masqués `[texte](url)` sont neutralisés (la destination réelle ne doit jamais être cachée) ; une URL nue reste visible telle quelle.
 */
export function neutralizeLinks(text: string): string {
  return neutralizeMentions(text).replace(/[[\]]/g, (c) => `\\${c}`);
}

/** Neutralise le Markdown (liens masqués, gras, citations…) dans un texte libre affiché tel quel : noms de membres, titres. */
export function escapeMarkdown(text: string): string {
  return neutralizeMentions(text).replace(/[\\*_~`|>[\]()#<]/g, (c) => `\\${c}`);
}

export const EVENT_BUTTON_PREFIX = 'ev';
export const EVENT_ACTIONS = { p: 'PRESENT', m: 'MAYBE', a: 'ABSENT', l: 'LIST', b: 'BRIEFING' } as const;
export type EventButtonAction = keyof typeof EVENT_ACTIONS;

export const eventButtonId = (eventId: string, action: EventButtonAction) => `${EVENT_BUTTON_PREFIX}:${eventId}:${action}`;

export function parseEventButton(customId: string): { eventId: string; action: EventButtonAction } | null {
  const [prefix, eventId, action, extra] = customId.split(':');
  if (prefix !== EVENT_BUTTON_PREFIX || extra !== undefined || !eventId || !/^[a-z0-9]{20,32}$/.test(eventId)) return null;
  if (action !== 'p' && action !== 'm' && action !== 'a' && action !== 'l' && action !== 'b') return null;
  return { eventId, action };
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

const unix = (d: Date) => Math.floor(d.getTime() / 1000);

export interface EventMessageInput {
  id: string;
  title: string;
  description: string;
  objective: string;
  startsAt: Date;
  durationMinutes: number | null;
  capacity: number | null;
  organizerName: string;
  phase: EventPhase;
  counts: EventCounts;
  restricted: boolean;
  siteName: string;
  primaryColor: string;
  siteUrl: string | null;
  /** Plan COMMAND CENTER (facultatif) : l'annonce reste identique sans lui. */
  plan?: EventPlanSummary | null;
}

/** Résumé public du plan d'une opération pour l'annonce Discord : jamais de budget, d'équipement ni de nom de participant. */
export interface EventPlanSummary {
  difficultyLabel: string;
  lifecycle: 'DRAFT' | 'PLANNED' | 'REGISTRATION' | 'READY' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED';
  mainObjective: string | null;
  leaderName: string | null;
  minParticipants: number | null;
  hasBriefing: boolean;
}

const LIFECYCLE_REGISTRATION: Record<EventPlanSummary['lifecycle'], string> = {
  DRAFT: 'Brouillon',
  PLANNED: 'Pas encore ouvertes',
  REGISTRATION: 'Inscriptions ouvertes',
  READY: 'Équipe prête',
  IN_PROGRESS: 'Opération en cours',
  DONE: 'Terminée',
  CANCELLED: 'Annulée',
};

const PHASE_LABEL: Record<EventPhase, string> = {
  upcoming: 'Opération',
  started: 'Opération en cours',
  past: 'Opération terminée',
  cancelled: 'Opération annulée',
};

export function buildEventMessage(i: EventMessageInput): DiscordMessageBody {
  const open = i.phase === 'upcoming';
  /** Opération préparée avec le COMMAND CENTER : les boutons de réponse n'apparaissent que lorsque les inscriptions sont ouvertes. */
  const canRespond = open && (!i.plan || i.plan.lifecycle === 'REGISTRATION' || i.plan.lifecycle === 'READY');
  const color =
    i.phase === 'cancelled' ? 0x7f8c8d : /^#[0-9a-fA-F]{6}$/.test(i.primaryColor) ? parseInt(i.primaryColor.slice(1), 16) : 0xc0392b;
  const title = `${i.phase === 'cancelled' ? '[Annulée] ' : ''}${neutralizeLinks(i.title)}`;
  const when = `<t:${unix(i.startsAt)}:F>${open ? ` — <t:${unix(i.startsAt)}:R>` : ''}`;
  const places =
    i.capacity === null
      ? `${i.counts.present} présent${i.counts.present > 1 ? 's' : ''} (places illimitées)`
      : `${'▰'.repeat(Math.min(10, Math.round((i.counts.present / Math.max(1, i.capacity)) * 10)))}${'▱'.repeat(10 - Math.min(10, Math.round((i.counts.present / Math.max(1, i.capacity)) * 10)))} **${i.counts.present} / ${i.capacity}**${i.counts.present >= i.capacity ? ' — complet' : ''}`;
  const fields: { name: string; value: string; inline: boolean }[] = [
    { name: 'Début', value: when, inline: false },
    ...(i.durationMinutes ? [{ name: 'Durée', value: formatDuration(i.durationMinutes), inline: true }] : []),
    { name: 'Organisateur', value: truncate(escapeMarkdown(i.organizerName), 100), inline: true },
    ...(i.plan?.leaderName ? [{ name: 'Chef d’opération', value: truncate(escapeMarkdown(i.plan.leaderName), 100), inline: true }] : []),
    ...(i.plan
      ? [
          { name: 'Difficulté', value: i.plan.difficultyLabel, inline: true },
          {
            name: 'Inscriptions',
            value: `${LIFECYCLE_REGISTRATION[i.plan.lifecycle]}${i.plan.minParticipants ? ` · minimum ${i.plan.minParticipants}` : ''}`,
            inline: true,
          },
        ]
      : []),
    ...(i.plan?.mainObjective
      ? [{ name: 'Objectif principal', value: truncate(neutralizeLinks(i.plan.mainObjective), 300), inline: false }]
      : []),
    ...(i.objective ? [{ name: 'Objectif', value: truncate(neutralizeLinks(i.objective), 400), inline: false }] : []),
    { name: 'Places', value: places, inline: true },
    {
      name: 'Réponses',
      value: `✅ Présents **${i.counts.present}** · ❔ Incertains **${i.counts.maybe}** · ❌ Absents **${i.counts.absent}**`,
      inline: false,
    },
  ];
  const link = i.siteUrl ? (i.plan ? `${i.siteUrl}/commandement/operations/${i.id}` : `${i.siteUrl}/operations`) : null;
  const embed: Record<string, unknown> = {
    title: truncate(title, EMBED_LIMITS.title),
    description: truncate(neutralizeLinks(i.description), 1800),
    color,
    author: { name: truncate(neutralizeMentions(`${i.siteName} · ${PHASE_LABEL[i.phase]}${i.restricted ? ' (réservée)' : ''}`), 256) },
    fields,
    footer: {
      text: !open
        ? 'Les réponses sont closes.'
        : canRespond
          ? 'Répondez avec les boutons ci-dessous ; vous pouvez changer d’avis avant le début.'
          : 'Les inscriptions ne sont pas ouvertes pour le moment.',
    },
    timestamp: i.startsAt.toISOString(),
  };
  if (link) embed.url = link;
  const thumb = iconThumbnail(i.siteUrl, MESSAGE_ICON.event);
  if (thumb) embed.thumbnail = thumb;
  const banner = bannerImage(i.siteUrl, 'operation');
  if (banner) embed.image = banner;
  const buttons: unknown[] = open
    ? [
        ...(canRespond
          ? [
              { type: 2, style: 3, label: 'Présent', custom_id: eventButtonId(i.id, 'p') },
              { type: 2, style: 2, label: 'Incertain', custom_id: eventButtonId(i.id, 'm') },
              { type: 2, style: 4, label: 'Absent', custom_id: eventButtonId(i.id, 'a') },
            ]
          : []),
        { type: 2, style: 2, label: 'Qui vient ?', custom_id: eventButtonId(i.id, 'l') },
        ...(i.plan?.hasBriefing ? [{ type: 2, style: 1, label: 'Briefing', custom_id: eventButtonId(i.id, 'b') }] : []),
      ]
    : [];
  if (link) buttons.push({ type: 2, style: 5, label: 'Ouvrir sur le site', url: link });
  return {
    content: '',
    embeds: [embed],
    allowed_mentions: { parse: [], roles: [] },
    components: buttons.length ? [{ type: 1, components: buttons }] : [],
  };
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h${m ? ` ${String(m).padStart(2, '0')}` : ''}` : `${m} min`;
}

export interface EventNoticeInput {
  title: string;
  kind: 'CHANGED' | 'CANCELLED';
  startsAt: Date;
  previousStartsAt: Date | null;
  capacity: number | null;
  previousCapacity: number | null;
  changed: string[];
  durationMinutes: number | null;
  /** Identifiants Discord à notifier (membres ayant répondu « présent » ou « incertain »), déjà bornés. */
  userIds: string[];
  link: string | null;
}

/** Avis d'une modification importante ou d'une annulation. Mentionne EXPLICITEMENT les participants concernés, jamais @everyone/@here. */
export function buildEventNotice(i: EventNoticeInput): DiscordMessageBody {
  const mentions = i.userIds.map((id) => `<@${id}>`).join(' ');
  const lines: string[] = [];
  if (i.kind === 'CANCELLED') {
    lines.push(`**Opération annulée : ${escapeMarkdown(i.title)}**`);
    if (i.previousStartsAt) lines.push(`Elle devait avoir lieu <t:${unix(i.previousStartsAt)}:F>.`);
  } else {
    lines.push(`**Opération modifiée : ${escapeMarkdown(i.title)}**`);
    if (i.changed.includes('startsAt'))
      lines.push(
        `Nouveau début : <t:${unix(i.startsAt)}:F> (<t:${unix(i.startsAt)}:R>)${i.previousStartsAt ? `, au lieu de <t:${unix(i.previousStartsAt)}:F>` : ''}.`,
      );
    if (i.changed.includes('durationMinutes'))
      lines.push(i.durationMinutes ? `Nouvelle durée : ${formatDuration(i.durationMinutes)}.` : 'La durée n’est plus précisée.');
    if (i.changed.includes('capacity'))
      lines.push(
        i.capacity === null
          ? 'Les places ne sont plus limitées.'
          : `Nombre de places : ${i.capacity}${i.previousCapacity !== null ? ` (avant : ${i.previousCapacity})` : ''}.`,
      );
    lines.push('Vérifiez que votre réponse est toujours valable : vous pouvez la modifier avec les boutons du message de l’opération.');
  }
  if (i.link) lines.push(`${i.link}`);
  return {
    content: truncate([mentions, ...lines].filter(Boolean).join('\n'), 1900),
    embeds: [],
    allowed_mentions: { parse: [], roles: [], users: i.userIds },
  };
}

export interface EventReminderInput {
  title: string;
  startsAt: Date;
  userIds: string[];
  link: string | null;
  /** Rappel « au moment du départ » : formulation au présent. */
  atStart?: boolean;
}

export function buildEventReminder(i: EventReminderInput): DiscordMessageBody {
  const mentions = i.userIds.map((id) => `<@${id}>`).join(' ');
  const text = [
    mentions,
    i.atStart
      ? `**C’est l’heure : ${escapeMarkdown(i.title)}** — départ prévu <t:${unix(i.startsAt)}:F>.`
      : `**Rappel : ${escapeMarkdown(i.title)}** commence <t:${unix(i.startsAt)}:R> (<t:${unix(i.startsAt)}:F>).`,
    ...(i.link ? [i.link] : []),
  ]
    .filter(Boolean)
    .join('\n');
  return { content: truncate(text, 1900), embeds: [], allowed_mentions: { parse: [], roles: [], users: i.userIds } };
}
