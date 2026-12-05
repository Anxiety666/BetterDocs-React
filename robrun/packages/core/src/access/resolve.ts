import type { PrismaClient, User } from '@robrun/db';
import type { DiscordClient } from '../discord/client';
import { isSensitive, type PermissionKey } from '../permissions/catalog';
import { computeEffectivePermissions } from '../permissions/evaluate';
import { refreshMemberFromDiscord } from '../sync/members';
import type { Logger } from '../logger';

export interface AccessPolicy {
  /** Au-delà de cet âge, les rôles doivent être revérifiés en direct auprès de Discord. */
  maxAgeSeconds: number;
  /** Si Discord est injoignable, tolérer des données plus anciennes (jamais pour les permissions sensibles). */
  allowStale: boolean;
  staleGraceSeconds: number;
}

export interface AccessSettings {
  permissionsMaxAgeSeconds: number;
  sensitiveMaxAgeSeconds: number;
  staleGraceSeconds: number;
}

/** Politique de fraîcheur : stricte dès qu'une permission sensible est exigée. */
export function policyFor(required: readonly PermissionKey[], s: AccessSettings): AccessPolicy {
  const sensitive = required.some(isSensitive);
  return sensitive
    ? { maxAgeSeconds: s.sensitiveMaxAgeSeconds, allowStale: false, staleGraceSeconds: 0 }
    : { maxAgeSeconds: s.permissionsMaxAgeSeconds, allowStale: true, staleGraceSeconds: s.staleGraceSeconds };
}

export type AccessResult =
  | {
      status: 'ok';
      user: User;
      roleIds: string[];
      permissions: Set<PermissionKey>;
      isOwner: boolean;
      /** Vrai si les rôles proviennent d'une vérification ancienne (Discord injoignable). */
      degraded: boolean;
    }
  | { status: 'not_in_guild' }
  | { status: 'unverifiable' };

export interface ResolveDeps {
  prisma: PrismaClient;
  discord: DiscordClient;
  guildId: string;
  ownerDiscordId: string;
  logger?: Logger;
  now?: () => Date;
}

const inflight = new Map<string, Promise<AccessResult>>();

/**
 * Détermine les droits actuels d'un utilisateur à partir de l'état Discord, avec le niveau de fraîcheur exigé.
 * Règle d'or : en cas de doute (Discord injoignable, donnée trop ancienne pour une action sensible) => aucun privilège.
 */
export function resolveAccess(deps: ResolveDeps, userId: string, policy: AccessPolicy): Promise<AccessResult> {
  const key = `${userId}:${policy.maxAgeSeconds}:${policy.allowStale}`;
  const existing = inflight.get(key);
  if (existing) return existing; // une seule vérification Discord simultanée par utilisateur
  const promise = doResolve(deps, userId, policy).finally(() => inflight.delete(key));
  inflight.set(key, promise);
  return promise;
}

async function doResolve(deps: ResolveDeps, userId: string, policy: AccessPolicy): Promise<AccessResult> {
  const now = (deps.now ?? (() => new Date()))();
  let user = await deps.prisma.user.findUnique({ where: { id: userId } });
  if (!user || !user.inGuild) return { status: 'not_in_guild' };

  const ageSeconds = user.rolesVerifiedAt ? (now.getTime() - user.rolesVerifiedAt.getTime()) / 1000 : Number.POSITIVE_INFINITY;
  let degraded = false;

  if (ageSeconds > policy.maxAgeSeconds) {
    const outcome = await refreshMemberFromDiscord(deps.prisma, deps.discord, deps.guildId, user.discordId, (err) =>
      deps.logger?.warn('Vérification Discord impossible', { error: err }),
    );
    if (outcome.status === 'left') return { status: 'not_in_guild' };
    if (outcome.status === 'member') {
      user = outcome.user;
    } else if (policy.allowStale && ageSeconds <= policy.staleGraceSeconds) {
      degraded = true; // dernière vérification connue, encore dans la fenêtre de tolérance
    } else {
      return { status: 'unverifiable' };
    }
  }

  const grants = user.roleIds.length
    ? await deps.prisma.rolePermission.findMany({
        where: { roleId: { in: user.roleIds }, role: { deletedAt: null } },
        select: { roleId: true, permission: true },
      })
    : [];
  const isOwner = user.discordId === deps.ownerDiscordId;
  const permissions = computeEffectivePermissions({ roleIds: user.roleIds, grants, isOwner });
  return { status: 'ok', user, roleIds: user.roleIds, permissions, isOwner, degraded };
}
