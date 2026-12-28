import type { DiscordChannelData, DiscordRoleData } from '../discord/types';

/**
 * Calcul PUR des permissions Discord d'un salon (algorithme documenté par Discord : permissions de base des rôles,
 * surcharge @everyone, surcharges des rôles, surcharge du membre) et décision de CONFIDENTIALITÉ pour les annonces ciblées.
 * Aucune entrée/sortie : le contexte (rôles, salons, rôles du bot) est fourni par l'appelant, relu à chaque décision.
 */

export const PERM = {
  ADMINISTRATOR: 1n << 3n,
  VIEW_CHANNEL: 1n << 10n,
  SEND_MESSAGES: 1n << 11n,
  EMBED_LINKS: 1n << 14n,
  MENTION_EVERYONE: 1n << 17n,
} as const;

const ALL = (1n << 64n) - 1n;

const big = (v: string | undefined): bigint => {
  try {
    return v && /^\d{1,20}$/.test(v) ? BigInt(v) : 0n;
  } catch {
    return 0n;
  }
};

export interface PermissionContext {
  guildId: string;
  /** Rôles du serveur (y compris @everyone, dont l'identifiant est celui du serveur). */
  roles: readonly DiscordRoleData[];
  /** Propriétaire du serveur : Discord lui accorde tous les droits, sans rôle Administrateur ni surcharge de salon. */
  ownerId?: string | null;
}

/** Permissions effectives d'un membre dans un salon (`roleIds` : ses rôles hors @everyone). */
export function computeChannelPermissions(
  ctx: PermissionContext,
  channel: Pick<DiscordChannelData, 'overwrites'>,
  member: { id?: string; roleIds: readonly string[] },
): bigint {
  if (ctx.ownerId && member.id === ctx.ownerId) return ALL;
  const byId = new Map(ctx.roles.map((r) => [r.id, r]));
  let perms = big(byId.get(ctx.guildId)?.permissions);
  for (const id of member.roleIds) perms |= big(byId.get(id)?.permissions);
  if (perms & PERM.ADMINISTRATOR) return ALL;

  const everyone = channel.overwrites.find((o) => o.type === 'role' && o.id === ctx.guildId);
  if (everyone) perms = (perms & ~big(everyone.deny)) | big(everyone.allow);

  let deny = 0n;
  let allow = 0n;
  for (const o of channel.overwrites) {
    if (o.type === 'role' && o.id !== ctx.guildId && member.roleIds.includes(o.id)) {
      deny |= big(o.deny);
      allow |= big(o.allow);
    }
  }
  perms = (perms & ~deny) | allow;

  const own = member.id ? channel.overwrites.find((o) => o.type === 'member' && o.id === member.id) : undefined;
  if (own) perms = (perms & ~big(own.deny)) | big(own.allow);
  return perms;
}

/** Droits strictement nécessaires au bot pour publier un embed dans un salon (rien d'autre n'est demandé). */
export const BOT_REQUIRED = [
  ['view_channel', PERM.VIEW_CHANNEL],
  ['send_messages', PERM.SEND_MESSAGES],
  ['embed_links', PERM.EMBED_LINKS],
] as const;

export type MissingBotPermission = (typeof BOT_REQUIRED)[number][0];

/** Droits manquants du bot dans ce salon (liste vide = il peut publier, modifier et supprimer SES messages). */
export function missingBotPermissions(
  ctx: PermissionContext,
  channel: DiscordChannelData,
  bot: { id: string; roleIds: readonly string[] },
): MissingBotPermission[] {
  const perms = computeChannelPermissions(ctx, channel, bot);
  return BOT_REQUIRED.filter(([, bit]) => (perms & bit) === 0n).map(([name]) => name);
}

export interface PrivacyVerdict {
  /** Aucun membre sans rôle ciblé ne peut voir ce salon. */
  private: boolean;
  /** Raisons d'un refus : @everyone, un rôle, ou une surcharge de membre donnant l'accès. */
  leaks: { kind: 'everyone' | 'role' | 'member'; id: string; name: string }[];
  /** Au moins un rôle ciblé voit le salon (sinon personne n'y lirait l'annonce : avertissement, pas un refus). */
  reachesTargets: boolean;
}

/**
 * Le salon est-il RÉSERVÉ aux détenteurs d'au moins un des rôles ciblés ? Évaluation prudente (fermée par défaut) :
 *  - @everyone seul, puis chaque autre rôle non ciblé SEUL (un membre peut ne détenir que celui-là) doivent ne PAS voir le salon ;
 *  - toute surcharge de membre autorisant la vue est un accès hors rôles → refus (sauf le bot lui-même) ;
 *  - seuls les rôles PROPRES À UN BOT (`tags.bot_id`) et les rôles Administrateur sont exclus (ils ne désignent pas des membres
 *    ordinaires / voient de toute façon tous les salons). Les autres rôles « gérés » (Booster, abonnements) comptent : de vrais
 *    membres les portent.
 */
export function evaluateChannelPrivacy(
  ctx: PermissionContext,
  channel: DiscordChannelData,
  targetRoleIds: readonly string[],
  opts: { ignoreMemberIds?: readonly string[] } = {},
): PrivacyVerdict {
  const targets = new Set(targetRoleIds);
  const leaks: PrivacyVerdict['leaks'] = [];
  const sees = (roleIds: string[]) => (computeChannelPermissions(ctx, channel, { roleIds }) & PERM.VIEW_CHANNEL) !== 0n;

  const everyone = ctx.roles.find((r) => r.id === ctx.guildId);
  if (sees([])) leaks.push({ kind: 'everyone', id: ctx.guildId, name: everyone?.name ?? '@everyone' });
  for (const role of ctx.roles) {
    if (role.id === ctx.guildId || targets.has(role.id) || role.botRole) continue;
    if (big(role.permissions) & PERM.ADMINISTRATOR) continue;
    if (sees([role.id])) leaks.push({ kind: 'role', id: role.id, name: role.name });
  }
  const ignore = new Set(opts.ignoreMemberIds ?? []);
  for (const o of channel.overwrites) {
    if (o.type === 'member' && !ignore.has(o.id) && (big(o.allow) & PERM.VIEW_CHANNEL) !== 0n)
      leaks.push({ kind: 'member', id: o.id, name: 'membre' });
  }
  const reachesTargets = [...targets].some((id) => sees([id]));
  return { private: leaks.length === 0, leaks, reachesTargets };
}

/** Le salon est-il visible de tous (@everyone) ? Sert à avertir pour une annonce non ciblée. */
export function isPublicToEveryone(ctx: PermissionContext, channel: DiscordChannelData): boolean {
  return (computeChannelPermissions(ctx, channel, { roleIds: [] }) & PERM.VIEW_CHANNEL) !== 0n;
}
