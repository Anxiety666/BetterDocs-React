import { z } from 'zod';
import type { DiscordMessageBody, DiscordPollBody, DiscordRoleData } from '../discord/types';
import { DISCORD_LIMITS } from '../discord/message-limits';
import { isSnowflake } from '../discord/snowflake';
import { DP, has } from './perms';

/** Phrase à recopier pour envoyer une mention collective (@everyone, @here, rôle). */
export const COLLECTIVE_CONFIRMATION = 'CONFIRMER MENTION COLLECTIVE';
export const MAX_EMBEDS = 3;

const https = z
  .string()
  .max(1000)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === 'https:' && !u.username && !u.password;
    } catch {
      return false;
    }
  }, 'Adresse https attendue');

const embedSchema = z.object({
  title: z.string().max(DISCORD_LIMITS.title).optional(),
  description: z.string().max(DISCORD_LIMITS.description).optional(),
  url: https.optional(),
  /** Couleur #rrggbb. */
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  authorName: z.string().max(DISCORD_LIMITS.authorName).optional(),
  footer: z.string().max(DISCORD_LIMITS.footerText).optional(),
  imageUrl: https.optional(),
  thumbnailUrl: https.optional(),
  fields: z
    .array(
      z.object({
        name: z.string().min(1).max(DISCORD_LIMITS.fieldName),
        value: z.string().min(1).max(DISCORD_LIMITS.fieldValue),
        inline: z.boolean().default(false),
      }),
    )
    .max(DISCORD_LIMITS.fields)
    .default([]),
});

export const composeSchema = z.object({
  content: z.string().max(DISCORD_LIMITS.content).default(''),
  embeds: z.array(embedSchema).max(MAX_EMBEDS).default([]),
  replyToId: z.string().nullable().default(null),
  roleIds: z.array(z.string()).max(10).default([]),
  userIds: z.array(z.string()).max(10).default([]),
  everyone: z.boolean().default(false),
  /** Atelier SMART : un modèle enregistré dont bannière, vignette et boutons sont appliqués au premier embed. */
  workshopTemplateId: z.string().max(60).nullable().default(null),
});
export type ComposeInput = z.infer<typeof composeSchema>;

/** Sondage Discord natif : 2 à 10 réponses de 55 caractères, durée de 1 h à 32 jours (768 h). */
export const pollSchema = z.object({
  question: z.string().trim().min(1).max(300),
  answers: z.array(z.string().trim().min(1).max(55)).min(2).max(10),
  durationHours: z.number().int().min(1).max(768).default(24),
  multiselect: z.boolean().default(false),
});
export type PollInput = z.infer<typeof pollSchema>;

/** Corps `poll` de l'API Discord (textes nettoyés : jamais de caractères invisibles ni de mention déguisée). */
export function pollBody(p: PollInput): DiscordPollBody {
  return {
    question: { text: cleanMessageText(p.question).slice(0, 300) },
    answers: p.answers.map((a) => ({ poll_media: { text: cleanMessageText(a).slice(0, 55) } })),
    duration: p.durationHours,
    allow_multiselect: p.multiselect,
    layout_type: 1,
  };
}
export type ComposeEmbed = z.infer<typeof embedSchema>;

/** Caractères invisibles ou de direction (usurpation, contournement de @everyone) : retirés avant toute analyse. */
export const cleanMessageText = (s: string): string =>
  s.replace(/(?!\n)\p{Cc}|[\u200b-\u200f\u202a-\u202e\u2066-\u2069\u2060\ufeff]/gu, '');

export interface GuildEmoji {
  id: string;
  name: string;
  animated: boolean;
  available: boolean;
  roles: string[];
}

export interface ComposeContext {
  guildId: string;
  roles: readonly DiscordRoleData[];
  botRoleIds: readonly string[];
  botPerms: bigint;
  emojis: readonly GuildEmoji[];
}

export type ComposeResult =
  | {
      ok: true;
      body: DiscordMessageBody;
      /** Mentions qui exigent la confirmation explicite. */
      collective: string[];
      issues: string[];
      hasContent: boolean;
    }
  | { ok: false; code: string; message: string };

const fail = (code: string, message: string): ComposeResult => ({ ok: false, code, message });

/** Textes de tout le message, pour l'analyse des mentions. */
function allText(c: ComposeInput): string {
  return [
    c.content,
    ...c.embeds.flatMap((e) => [
      e.title ?? '',
      e.description ?? '',
      e.authorName ?? '',
      e.footer ?? '',
      ...e.fields.flatMap((f) => [f.name, f.value]),
    ]),
  ].join('\n');
}

/**
 * Valide un message à envoyer et construit le corps Discord. Aucune mention n'est possible hors `allowed_mentions` : @everyone/@here
 * seulement si demandé ET confirmé par l'appelant (la confirmation est contrôlée à part), rôles et membres seulement ceux listés.
 */
export function buildCenterMessage(input: ComposeInput, ctx: ComposeContext): ComposeResult {
  const c: ComposeInput = {
    ...input,
    content: cleanMessageText(input.content).trim(),
    embeds: input.embeds.map((e) => ({
      ...e,
      ...(e.title ? { title: cleanMessageText(e.title) } : {}),
      ...(e.description ? { description: cleanMessageText(e.description) } : {}),
      ...(e.footer ? { footer: cleanMessageText(e.footer) } : {}),
      ...(e.authorName ? { authorName: cleanMessageText(e.authorName) } : {}),
      fields: e.fields.map((f) => ({ ...f, name: cleanMessageText(f.name), value: cleanMessageText(f.value) })),
    })),
  };
  if (c.replyToId !== null && !isSnowflake(c.replyToId)) return fail('reponse_invalide', 'Identifiant du message cité invalide.');
  for (const id of [...c.roleIds, ...c.userIds]) if (!isSnowflake(id)) return fail('mention_invalide', 'Identifiant de mention invalide.');

  let total = 0;
  for (const e of c.embeds) {
    total += Array.from((e.title ?? '') + (e.description ?? '') + (e.footer ?? '') + (e.authorName ?? '')).length;
    for (const f of e.fields) total += Array.from(f.name + f.value).length;
  }
  if (total > DISCORD_LIMITS.embedTotal)
    return fail('embed_trop_long', `Les embeds dépassent ${DISCORD_LIMITS.embedTotal} caractères au total.`);

  const text = allText(c);
  const collective: string[] = [];
  const issues: string[] = [];
  const textHasEveryone = /@(everyone|here)\b/i.test(text);
  if (textHasEveryone && !c.everyone)
    return fail(
      'mention_collective_non_declaree',
      'Le texte contient @everyone ou @here : activez la mention collective et confirmez-la, ou retirez-la.',
    );
  if (c.everyone) {
    if (!textHasEveryone)
      issues.push('« Mention collective » est cochée mais le texte ne contient ni @everyone ni @here : aucune mention ne sera envoyée.');
    else {
      collective.push('@everyone / @here');
      if (!has(ctx.botPerms, DP.MENTION_EVERYONE))
        return fail(
          'bot_sans_mention_collective',
          'Le bot n’a pas le droit « Mentionner @everyone, @here et tous les rôles » dans ce salon.',
        );
    }
  }

  // Rôles : seuls ceux listés ET cités dans le texte pingent ; un rôle non mentionnable exige le droit du bot.
  const roleById = new Map(ctx.roles.map((r) => [r.id, r]));
  const citedRoles = new Set([...text.matchAll(/<@&(\d{17,20})>/g)].map((m) => m[1]!));
  const roles: string[] = [];
  for (const id of c.roleIds) {
    const role = roleById.get(id);
    if (!role || id === ctx.guildId) return fail('role_inconnu', 'Un rôle mentionné n’existe pas sur le serveur.');
    if (!role.mentionable && !has(ctx.botPerms, DP.MENTION_EVERYONE))
      return fail('role_non_mentionnable', `Le rôle « ${role.name} » n’est pas mentionnable et le bot n’a pas le droit de le mentionner.`);
    if (!citedRoles.has(id)) {
      issues.push(`Le rôle « ${role.name} » est listé mais absent du texte : il ne sera pas mentionné.`);
      continue;
    }
    roles.push(id);
    collective.push(`rôle @${role.name}`);
  }
  for (const id of citedRoles)
    if (!c.roleIds.includes(id) && !(id === ctx.guildId))
      issues.push('Un rôle est cité dans le texte sans être déclaré : il s’affichera sans notification.');
  if (citedRoles.has(ctx.guildId))
    issues.push('La mention du rôle @everyone passe par « mention collective » : elle ne notifie personne ici.');

  const citedUsers = new Set([...text.matchAll(/<@!?(\d{17,20})>/g)].map((m) => m[1]!));
  const users = c.userIds.filter((id) => citedUsers.has(id));
  if (users.length < c.userIds.length) issues.push('Un membre listé est absent du texte : il ne sera pas mentionné.');

  // Émojis personnalisés : ceux du serveur, disponibles et permis au bot ; un émoji d'un autre serveur exige « Utiliser des émojis externes ».
  const own = new Map(ctx.emojis.map((e) => [e.id, e]));
  for (const m of text.matchAll(/<a?:[A-Za-z0-9_]{2,32}:(\d{17,20})>/g)) {
    const e = own.get(m[1]!);
    if (e) {
      if (!e.available || (e.roles.length > 0 && !e.roles.some((r) => ctx.botRoleIds.includes(r))))
        return fail('emoji_non_autorise', 'Un émoji personnalisé n’est pas utilisable par le bot (indisponible ou réservé à un rôle).');
    } else if (!has(ctx.botPerms, DP.USE_EXTERNAL_EMOJIS))
      return fail(
        'emoji_non_autorise',
        'Un émoji personnalisé n’appartient pas à ce serveur et le bot ne peut pas utiliser d’émojis externes.',
      );
  }

  const embeds = c.embeds.map((e) => {
    const out: Record<string, unknown> = {};
    if (e.title) out.title = e.title;
    if (e.description) out.description = e.description;
    if (e.url) out.url = e.url;
    if (e.color) out.color = parseInt(e.color.slice(1), 16);
    if (e.authorName) out.author = { name: e.authorName };
    if (e.footer) out.footer = { text: e.footer };
    if (e.imageUrl) out.image = { url: e.imageUrl };
    if (e.thumbnailUrl) out.thumbnail = { url: e.thumbnailUrl };
    if (e.fields.length) out.fields = e.fields;
    return out;
  });
  const emptyEmbed = embeds.some((e) => Object.keys(e).length === 0);
  if (emptyEmbed) return fail('embed_vide', 'Un embed est vide.');

  const body: DiscordMessageBody = {
    ...(c.content ? { content: c.content } : {}),
    embeds,
    allowed_mentions: {
      parse: c.everyone && textHasEveryone ? ['everyone'] : [],
      roles,
      users,
      replied_user: false,
    },
    ...(c.replyToId ? { message_reference: { message_id: c.replyToId, fail_if_not_exists: false as const } } : {}),
  };
  return { ok: true, body, collective, issues, hasContent: Boolean(c.content) || embeds.length > 0 };
}
