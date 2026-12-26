import { randomUUID } from 'node:crypto';
import { writeAudit } from '../audit';
import { jumpUrl } from '../discord/message-data';
import { avatarUrl, isSnowflake } from '../discord/snowflake';
import type { DiscordMessageData } from '../discord/types';
import type { ReactionEmoji } from '../discord/client';
import {
  discordFailure,
  failure,
  failureCode,
  resolveTarget,
  buildViewer,
  type CenterActor,
  type CenterDeps,
  type CenterFailure,
} from './context';

type Result<T> = ({ ok: true } & T) | CenterFailure;

const actorAudit = (a: CenterActor) => ({ actorDiscordId: a.discordId, actorName: a.username, ip: a.ip ?? null });

async function guarded<T>(fn: () => Promise<Result<T>>): Promise<Result<T>> {
  try {
    return await fn();
  } catch (e) {
    return discordFailure(e);
  }
}

// ---------------------------------------------------------------------------------------------------------------- réactions

/** Un émoji Unicode : un seul « graphème » pictographique (jamais un texte libre transmis à Discord). */
const UNICODE_EMOJI =
  /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3)(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*$/u;

export type EmojiInput = { unicode: string } | { emojiId: string };

export interface ActionOutcome {
  entryId: string;
  messageId: string;
}

async function journalAction(
  deps: CenterDeps,
  actor: CenterActor,
  action: 'REACT' | 'UNREACT' | 'PIN' | 'UNPIN',
  channelId: string,
  messageId: string,
  run: () => Promise<void>,
): Promise<Result<{ outcome: ActionOutcome }>> {
  const row = await deps.prisma.$transaction(async (tx) => {
    const created = await tx.discordCenterMessage.create({
      data: { action, channelId, messageId, actorUserId: actor.userId, idempotencyKey: `act-${randomUUID()}` },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: `discord_center.message_${action.toLowerCase()}_requested`,
      ...actorAudit(actor),
      targetType: 'discord_message',
      targetId: messageId,
      details: { entryId: created.id, channelId },
    });
    return created;
  });
  try {
    await run();
    await deps.prisma.$transaction(async (tx) => {
      await tx.discordCenterMessage.update({ where: { id: row.id }, data: { status: 'SENT', updatedAt: deps.now() } });
      await writeAudit(tx, {
        category: 'SYSTEM',
        action: `discord_center.message_${action.toLowerCase()}_done`,
        ...actorAudit(actor),
        targetType: 'discord_message',
        targetId: messageId,
        details: { entryId: row.id },
      });
    });
    return { ok: true, outcome: { entryId: row.id, messageId } };
  } catch (e) {
    const code = failureCode(e);
    await deps.prisma.$transaction(async (tx) => {
      await tx.discordCenterMessage.update({ where: { id: row.id }, data: { status: 'FAILED', errorCode: code, updatedAt: deps.now() } });
      await writeAudit(tx, {
        category: 'SYSTEM',
        action: `discord_center.message_${action.toLowerCase()}_failed`,
        ...actorAudit(actor),
        targetType: 'discord_message',
        targetId: messageId,
        details: { entryId: row.id, code },
      });
    });
    return discordFailure(e);
  }
}

/**
 * Réaction DU BOT (jamais au nom d'un membre). Droit Discord « Ajouter des réactions » exigé du bot ET de l'administrateur ;
 * l'émoji personnalisé doit exister sur le serveur (le nom vient de Discord, jamais du navigateur).
 */
export function setReaction(
  deps: CenterDeps,
  actor: CenterActor,
  input: { channelId: string; messageId: string; emoji: EmojiInput; on: boolean },
): Promise<Result<{ outcome: ActionOutcome }>> {
  return guarded(async () => {
    if (!isSnowflake(input.channelId) || !isSnowflake(input.messageId))
      return failure(422, 'identifiant_invalide', 'Identifiant invalide.');
    const t = await resolveTarget(deps, actor, input.channelId, 'interact', { fresh: true });
    if (!t.ok) return t;
    if (!t.channel.access.you.react)
      return failure(403, 'droit_discord_manquant', 'Vous n’avez pas le droit d’ajouter des réactions dans ce salon sur Discord.');
    if (!t.channel.access.bot.react)
      return failure(403, 'bot_sans_droit', 'Le bot ne peut pas ajouter de réactions dans ce salon.', { missing: ['add_reactions'] });
    let emoji: ReactionEmoji;
    if ('emojiId' in input.emoji) {
      const found = t.viewer.snapshot.emojis.find((e) => e.id === (input.emoji as { emojiId: string }).emojiId);
      if (!found?.available) return failure(422, 'emoji_inconnu', 'Cet émoji n’existe pas (ou n’est plus disponible) sur le serveur.');
      if (found.roles.length > 0 && !found.roles.some((r) => t.viewer.snapshot.botRoleIds.includes(r)))
        return failure(422, 'emoji_reserve', 'Cet émoji est réservé à des rôles que le bot ne détient pas.');
      emoji = { name: found.name, id: found.id };
    } else {
      const u = input.emoji.unicode;
      if (u.length === 0 || u.length > 16 || !UNICODE_EMOJI.test(u)) return failure(422, 'emoji_invalide', 'Émoji invalide.');
      emoji = { name: u, id: null };
    }
    const msg = await deps.discord.getChannelMessage(input.channelId, input.messageId);
    if (!msg) return failure(404, 'message_introuvable', 'Le message n’existe plus.');
    return journalAction(deps, actor, input.on ? 'REACT' : 'UNREACT', input.channelId, input.messageId, () =>
      input.on
        ? deps.discord.addReaction(input.channelId, input.messageId, emoji)
        : deps.discord.removeOwnReaction(input.channelId, input.messageId, emoji),
    );
  });
}

// ---------------------------------------------------------------------------------------------------------------- épingles

export interface PinnedMessage {
  id: string;
  authorName: string;
  authorId: string;
  content: string;
  timestamp: string;
  jump: string;
}

export function listPinned(deps: CenterDeps, actor: CenterActor, channelId: string): Promise<Result<{ pins: PinnedMessage[] }>> {
  return guarded(async () => {
    if (!isSnowflake(channelId)) return failure(422, 'identifiant_invalide', 'Identifiant invalide.');
    const t = await resolveTarget(deps, actor, channelId, 'read');
    if (!t.ok) return t;
    const raw: DiscordMessageData[] = await deps.discord.listPins(channelId);
    return {
      ok: true,
      pins: raw.slice(0, 50).map((m) => ({
        id: m.id,
        authorId: m.author.id,
        authorName: m.author.displayName,
        content: m.content.slice(0, 600),
        timestamp: m.timestamp,
        jump: jumpUrl(deps.guildId, channelId, m.id),
      })),
    };
  });
}

/** Épingle ou désépingle un message. Droit Discord « Épingler des messages » exigé du bot ET de l'administrateur. */
export function setPinned(
  deps: CenterDeps,
  actor: CenterActor,
  input: { channelId: string; messageId: string; pinned: boolean },
): Promise<Result<{ outcome: ActionOutcome }>> {
  return guarded(async () => {
    if (!isSnowflake(input.channelId) || !isSnowflake(input.messageId))
      return failure(422, 'identifiant_invalide', 'Identifiant invalide.');
    const t = await resolveTarget(deps, actor, input.channelId, 'interact', { fresh: true });
    if (!t.ok) return t;
    if (!t.channel.access.you.pin)
      return failure(403, 'droit_discord_manquant', 'Vous n’avez pas le droit d’épingler des messages dans ce salon sur Discord.');
    if (!t.channel.access.bot.pin)
      return failure(403, 'bot_sans_droit', 'Le bot ne peut pas épingler de messages dans ce salon.', { missing: ['pin_messages'] });
    const msg = await deps.discord.getChannelMessage(input.channelId, input.messageId);
    if (!msg) return failure(404, 'message_introuvable', 'Le message n’existe plus.');
    const reason = `Via le site par ${actor.username}`;
    return journalAction(deps, actor, input.pinned ? 'PIN' : 'UNPIN', input.channelId, input.messageId, () =>
      input.pinned
        ? deps.discord.pinMessage(input.channelId, input.messageId, reason)
        : deps.discord.unpinMessage(input.channelId, input.messageId, reason),
    );
  });
}

// ---------------------------------------------------------------------------------------------------------------- profil de membre

export interface MemberPreview {
  id: string;
  username: string;
  displayName: string;
  bot: boolean;
  avatar: string;
  joinedAt: string | null;
  roles: { id: string; name: string; color: number }[];
  /** Exclusion temporaire en cours (information de modération accessible au bot). */
  timeoutUntil: string | null;
}

/**
 * Aperçu d'un membre à partir de ce que Discord expose au bot (pseudo, avatar, arrivée, rôles). Jamais d'adresse, de statut,
 * de message privé ni de donnée du site ; l'identifiant doit être celui d'un membre du serveur configuré.
 */
export function memberPreview(deps: CenterDeps, actor: CenterActor, userId: string): Promise<Result<{ member: MemberPreview }>> {
  return guarded(async () => {
    if (!isSnowflake(userId)) return failure(422, 'identifiant_invalide', 'Identifiant invalide.');
    const viewer = await buildViewer(deps, actor);
    if ('ok' in viewer) return viewer;
    if (!viewer.settings.readEnabled) return failure(409, 'module_desactive', 'La lecture des salons est désactivée.');
    const m = await deps.discord.getGuildMember(deps.guildId, userId);
    if (!m?.user) return failure(404, 'membre_introuvable', 'Ce membre n’est plus sur le serveur.');
    const byId = new Map(viewer.snapshot.roles.map((r) => [r.id, r]));
    const roles = m.roles
      .flatMap((id) => {
        const r = byId.get(id);
        return r && id !== deps.guildId ? [{ id, name: r.name.slice(0, 60), color: r.color, position: r.position }] : [];
      })
      .sort((a, b) => b.position - a.position)
      .slice(0, 20)
      .map(({ position: _p, ...rest }) => {
        void _p;
        return rest;
      });
    const until = m.communication_disabled_until && new Date(m.communication_disabled_until).getTime() > deps.now().getTime();
    return {
      ok: true,
      member: {
        id: m.user.id,
        username: m.user.username.slice(0, 40),
        displayName: (m.nick ?? m.user.global_name ?? m.user.username).slice(0, 40),
        bot: m.user.bot === true,
        avatar: avatarUrl(m.user.id, m.user.avatar, 128),
        joinedAt: m.joined_at ?? null,
        roles,
        timeoutUntil: until ? (m.communication_disabled_until ?? null) : null,
      },
    };
  });
}
