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
  /** Date d'arrivée sur le serveur (donnée Discord) ; `undefined` = inconnue, la valeur déjà enregistrée est conservée. */
  joinedAt?: Date | null;
  /** Compte robot ; `undefined` = inconnu (valeur enregistrée conservée). */
  isBot?: boolean;
}

function parseJoinedAt(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : d;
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
    joinedAt: parseJoinedAt(member.joined_at),
    ...(member.user.bot === undefined ? {} : { isBot: member.user.bot }),
  };
}

export interface ApplyOptions {
  guildId: string;
  now?: Date;
  /**
   * Ne remplace pas un état plus récent : l'écriture n'a lieu que si la dernière vérification du membre est antérieure
   * à cet instant (comparaison atomique en base). Utilisé par la réconciliation et par la vérification en direct,
   * pour qu'une réponse lente ne puisse jamais écraser un événement arrivé entre-temps.
   */
  ifOlderThan?: Date;
  isLogin?: boolean;
}

/**
 * Enregistre l'état vérifié d'un membre présent sur le serveur. @everyone (ID du serveur) est exclu des rôles.
 * Retourne `null` si l'écriture a été ignorée parce qu'un état plus récent existe (`ifOlderThan`).
 */
export async function applyMemberState(db: Db, snap: MemberSnapshot, opts: ApplyOptions): Promise<User | null> {
  const user = await writeMemberState(db, snap, opts);
  if (user && opts.isLogin && user.firstLoginAt === null) {
    // Un membre connu par la synchronisation (jamais venu sur le site) qui se connecte pour la première fois :
    // la condition `firstLoginAt: null` rend l'écriture atomique et n'écrase jamais une première connexion existante.
    const now = opts.now ?? new Date();
    await db.user.updateMany({ where: { id: user.id, firstLoginAt: null }, data: { firstLoginAt: now } });
    return { ...user, firstLoginAt: now };
  }
  return user;
}

async function writeMemberState(db: Db, snap: MemberSnapshot, opts: ApplyOptions): Promise<User | null> {
  const now = opts.now ?? new Date();
  // Droit à l'effacement exercé : on ne recrée JAMAIS les données d'un identifiant de la liste d'exclusion (même s'il est sur le serveur).
  if (await db.privacyExclusion.findUnique({ where: { discordId: snap.discordId }, select: { discordId: true } })) return null;
  const roleIds = [...new Set(snap.roleIds.filter((r) => r !== opts.guildId))];
  const profile = { username: snap.username, globalName: snap.globalName ?? null, avatar: snap.avatar ?? null };
  const data = {
    ...profile,
    inGuild: true,
    roleIds,
    rolesVerifiedAt: now,
    leftGuildAt: null,
    ...(snap.joinedAt ? { joinedGuildAt: snap.joinedAt } : {}),
    ...(snap.isBot === undefined ? {} : { isBot: snap.isBot }),
    ...(opts.isLogin ? { lastLoginAt: now } : {}),
  };

  if (opts.ifOlderThan) {
    // Mise à jour conditionnelle atomique (pas de lecture puis écriture : pas de fenêtre de course).
    const { count } = await db.user.updateMany({
      where: { discordId: snap.discordId, OR: [{ rolesVerifiedAt: null }, { rolesVerifiedAt: { lt: opts.ifOlderThan } }] },
      data,
    });
    if (count > 0) return db.user.findUnique({ where: { discordId: snap.discordId } });
    if (await db.user.findUnique({ where: { discordId: snap.discordId }, select: { id: true } })) return null; // état plus récent : conservé
    try {
      return await db.user.create({ data: { discordId: snap.discordId, ...data, ...(opts.isLogin ? { firstLoginAt: now } : {}) } });
    } catch {
      return null; // créé simultanément par une autre écriture (plus récente) : on la conserve
    }
  }

  return db.user.upsert({
    where: { discordId: snap.discordId },
    create: { discordId: snap.discordId, ...data, ...(opts.isLogin ? { firstLoginAt: now } : {}) },
    update: data,
  });
}

/**
 * Invalide le cache de rôles d'un membre : la prochaine vérification d'un droit passera par Discord en direct.
 * À appeler dès qu'un événement pertinent n'a pas pu être traité.
 */
export async function invalidateMember(db: Db, discordId: string): Promise<void> {
  await db.user.updateMany({ where: { discordId }, data: { rolesVerifiedAt: null } });
}

/** Invalide le cache de tous les membres (passerelle reconnectée, événements peut-être manqués). */
export async function invalidateAllMembers(db: Db): Promise<number> {
  const { count } = await db.user.updateMany({ where: { rolesVerifiedAt: { not: null } }, data: { rolesVerifiedAt: null } });
  return count;
}

/** Départ, exclusion ou bannissement : plus aucun droit, sessions révoquées. Idempotent. */
export async function markMemberLeft(prisma: PrismaClient, discordId: string, reason: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { discordId } });
    if (!user) return;
    await tx.session.deleteMany({ where: { userId: user.id } });
    if (user.inGuild || user.roleIds.length > 0) {
      await tx.user.update({
        where: { id: user.id },
        data: { inGuild: false, roleIds: [], rolesVerifiedAt: new Date(), ...(user.inGuild ? { leftGuildAt: new Date() } : {}) },
      });
      await writeAudit(tx, { category: 'SYNC', action: 'member.left', targetType: 'user', targetId: discordId, details: { reason } });
    }
  });
}

export type RefreshOutcome = { status: 'member'; user: User } | { status: 'left' } | { status: 'unavailable' };

/**
 * Vérification en direct auprès de Discord (jeton du bot). Tout échec => `unavailable` : l'appelant
 * ne doit alors accorder aucun privilège non vérifié.
 * Un événement du bot traité PENDANT l'appel est plus récent que la réponse : il est conservé (pas d'écrasement).
 */
export async function refreshMemberFromDiscord(
  prisma: PrismaClient,
  client: DiscordClient,
  guildId: string,
  discordId: string,
  onError?: (err: unknown) => void,
  now: () => Date = () => new Date(),
): Promise<RefreshOutcome> {
  const startedAt = now();
  try {
    const member = await client.getGuildMember(guildId, discordId);
    if (member === null) {
      await markMemberLeft(prisma, discordId, 'absent_lors_de_la_verification');
      return { status: 'left' };
    }
    const snap = snapshotFromMember(member, discordId);
    if (snap?.discordId !== discordId) return { status: 'unavailable' };
    const written = await applyMemberState(prisma, snap, { guildId, now: now(), ifOlderThan: startedAt });
    if (written) return { status: 'member', user: written };
    // Un état plus récent (événement du bot) a été enregistré pendant l'appel : c'est lui qui fait foi.
    const current = await prisma.user.findUnique({ where: { discordId } });
    if (current?.inGuild) return { status: 'member', user: current };
    return current ? { status: 'left' } : { status: 'unavailable' };
  } catch (err) {
    if (err instanceof DiscordUnavailableError || err instanceof DiscordApiError) {
      onError?.(err);
      return { status: 'unavailable' };
    }
    throw err;
  }
}
