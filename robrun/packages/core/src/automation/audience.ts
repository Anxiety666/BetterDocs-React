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

export type TargetWarningCode = 'announcement_channel' | 'visible_to_others' | 'targets_cannot_see';
export interface TargetWarning {
  code: TargetWarningCode;
  message: string;
  /** Noms des rôles / membres qui verraient le salon sans y avoir droit (aucun identifiant). */
  leaks: string[];
}
export interface TargetAssessment {
  /** Blocage ABSOLU (salon absent, droits du bot) : aucune dérogation ne le lève. */
  blocked: AutomationError | null;
  warnings: TargetWarning[];
  /** Le contenu complet exige une dérogation accordée par un administrateur principal. */
  needsWaiver: boolean;
}

const ANNOUNCE_LEAK = "salon d'annonces (diffusable)";

/**
 * Évaluation « souple » : les blocages de visibilité deviennent des AVERTISSEMENTS explicites. Restent absolus : salon choisi,
 * salon existant, droits du bot. Le contenu complet d'une donnée sensible vers un salon non réservé exige une dérogation d'un administrateur principal (waivers.ts) ;
 * le mode anonyme (aucune donnée) reste possible, avec l'avertissement.
 */
export function assessAutomationTarget(
  ctx: ChannelContext,
  def: AutomationDef,
  cfg: { channelId: string | null; roleIds: readonly string[] },
  holdersOfAllPerms: readonly string[],
): TargetAssessment {
  const strict = automationTargetVerdictFor(ctx, def, cfg, holdersOfAllPerms);
  if (strict.ok) return { blocked: null, warnings: [], needsWaiver: false };
  if (strict.code !== 'audience_not_allowed' && strict.code !== 'targets_cannot_see')
    return { blocked: strict.code, warnings: [], needsWaiver: false };
  const channel = ctx.channels.find((c) => c.id === cfg.channelId);
  const warnings: TargetWarning[] = [];
  if (channel?.type === 5)
    warnings.push({
      code: 'announcement_channel',
      message:
        'Salon d’annonces : Discord permet de le diffuser vers d’autres serveurs (le bot ne le fait jamais, mais un membre le pourrait).',
      leaks: [],
    });
  const others = strict.leaks.filter((l) => l !== ANNOUNCE_LEAK);
  if (strict.code === 'audience_not_allowed' && others.length > 0)
    warnings.push({
      code: 'visible_to_others',
      message: 'Des rôles ou membres sans droit sur ces informations peuvent voir ce salon.',
      leaks: others,
    });
  if (strict.code === 'targets_cannot_see')
    warnings.push({
      code: 'targets_cannot_see',
      message: 'Les rôles concernés ne voient pas ce salon : le rappel risque de ne servir à personne.',
      leaks: [],
    });
  return { blocked: null, warnings, needsWaiver: true };
}

export type ResolvedTarget =
  { ok: true; delivery: 'full' | 'anonymous'; waiverId: string | null; warnings: TargetWarning[] } | { ok: false; code: AutomationError };

/**
 * Décision d'envoi, relue à CHAQUE envoi : salon réservé → contenu complet (ou anonyme si choisi) ; salon non réservé → anonyme si
 * choisi, sinon uniquement avec une dérogation ACTIVE (accordée par un administrateur principal, empreinte de réglages identique).
 */
export async function resolveAutomationTarget(
  db: Pick<Db, 'rolePermission' | 'automationWaiver'>,
  ctx: ChannelContext,
  def: AutomationDef,
  cfg: { channelId: string | null; roleIds: readonly string[]; delivery: 'full' | 'anonymous' },
  hash: string,
  now: Date,
): Promise<ResolvedTarget> {
  const holders = def.audience.privateToRoles ? [] : await rolesHoldingAll(db, def.audience.perms);
  const a = assessAutomationTarget(ctx, def, cfg, holders);
  if (a.blocked) return { ok: false, code: a.blocked };
  if (!a.needsWaiver) return { ok: true, delivery: cfg.delivery, waiverId: null, warnings: [] };
  if (cfg.delivery === 'anonymous') return { ok: true, delivery: 'anonymous', waiverId: null, warnings: a.warnings };
  const waiver = await db.automationWaiver.findFirst({
    where: {
      automationKey: def.key,
      status: 'ACTIVE',
      channelId: cfg.channelId!,
      delivery: 'full',
      configHash: hash,
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    select: { id: true },
  });
  if (!waiver) return { ok: false, code: 'audience_not_allowed' };
  return { ok: true, delivery: 'full', waiverId: waiver.id, warnings: a.warnings };
}
