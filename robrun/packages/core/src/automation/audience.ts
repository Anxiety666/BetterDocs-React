import type { Db } from '@robrun/db';
import { evaluateChannelPrivacy, missingBotPermissions } from '../announcements/discord-permissions';
import type { ChannelContext } from '../announcements/discord-sync';
import type { AutomationDef, AutomationError } from './constants';

/** Rôles qui détiennent TOUTES les permissions données (intersection) : seuls ceux-là peuvent voir le salon. */
export async function rolesHoldingAll(db: Pick<Db, 'rolePermission'>, perms: readonly string[]): Promise<string[]> {
  if (perms.length === 0) return [];
  const rows = await db.rolePermission.findMany({ where: { permission: { in: [...perms] } }, select: { roleId: true, permission: true } });
  const held = new Map<string, Set<string>>();
  for (const r of rows) held.set(r.roleId, (held.get(r.roleId) ?? new Set()).add(r.permission));
  return [...held.entries()].filter(([, set]) => perms.every((p) => set.has(p))).map(([id]) => id);
}

export type TargetVerdict = { ok: true } | { ok: false; code: AutomationError; leaks: string[] };

/**
 * Le salon peut-il recevoir cette automatisation, MAINTENANT ? Fermé par défaut :
 *  - le salon existe et le bot peut y publier ;
 *  - données sensibles (finances, membres, opérations) : le salon n'est visible QUE des rôles qui ont le droit de les consulter ;
 *  - données publiques du jeu (`audience.public`) : tout salon où le bot peut publier ;
 *  - rappels nominatifs : le salon n'est visible QUE des rôles concernés et ceux-ci le voient (sinon le rappel ne servirait à rien).
 * Appelé à la configuration, à l'aperçu/test ET à chaque envoi (rôles et surcharges relus).
 */
export function automationTargetVerdictFor(
  ctx: ChannelContext,
  def: AutomationDef,
  cfg: { channelId: string | null; roleIds: readonly string[] },
  holdersOfAllPerms: readonly string[],
): TargetVerdict {
  if (!cfg.channelId) return { ok: false, code: 'not_configured', leaks: [] };
  const channel = ctx.channels.find((c) => c.id === cfg.channelId);
  if (!channel) return { ok: false, code: 'channel_not_found', leaks: [] };
  // Salon d'annonces (diffusable vers d'autres serveurs) : refusé pour tout contenu non public.
  if (channel.type === 5 && !def.audience.public)
    return { ok: false, code: 'audience_not_allowed', leaks: ["salon d'annonces (diffusable)"] };
  if (missingBotPermissions(ctx.perm, channel, { id: ctx.botId, roleIds: ctx.botRoleIds }).length > 0)
    return { ok: false, code: 'missing_permissions', leaks: [] };
  // Données exclusivement publiques : la visibilité du salon importe peu (le bot publie ; aucune publication croisée automatique).
  if (def.audience.public) return { ok: true };
  const authorized = def.audience.privateToRoles ? [...cfg.roleIds] : [...holdersOfAllPerms];
  const verdict = evaluateChannelPrivacy(ctx.perm, channel, authorized, { ignoreMemberIds: [ctx.botId] });
  if (!verdict.private) return { ok: false, code: 'audience_not_allowed', leaks: verdict.leaks.map((l) => l.name) };
  if (def.audience.privateToRoles && !verdict.reachesTargets) return { ok: false, code: 'targets_cannot_see', leaks: [] };
  return { ok: true };
}

export async function automationTargetVerdict(
  db: Pick<Db, 'rolePermission'>,
  ctx: ChannelContext,
  def: AutomationDef,
  cfg: { channelId: string | null; roleIds: readonly string[] },
): Promise<TargetVerdict> {
  const holders = def.audience.privateToRoles ? [] : await rolesHoldingAll(db, def.audience.perms);
  return automationTargetVerdictFor(ctx, def, cfg, holders);
}
