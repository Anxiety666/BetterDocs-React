import { applyMemberState, handleRoleDeleted, markMemberLeft, upsertRole, type Logger } from '@robrun/core';
import type { PrismaClient } from '@robrun/db';

/**
 * Gestionnaires d'événements Discord -> base de données. Volontairement découplés de discord.js (types structurels
 * minimaux) pour rester testables. Toute erreur est journalisée sans interrompre le bot : la réconciliation
 * périodique rattrape les événements qui auraient échoué.
 */
export interface Ctx {
  prisma: PrismaClient;
  guildId: string;
  logger: Logger;
}

export interface MemberLike {
  id: string;
  guild: { id: string };
  user: { id: string; username: string; globalName: string | null; avatar: string | null };
  roles: { cache: { keys(): IterableIterator<string> } };
}
export interface RoleLike {
  id: string;
  guild: { id: string };
  name: string;
  color: number;
  position: number;
  managed: boolean;
}

async function safe(ctx: Ctx, what: string, fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn();
  } catch (error) {
    ctx.logger.error(`Échec du traitement : ${what}`, { error });
  }
}

export const onMemberUpsert = (ctx: Ctx, m: MemberLike) =>
  m.guild.id !== ctx.guildId
    ? Promise.resolve()
    : safe(ctx, 'membre mis à jour', () =>
        applyMemberState(ctx.prisma, { discordId: m.user.id, username: m.user.username, globalName: m.user.globalName, avatar: m.user.avatar, roleIds: [...m.roles.cache.keys()] }, { guildId: ctx.guildId }),
      );

/** Départ volontaire, exclusion ou bannissement : Discord émet dans tous les cas `guildMemberRemove`. */
export const onMemberRemove = (ctx: Ctx, m: { id: string; guild: { id: string } }) =>
  m.guild.id !== ctx.guildId ? Promise.resolve() : safe(ctx, 'membre parti', () => markMemberLeft(ctx.prisma, m.id, 'depart_ou_exclusion'));

export const onRoleUpsert = (ctx: Ctx, r: RoleLike) =>
  r.guild.id !== ctx.guildId || r.id === ctx.guildId
    ? Promise.resolve()
    : safe(ctx, 'rôle créé/modifié', () => upsertRole(ctx.prisma, { id: r.id, name: r.name, color: r.color, position: r.position, managed: r.managed }));

export const onRoleDelete = (ctx: Ctx, r: { id: string; guild: { id: string } }) =>
  r.guild.id !== ctx.guildId ? Promise.resolve() : safe(ctx, 'rôle supprimé', () => handleRoleDeleted(ctx.prisma, r.id));
