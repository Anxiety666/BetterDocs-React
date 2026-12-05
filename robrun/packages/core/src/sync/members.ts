import type { Db, PrismaClient, User } from '@robrun/db';
import { writeAudit } from '../audit';
import { DiscordApiError, DiscordUnavailableError, type DiscordClient } from '../discord/client';
import type { DiscordMember } from '../discord/types';

export interface MemberSnapshot {
  discordId: string;
  username: string;
  globalName?: string | null;
  avatar?: string | null;
  roleIds: string[];
}

export function snapshotFromMember(member: DiscordMember, fallbackId?: string): MemberSnapshot | null {
  const id = member.user?.id ?? fallbackId;
  if (!id || !member.user) return null;
  return {
    discordId: id,
    username: member.user.username,
    globalName: member.user.global_name ?? null,
    avatar: member.user.avatar ?? null,
    roleIds: member.roles,
  };
}

export interface ApplyOptions {
  guildId: string;
  now?: Date;
  /** N'écrase pas une vérification plus récente que cet instant (utilisé par la réconciliation face aux événements). */
  ifOlderThan?: Date;
  isLogin?: boolean;
}

/** Enregistre l'état vérifié d'un membre présent sur le serveur. @everyone (ID du serveur) est exclu des rôles. */
export async function applyMemberState(db: Db, snap: MemberSnapshot, opts: ApplyOptions): Promise<User | null> {
  const now = opts.now ?? new Date();
  const roleIds = [...new Set(snap.roleIds.filter((r) => r !== opts.guildId))];
  if (opts.ifOlderThan) {
    const current = await db.user.findUnique({ where: { discordId: snap.discordId }, select: { rolesVerifiedAt: true } });
    if (current?.rolesVerifiedAt && current.rolesVerifiedAt >= opts.ifOlderThan) return null;
  }
  const profile = { username: snap.username, globalName: snap.globalName ?? null, avatar: snap.avatar ?? null };
  return db.user.upsert({
    where: { discordId: snap.discordId },
    create: {
      discordId: snap.discordId,
      ...profile,
      inGuild: true,
      roleIds,
      rolesVerifiedAt: now,
      ...(opts.isLogin ? { firstLoginAt: now, lastLoginAt: now } : {}),
    },
    update: {
      ...profile,
      inGuild: true,
      roleIds,
      rolesVerifiedAt: now,
      ...(opts.isLogin ? { lastLoginAt: now } : {}),
    },
  });
}

/** Départ, exclusion ou bannissement : plus aucun droit, sessions révoquées. Idempotent. */
export async function markMemberLeft(prisma: PrismaClient, discordId: string, reason: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { discordId } });
    if (!user) return;
    await tx.session.deleteMany({ where: { userId: user.id } });
    if (user.inGuild || user.roleIds.length > 0) {
      await tx.user.update({ where: { id: user.id }, data: { inGuild: false, roleIds: [], rolesVerifiedAt: new Date() } });
      await writeAudit(tx, { category: 'SYNC', action: 'member.left', targetType: 'user', targetId: discordId, details: { reason } });
    }
  });
}

export type RefreshOutcome = { status: 'member'; user: User } | { status: 'left' } | { status: 'unavailable' };

/**
 * Vérification en direct auprès de Discord (jeton du bot). Tout échec => `unavailable` : l'appelant
 * ne doit alors accorder aucun privilège non vérifié.
 */
export async function refreshMemberFromDiscord(
  prisma: PrismaClient,
  client: DiscordClient,
  guildId: string,
  discordId: string,
  onError?: (err: unknown) => void,
): Promise<RefreshOutcome> {
  try {
    const member = await client.getGuildMember(guildId, discordId);
    if (member === null) {
      await markMemberLeft(prisma, discordId, 'absent_lors_de_la_verification');
      return { status: 'left' };
    }
    const snap = snapshotFromMember(member, discordId);
    if (!snap || snap.discordId !== discordId) return { status: 'unavailable' };
    const user = await applyMemberState(prisma, snap, { guildId });
    return user ? { status: 'member', user } : { status: 'unavailable' };
  } catch (err) {
    if (err instanceof DiscordUnavailableError || err instanceof DiscordApiError) {
      onError?.(err);
      return { status: 'unavailable' };
    }
    throw err;
  }
}
