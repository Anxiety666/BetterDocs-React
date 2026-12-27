import { createHash } from 'node:crypto';
import type { PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { discordFailure, failure, failureCode, type CenterActor, type CenterDeps, type CenterFailure } from '../discord-center/context';
import type { DiscordManagedChannel, DiscordRoleData } from '../discord/types';
import { ALL_BITS, bitOf, hasBit, parseBits } from './bits';
import type { RoleActor, RoleBot } from './role-policy';

export type { CenterActor, CenterDeps, CenterFailure };
export type ManagerResult<T> = ({ ok: true } & T) | CenterFailure;

export interface ManagerSettingsView {
  writeEnabled: boolean;
  protectedRoleIds: string[];
  protectedChannelIds: string[];
  statsRetentionDays: number;
}

export async function getManagerSettings(prisma: Pick<PrismaClient, 'managerSettings'>): Promise<ManagerSettingsView> {
  const row = await prisma.managerSettings.findUnique({ where: { id: 'manager' } });
  return {
    writeEnabled: row?.writeEnabled ?? false,
    protectedRoleIds: row?.protectedRoleIds ?? [],
    protectedChannelIds: row?.protectedChannelIds ?? [],
    statsRetentionDays: row?.statsRetentionDays ?? 90,
  };
}

/** Instantané du serveur et droits Discord de l'administrateur ET du bot, relus EN DIRECT à chaque requête. */
export interface ManagerContext {
  deps: CenterDeps;
  actor: CenterActor;
  isOwner: boolean;
  settings: ManagerSettingsView;
  roles: DiscordRoleData[];
  channels: DiscordManagedChannel[];
  actorRoleIds: string[];
  botId: string;
  botRoleIds: string[];
  guildOwnerId: string | null;
  roleActor: RoleActor;
  roleBot: RoleBot;
  /** Droits Discord de niveau serveur (rôles + @everyone ; Administrateur et propriétaire = tout). */
  actorGuildPerms: bigint;
  botGuildPerms: bigint;
}

function guildPerms(roles: readonly DiscordRoleData[], guildId: string, roleIds: readonly string[], isGuildOwner: boolean): bigint {
  if (isGuildOwner) return ALL_BITS;
  const byId = new Map(roles.map((r) => [r.id, r]));
  let p = parseBits(byId.get(guildId)?.permissions);
  for (const id of roleIds) p |= parseBits(byId.get(id)?.permissions);
  return hasBit(p, bitOf('ADMINISTRATOR')) ? ALL_BITS : p;
}

const topOf = (roles: readonly DiscordRoleData[], roleIds: readonly string[]): number => {
  const pos = new Map(roles.map((r) => [r.id, r.position]));
  let top = Number.NEGATIVE_INFINITY;
  for (const id of roleIds) {
    const v = pos.get(id);
    if (v !== undefined && v > top) top = v;
  }
  return top;
};

export async function loadManagerContext(
  deps: CenterDeps,
  actor: CenterActor,
  isOwner: boolean,
): Promise<ManagerResult<{ ctx: ManagerContext }>> {
  try {
    const [roles, channels, bot, info, member, settings] = await Promise.all([
      deps.discord.getGuildRoles(deps.guildId),
      deps.discord.listManagedChannels(deps.guildId),
      deps.discord.getBotUser(),
      deps.discord.getGuildInfo(deps.guildId),
      deps.discord.getGuildMember(deps.guildId, actor.discordId),
      getManagerSettings(deps.prisma),
    ]);
    if (!bot) return failure(502, 'jeton_bot_refuse', 'Discord refuse le jeton du bot : vérifiez la configuration.');
    if (!member)
      return failure(403, 'membre_absent', 'Votre compte n’est pas membre du serveur Discord configuré : le module reste fermé.');
    const botMember = await deps.discord.getGuildMember(deps.guildId, bot.id);
    const botRoleIds = botMember?.roles ?? [];
    const guildOwnerId = info?.ownerId ?? null;
    const actorGuildPerms = guildPerms(roles, deps.guildId, member.roles, guildOwnerId === actor.discordId);
    const botGuildPerms = guildPerms(roles, deps.guildId, botRoleIds, guildOwnerId === bot.id);
    const ctx: ManagerContext = {
      deps,
      actor,
      isOwner,
      settings,
      roles,
      channels,
      actorRoleIds: member.roles,
      botId: bot.id,
      botRoleIds,
      guildOwnerId,
      actorGuildPerms,
      botGuildPerms,
      roleActor: { isOwner, discordPerms: actorGuildPerms, topPosition: topOf(roles, member.roles) },
      roleBot: { discordPerms: botGuildPerms, topPosition: topOf(roles, botRoleIds) },
    };
    return { ok: true, ctx };
  } catch (e) {
    return discordFailure(e);
  }
}

export const WRITE_LIMITS = { perActorPer10Min: 40, reasonMax: 400 } as const;

export interface WriteSpec {
  area: 'ROLE' | 'MEMBER_ROLE' | 'CHANNEL' | 'BACKUP' | 'RESTORE' | 'WELCOME' | 'TICKET' | 'RECRUITMENT' | 'VOICE' | 'SETTINGS';
  action: string;
  targetId?: string | null;
  /** 16 à 64 caractères, fournie par le navigateur : un doublon ne rejoue jamais l'écriture. */
  idempotencyKey: string;
  /** Les réglages internes (sans appel à Discord) ne dépendent pas de l'interrupteur général. */
  internal?: boolean;
}

const KEY_RE = /^[A-Za-z0-9_-]{16,64}$/;

/**
 * Cadre commun de toute écriture : interrupteur général, clé d'idempotence, plafond par administrateur compté SOUS verrou advisory,
 * journal PENDING → DONE/FAILED, audit. L'erreur Discord est traduite en refus explicite (jamais de message brut).
 */
export async function runWrite<T>(
  ctx: Pick<ManagerContext, 'deps' | 'actor' | 'settings'>,
  spec: WriteSpec,
  fn: () => Promise<T>,
): Promise<ManagerResult<{ result: T; replay: false }> | ManagerResult<{ replay: true }>> {
  const { deps, actor } = ctx;
  if (!spec.internal && !ctx.settings.writeEnabled)
    return failure(
      409,
      'ecritures_desactivees',
      'Les écritures sur Discord sont désactivées : un administrateur doit les activer dans les réglages du SERVER MANAGER.',
    );
  if (!KEY_RE.test(spec.idempotencyKey)) return failure(422, 'cle_invalide', 'Clé d’idempotence invalide (16 à 64 caractères).');
  const key = createHash('sha256').update(`${actor.userId}:${spec.idempotencyKey}`).digest('hex').slice(0, 40);
  const since = new Date(deps.now().getTime() - 10 * 60_000);
  const opened = await deps.prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'manager:' + actor.userId}))`;
    const existing = await tx.managerAction.findUnique({ where: { idempotencyKey: key } });
    if (existing) return { kind: 'existing' as const, status: existing.status };
    const recent = await tx.managerAction.count({ where: { actorUserId: actor.userId, createdAt: { gte: since } } });
    if (recent >= WRITE_LIMITS.perActorPer10Min) return { kind: 'limited' as const };
    const row = await tx.managerAction.create({
      data: { area: spec.area, action: spec.action, targetId: spec.targetId ?? null, actorUserId: actor.userId, idempotencyKey: key },
    });
    return { kind: 'new' as const, id: row.id };
  });
  if (opened.kind === 'limited')
    return failure(429, 'trop_d_actions', `Limite atteinte : ${WRITE_LIMITS.perActorPer10Min} écritures par tranche de 10 minutes.`);
  if (opened.kind === 'existing') {
    if (opened.status === 'DONE') return { ok: true, replay: true };
    return failure(409, 'deja_en_cours', 'Cette opération est déjà en cours ou a échoué : relancez avec une nouvelle clé.');
  }
  try {
    const result = await fn();
    await deps.prisma.$transaction(async (tx) => {
      await tx.managerAction.update({ where: { id: opened.id }, data: { status: 'DONE' } });
      await writeAudit(tx, {
        category: 'SYSTEM',
        action: `server_manager.${spec.area.toLowerCase()}.${spec.action}`,
        actorDiscordId: actor.discordId,
        actorName: actor.username,
        ip: actor.ip ?? null,
        targetType: spec.area.toLowerCase(),
        targetId: spec.targetId ?? null,
        details: {},
      });
    });
    return { ok: true, result, replay: false };
  } catch (e) {
    await deps.prisma.managerAction.update({ where: { id: opened.id }, data: { status: 'FAILED', errorCode: failureCode(e) } });
    return discordFailure(e);
  }
}

/** Motif inscrit au journal d'audit de Discord : l'administrateur du site, jamais un contenu. */
export const discordReason = (actor: CenterActor, what: string): string =>
  `EL ZOBIUM · ${actor.username.slice(0, 32)} · ${what}`.slice(0, 200);
