import {
  applyMemberState,
  handleRoleDeleted,
  invalidateAllMembers,
  invalidateMember,
  markMemberLeft,
  upsertRole,
  type Logger,
} from '@robrun/core';
import type { PrismaClient } from '@robrun/db';
import type { KeyedQueue } from './queue';

/**
 * Gestionnaires d'événements Discord -> base de données. Volontairement découplés de discord.js (types structurels
 * minimaux) pour rester testables.
 *
 *  - Les événements d'un même membre (ou rôle) sont traités DANS L'ORDRE (file par clé).
 *  - Un événement qui ne peut pas être traité n'est jamais ignoré en silence : le cache concerné est INVALIDÉ, de sorte que
 *    le site revérifie en direct auprès de Discord à la prochaine action (échec = « non vérifié », jamais « inchangé »).
 *    La réconciliation périodique rattrape ensuite l'état.
 */
export interface Ctx {
  prisma: PrismaClient;
  guildId: string;
  logger: Logger;
  queue: KeyedQueue;
}

export interface MemberLike {
  id: string;
  guild: { id: string };
  user: { id: string; username: string; globalName: string | null; avatar: string | null; bot?: boolean };
  roles: { cache: { keys(): IterableIterator<string> } };
  joinedAt?: Date | null;
}
export interface RoleLike {
  id: string;
  guild: { id: string };
  name: string;
  color: number;
  position: number;
  managed: boolean;
}

async function safe(ctx: Ctx, what: string, fn: () => Promise<unknown>, onFailure: () => Promise<unknown>): Promise<void> {
  try {
    await fn();
  } catch (error) {
    ctx.logger.error(`Échec du traitement : ${what} (cache invalidé)`, { error });
    try {
      await onFailure();
    } catch (error2) {
      // Base injoignable : le site ne pourra de toute façon rien vérifier ni accorder (échec fermé).
      ctx.logger.error(`Invalidation impossible : ${what}`, { error: error2 });
    }
  }
}

export const onMemberUpsert = (ctx: Ctx, m: MemberLike) =>
  m.guild.id !== ctx.guildId
    ? Promise.resolve()
    : ctx.queue.run(`member:${m.user.id}`, () =>
        safe(
          ctx,
          'membre mis à jour',
          () =>
            applyMemberState(
              ctx.prisma,
              {
                discordId: m.user.id,
                username: m.user.username,
                globalName: m.user.globalName,
                avatar: m.user.avatar,
                roleIds: [...m.roles.cache.keys()],
                joinedAt: m.joinedAt ?? undefined,
                ...(m.user.bot === undefined ? {} : { isBot: m.user.bot }),
              },
              { guildId: ctx.guildId },
            ),
          () => invalidateMember(ctx.prisma, m.user.id),
        ),
      );

/**
 * Départ volontaire, exclusion ou bannissement : Discord émet dans tous les cas `guildMemberRemove`.
 * Les sessions du membre sont révoquées et ses droits retirés immédiatement.
 */
export const onMemberRemove = (ctx: Ctx, m: { id: string; guild: { id: string } }) =>
  m.guild.id !== ctx.guildId
    ? Promise.resolve()
    : ctx.queue.run(`member:${m.id}`, () =>
        safe(
          ctx,
          'membre parti',
          () => markMemberLeft(ctx.prisma, m.id, 'depart_ou_exclusion'),
          () => invalidateMember(ctx.prisma, m.id),
        ),
      );

export const onRoleUpsert = (ctx: Ctx, r: RoleLike) =>
  r.guild.id !== ctx.guildId || r.id === ctx.guildId
    ? Promise.resolve()
    : ctx.queue.run(`role:${r.id}`, () =>
        safe(
          ctx,
          'rôle créé/modifié',
          () => upsertRole(ctx.prisma, { id: r.id, name: r.name, color: r.color, position: r.position, managed: r.managed }),
          () => Promise.resolve(), // libellé et position seulement : la hiérarchie est relue en direct à chaque modification
        ),
      );

export const onRoleDelete = (ctx: Ctx, r: { id: string; guild: { id: string } }) =>
  r.guild.id !== ctx.guildId
    ? Promise.resolve()
    : ctx.queue.run(`role:${r.id}`, () =>
        safe(
          ctx,
          'rôle supprimé',
          () => handleRoleDeleted(ctx.prisma, r.id),
          // Le rôle supprimé pourrait rester dans le cache de certains membres : tous sont revérifiés en direct.
          () => invalidateAllMembers(ctx.prisma),
        ),
      );

/** Passerelle (re)connectée : des événements ont pu être perdus, aucune valeur en cache n'est plus digne de confiance. */
export async function onGatewayResynced(ctx: Ctx, reason: string): Promise<void> {
  try {
    const n = await invalidateAllMembers(ctx.prisma);
    ctx.logger.info('Cache des rôles invalidé', { reason, membres: n });
  } catch (error) {
    ctx.logger.error('Invalidation du cache impossible', { reason, error });
  }
}
