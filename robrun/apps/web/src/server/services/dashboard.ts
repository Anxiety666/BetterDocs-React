import 'server-only';
import {
  getSiteSettings,
  listVisibleAnnouncements,
  readBotStatus,
  sanitizeErrorMessage,
  type AnnouncementDto,
  type BotStatus,
  type PermissionKey,
} from '@robrun/core';
import type { PrismaClient } from '@robrun/db';
import { listAuditEntries, type AuditEntryView } from './admin';

/**
 * Chaque bloc du tableau de bord est calculé UNIQUEMENT si le lecteur détient la permission correspondante (bloc absent sinon :
 * aucune donnée n'est calculée puis masquée côté navigateur). Chaque bloc porte son propre état :
 *   ok          données réelles ;
 *   empty       aucune donnée (jamais de valeur inventée) ;
 *   unavailable la source n'a pas pu être lue (erreur) — jamais un zéro.
 */
export type Block<T> = { status: 'ok'; data: T } | { status: 'empty' } | { status: 'unavailable' };

export interface MembersBlock {
  /** Membres présents sur le serveur selon la dernière synchronisation (pas une valeur en direct). */
  guildMembers: number;
  withProfile: number;
  neverConnected: number;
  newLast7Days: number;
  newLast30Days: number;
  /** Membres dont la date d'arrivée est inconnue (non comptés dans les « nouveaux »). */
  joinDateUnknown: number;
  lastSyncAt: string | null;
}
export interface RoleDistributionRow {
  roleId: string;
  name: string;
  color: number;
  members: number;
}
export interface DashboardData {
  members: Block<MembersBlock> | null;
  roles: Block<RoleDistributionRow[]> | null;
  events: Block<AuditEntryView[]> | null;
  bot: Block<BotStatus> | null;
  announcements: Block<AnnouncementDto[]> | null;
  /** Message d'accueil et description du serveur (réglages du site) ; absents tant qu'ils ne sont pas renseignés. */
  welcome: { message: string | null; description: string | null } | null;
}

async function safe<T>(fn: () => Promise<Block<T>>, onError: (e: unknown) => void): Promise<Block<T>> {
  try {
    return await fn();
  } catch (error) {
    onError(error);
    return { status: 'unavailable' };
  }
}

export async function buildDashboard(
  prisma: PrismaClient,
  who: { permissions: ReadonlySet<PermissionKey>; roleIds: readonly string[] },
  now: Date,
  onError: (e: unknown) => void = () => undefined,
): Promise<DashboardData> {
  const perms = who.permissions;
  const day = 24 * 3600 * 1000;
  const canMembers = perms.has('members.view');

  const members = canMembers
    ? safe<MembersBlock>(async () => {
        const present = { inGuild: true };
        const [guildMembers, withProfile, new7, new30, unknown, bot] = await Promise.all([
          prisma.user.count({ where: present }),
          prisma.user.count({ where: { ...present, firstLoginAt: { not: null } } }),
          prisma.user.count({ where: { ...present, joinedGuildAt: { gte: new Date(now.getTime() - 7 * day) } } }),
          prisma.user.count({ where: { ...present, joinedGuildAt: { gte: new Date(now.getTime() - 30 * day) } } }),
          prisma.user.count({ where: { ...present, joinedGuildAt: null } }),
          prisma.$queryRaw<{ at: Date | null }[]>`SELECT "lastSyncOkAt" AS at FROM "BotHeartbeat" WHERE "id" = 'bot'`,
        ]);
        if (guildMembers === 0) return { status: 'empty' };
        return {
          status: 'ok',
          data: {
            guildMembers,
            withProfile,
            neverConnected: guildMembers - withProfile,
            newLast7Days: new7,
            newLast30Days: new30,
            joinDateUnknown: unknown,
            lastSyncAt: bot[0]?.at?.toISOString() ?? null,
          },
        };
      }, onError)
    : null;

  const roles = canMembers
    ? safe<RoleDistributionRow[]>(async () => {
        const rows = await prisma.$queryRaw<{ roleId: string; members: bigint }[]>`
          SELECT r AS "roleId", count(*) AS members FROM "User", unnest("roleIds") AS r WHERE "inGuild" = true GROUP BY r`;
        if (rows.length === 0) return { status: 'empty' };
        const defs = await prisma.discordRole.findMany({
          where: { id: { in: rows.map((r) => r.roleId) }, deletedAt: null },
          select: { id: true, name: true, color: true, position: true },
        });
        const byId = new Map(defs.map((d) => [d.id, d]));
        const data = rows
          .filter((r) => byId.has(r.roleId))
          .map((r) => ({
            roleId: r.roleId,
            name: byId.get(r.roleId)!.name,
            color: byId.get(r.roleId)!.color,
            members: Number(r.members),
            position: byId.get(r.roleId)!.position,
          }))
          .sort((a, b) => b.members - a.members || b.position - a.position)
          .map(({ position: _p, ...rest }) => rest);
        return data.length ? { status: 'ok', data } : { status: 'empty' };
      }, onError)
    : null;

  const events = perms.has('audit.view')
    ? safe<AuditEntryView[]>(async () => {
        const { entries } = await listAuditEntries(prisma, { limit: 6 });
        return entries.length ? { status: 'ok' as const, data: entries } : { status: 'empty' as const };
      }, onError)
    : null;

  const bot = perms.has('bot.status.view')
    ? safe<BotStatus>(async () => ({ status: 'ok', data: await readBotStatus(prisma, (m) => sanitizeErrorMessage(m)) }), onError)
    : null;

  const announcements = perms.has('announcements.view')
    ? safe<AnnouncementDto[]>(async () => {
        const list = await listVisibleAnnouncements(prisma, { roleIds: who.roleIds, now, limit: 5 });
        return list.length ? { status: 'ok' as const, data: list } : { status: 'empty' as const };
      }, onError)
    : null;

  const welcome = await getSiteSettings(prisma)
    .then((s) => ({ message: s.welcomeMessage || null, description: s.serverDescription || null }))
    .catch((error) => {
      onError(error);
      return null;
    });

  const [m, r, e, b, a] = await Promise.all([members, roles, events, bot, announcements]);
  return { members: m, roles: r, events: e, bot: b, announcements: a, welcome };
}
