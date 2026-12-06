import type { PrismaClient, User } from '@robrun/db';
import { CircuitBreaker } from '../discord/breaker';
import type { DiscordClient } from '../discord/client';
import { isSensitive, type PermissionKey } from '../permissions/catalog';
import { computeEffectivePermissions } from '../permissions/evaluate';
import { isPrincipalAdmin } from '../principal-admins';
import { refreshMemberFromDiscord } from '../sync/members';
import type { Logger } from '../logger';

/**
 * Politique de fraîcheur. Il n'existe AUCUNE tolérance : si les rôles en cache sont plus anciens que `maxAgeSeconds`
 * et que Discord ne peut pas les confirmer, l'accès est refusé (`unverifiable`).
 */
export interface AccessPolicy {
  /** Au-delà de cet âge (s), les rôles doivent être revérifiés en direct auprès de Discord. 0 = toujours en direct. */
  maxAgeSeconds: number;
}

export interface AccessSettings {
  /** Validité max du cache pour une permission ordinaire (≤ 60 s). */
  permissionsMaxAgeSeconds: number;
  /** Validité max du cache pour une permission sensible (≤ ordinaire). */
  sensitiveMaxAgeSeconds: number;
}

/**
 * Fraîcheur exigée : stricte dès qu'une permission sensible est demandée ; `fresh` (action qui modifie quelque chose
 * de sensible) impose une vérification en direct, sans cache.
 */
export function policyFor(required: readonly PermissionKey[], s: AccessSettings, opts: { fresh?: boolean } = {}): AccessPolicy {
  if (opts.fresh) return { maxAgeSeconds: 0 };
  const sensitive = required.some(isSensitive);
  return { maxAgeSeconds: sensitive ? s.sensitiveMaxAgeSeconds : s.permissionsMaxAgeSeconds };
}

export type AccessResult =
  | {
      status: 'ok';
      user: User;
      roleIds: string[];
      permissions: Set<PermissionKey>;
      isOwner: boolean;
    }
  | { status: 'not_in_guild' }
  | { status: 'unverifiable' };

export interface ResolveDeps {
  prisma: PrismaClient;
  discord: DiscordClient;
  guildId: string;
  /** Administrateurs principaux (configuration serveur). Leur appartenance au serveur est vérifiée juste au-dessus (`not_in_guild`). */
  ownerDiscordIds: readonly string[];
  logger?: Logger;
  now?: () => Date;
}

/** Vérifications en cours, regroupées par utilisateur ET par exigence de fraîcheur (une exigence plus stricte ne réutilise jamais un résultat plus laxiste). */
const inflight = new Map<string, Promise<AccessResult>>();

/** Disjoncteur par client Discord : pendant une panne, on ne multiplie ni les appels ni les attentes de 8 s. */
const breakers = new WeakMap<DiscordClient, CircuitBreaker>();
function breakerFor(client: DiscordClient): CircuitBreaker {
  let b = breakers.get(client);
  if (!b) breakers.set(client, (b = new CircuitBreaker(3, 5_000)));
  return b;
}

/**
 * Détermine les droits actuels d'un utilisateur à partir de l'état Discord, avec le niveau de fraîcheur exigé.
 * Règle d'or : en cas de doute (Discord injoignable, donnée trop ancienne) => aucun privilège.
 * Les vérifications simultanées du même utilisateur partagent un seul appel Discord.
 */
export function resolveAccess(deps: ResolveDeps, userId: string, policy: AccessPolicy): Promise<AccessResult> {
  const key = `${userId}:${policy.maxAgeSeconds}`;
  const existing = inflight.get(key);
  if (existing) return existing;
  const promise = doResolve(deps, userId, policy).finally(() => inflight.delete(key));
  inflight.set(key, promise);
  return promise;
}

async function doResolve(deps: ResolveDeps, userId: string, policy: AccessPolicy): Promise<AccessResult> {
  const clock = deps.now ?? (() => new Date());
  let user = await deps.prisma.user.findUnique({ where: { id: userId } });
  if (!user?.inGuild) return { status: 'not_in_guild' };

  const ageSeconds = user.rolesVerifiedAt ? (clock().getTime() - user.rolesVerifiedAt.getTime()) / 1000 : Number.POSITIVE_INFINITY;

  // `<` strict : avec maxAge = 0 on revérifie toujours ; un âge négatif (horloge) est traité comme périmé.
  if (!(ageSeconds >= 0 && ageSeconds < policy.maxAgeSeconds)) {
    const breaker = breakerFor(deps.discord);
    if (breaker.isOpen(clock().getTime())) return { status: 'unverifiable' };

    const outcome = await refreshMemberFromDiscord(
      deps.prisma,
      deps.discord,
      deps.guildId,
      user.discordId,
      (err) => deps.logger?.warn('Vérification Discord impossible', { error: err }),
      clock,
    );
    if (outcome.status === 'unavailable') breaker.recordFailure(clock().getTime());
    else breaker.recordSuccess();

    if (outcome.status === 'left') return { status: 'not_in_guild' };
    if (outcome.status !== 'member') return { status: 'unverifiable' };
    user = outcome.user;
  }

  const grants = user.roleIds.length
    ? await deps.prisma.rolePermission.findMany({
        where: { roleId: { in: user.roleIds }, role: { deletedAt: null } },
        select: { roleId: true, permission: true },
      })
    : [];
  const isOwner = isPrincipalAdmin(deps.ownerDiscordIds, user.discordId);
  const permissions = computeEffectivePermissions({ roleIds: user.roleIds, grants, isOwner });
  return { status: 'ok', user, roleIds: user.roleIds, permissions, isOwner };
}
