import type { PrismaClient } from '@robrun/db';
import { loadChannelContext } from '../announcements/discord-sync';
import { computeChannelPermissions } from '../announcements/discord-permissions';
import { DiscordApiError, DiscordUnavailableError, type DiscordClient } from '../discord/client';
import { buildCenterMessage, composeSchema, pollBody, pollSchema } from '../discord-center/compose';
import { DP, has } from '../discord-center/perms';
import type { AutomationError } from './constants';
import { classifyDiscordFailure } from './diagnostic';

/** Clé du moteur SMART AUTOMATION réservée aux annonces programmées du DISCORD CONTROL CENTER (aucun second planificateur). */
export const CENTER_ANNOUNCEMENT_KEY = 'center_announcement';
export const centerRunKey = (announcementId: string) => `${CENTER_ANNOUNCEMENT_KEY}:${announcementId}`;
export const announcementIdOfRunKey = (runKey: string): string | null =>
  runKey.startsWith(`${CENTER_ANNOUNCEMENT_KEY}:`) ? runKey.slice(CENTER_ANNOUNCEMENT_KEY.length + 1) : null;

export type CenterPublishResult =
  | { status: 'SENT'; messageId: string; summary: Record<string, string | number | boolean> }
  | { status: 'FAILED' | 'SKIPPED'; code: AutomationError; summary?: Record<string, string | number | boolean> }
  | { status: 'RETRY' };

interface Env {
  prisma: PrismaClient;
  discord: DiscordClient;
  guildId: string;
  now: () => Date;
}

/**
 * Publie UNE annonce programmée, exécutée par la file de SMART AUTOMATION (la ligne `AutomationRun` donne le verrou, les reprises et
 * le nonce). Tout est relu MAINTENANT : l'annonce n'est pas annulée, le module est activé, le salon n'est pas exclu, le bot a les droits,
 * les mentions collectives avaient été confirmées. Le passage SCHEDULED → PUBLISHING est conditionnel : une annulation concurrente
 * gagne toujours AVANT, jamais après le début de l'envoi (pas de double publication ni de publication d'une annonce annulée).
 */
export async function publishCenterAnnouncement(env: Env, run: { runKey: string; nonce: string }): Promise<CenterPublishResult> {
  const id = announcementIdOfRunKey(run.runKey);
  const row = id ? await env.prisma.discordScheduledAnnouncement.findUnique({ where: { id } }) : null;
  if (!row) return { status: 'FAILED', code: 'unknown' };
  if (row.status === 'CANCELLED') return { status: 'SKIPPED', code: 'cancelled' };
  if (row.status === 'PUBLISHED') return { status: 'SKIPPED', code: 'disabled' };
  if (row.status === 'FAILED') return { status: 'SKIPPED', code: 'unknown' };
  const fail = async (code: AutomationError, status: 'FAILED' | 'SKIPPED' = 'FAILED'): Promise<CenterPublishResult> => {
    await env.prisma.discordScheduledAnnouncement.updateMany({
      where: { id: row.id, status: { in: ['SCHEDULED', 'PUBLISHING'] } },
      data: { status: 'FAILED', errorCode: code, updatedAt: env.now() },
    });
    return { status, code };
  };

  const settings = await env.prisma.discordCenterSettings.findUnique({ where: { id: 'center' } });
  if (!settings?.readEnabled || !settings.sendEnabled || settings.blockedChannelIds.includes(row.channelId)) return fail('center_disabled');

  const parsed = composeSchema.safeParse(row.compose);
  if (!parsed.success) return fail('unknown');
  const poll = row.poll ? pollSchema.safeParse(row.poll) : null;
  if (poll && !poll.success) return fail('unknown');

  const ctx = await loadChannelContext(env.discord, env.guildId);
  const channel = ctx.channels.find((c) => c.id === row.channelId);
  if (!channel) return fail('channel_not_found');
  const botPerms = computeChannelPermissions(ctx.perm, channel, { id: ctx.botId, roleIds: ctx.botRoleIds });
  if (!has(botPerms, DP.VIEW_CHANNEL) || !has(botPerms, DP.SEND_MESSAGES)) return fail('missing_permissions');
  const emojis = await env.discord.listGuildEmojis(env.guildId);
  const built = buildCenterMessage(
    { ...parsed.data, replyToId: null },
    {
      guildId: env.guildId,
      roles: ctx.perm.roles,
      botRoleIds: ctx.botRoleIds,
      botPerms: has(botPerms, DP.MENTION_EVERYONE) ? (1n << 17n) | (1n << 18n) : 0n,
      emojis,
    },
  );
  if (!built.ok) return fail('rejected');
  // Mention collective : confirmée par un administrateur LORS DE LA PROGRAMMATION, sinon rien n'est publié.
  if (built.collective.length > 0 && !row.collectiveMention) return fail('collective_not_confirmed');
  if (built.body.embeds.length > 0 && !has(botPerms, DP.EMBED_LINKS)) return fail('missing_permissions');
  if (!built.hasContent && !poll) return fail('rejected');

  // Prise de l'annonce : à partir d'ici elle n'est plus annulable ; un plantage laisse PUBLISHING et la relance reprend ici.
  const claim = await env.prisma.discordScheduledAnnouncement.updateMany({
    where: { id: row.id, status: { in: ['SCHEDULED', 'PUBLISHING'] } },
    data: { status: 'PUBLISHING', updatedAt: env.now() },
  });
  if (claim.count !== 1) return { status: 'SKIPPED', code: 'cancelled' };

  const body = poll?.success ? { ...built.body, poll: pollBody(poll.data) } : built.body;
  try {
    // `nonce` + `enforce_nonce` : une relance après coupure ne crée jamais un second message chez Discord.
    const sent = await env.discord.createMessage(row.channelId, body, run.nonce);
    await env.prisma.discordScheduledAnnouncement.updateMany({
      where: { id: row.id, status: 'PUBLISHING' },
      data: { status: 'PUBLISHED', messageId: sent.id, publishedAt: env.now(), errorCode: null, updatedAt: env.now() },
    });
    return { status: 'SENT', messageId: sent.id, summary: { channelId: row.channelId, kind: 'center_announcement' } };
  } catch (error) {
    if (error instanceof DiscordUnavailableError) return { status: 'RETRY' };
    if (error instanceof DiscordApiError) {
      const f = classifyDiscordFailure(error, 'publish');
      return fail(f?.code ?? 'rejected');
    }
    throw error;
  }
}
