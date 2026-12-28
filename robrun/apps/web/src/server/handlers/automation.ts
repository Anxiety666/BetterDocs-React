import 'server-only';
import {
  AUTOMATION_ERROR_LABELS,
  AUTOMATIONS,
  assessAutomationTarget,
  automationTargetVerdictFor,
  buildCustomSample,
  configHashOf,
  DELIVERIES,
  DELIVERY_LABELS,
  listOpenWaivers,
  previewOf,
  readBotStatus,
  resolveAutomationTarget,
  revokeWaiver,
  TEMPLATE_VARIABLES,
  touchesAdvanced,
  validateAdvanced,
  countRecentAutomationFailures,
  deactivateGoal,
  describeChannels,
  diagnoseAutomations,
  getAutomation,
  getAutomationOverview,
  isCustomised,
  presetCatalogue,
  PRESET_STYLE_LABELS,
  PRESET_STYLES,
  recommendedStyle,
  GOAL_PERIODS,
  GOAL_SCOPES,
  listAutomationConfigs,
  listAutomationRuns,
  listGoals,
  listTechnicalIncidents,
  retryFailedRuns,
  runAutomationNow,
  rolesHoldingAll,
  saveAutomationConfig,
  saveGoal,
  sendAutomationTest,
  simulateAutomation,
  type AutomationDef,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';
import { loadContextOr503 } from './announcement-discord';
import { readJson } from './http';

const VIEW = ['admin.access', 'automation.view'] as const;
const MANAGE = ['admin.access', 'automation.manage'] as const;
const GOALS = ['admin.access', 'automation.goals'] as const;
const SNOWFLAKE = /^\d{17,20}$/;
const KEY = /^[a-z_]{3,40}$/;

const actorOf = (g: { ctx: { user: { discordId: string; username: string } }; ip: string }) => ({
  discordId: g.ctx.user.discordId,
  username: g.ctx.user.username,
  ip: g.ip,
});

/**
 * GET — tout ce qu'il faut à la page : une carte par automatisation, les salons et rôles AU NOM, pour chaque automatisation les salons
 * qui conviennent (réservés aux bons rôles), les objectifs, les incidents. Aucune donnée financière ni nominative du clan.
 */
export async function handleGetAutomation(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: VIEW,
    consider: ['automation.manage', 'automation.goals'],
    userLimit: { name: 'automation', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const now = deps.now();
  const loaded = await loadContextOr503(deps);
  const [cards, goals, incidents, failures, roles] = await Promise.all([
    getAutomationOverview(deps.prisma, now),
    listGoals(deps.prisma),
    listTechnicalIncidents(deps.prisma, 15),
    countRecentAutomationFailures(deps.prisma, now),
    deps.prisma.discordRole.findMany({ orderBy: [{ position: 'desc' }, { name: 'asc' }], select: { id: true, name: true } }),
  ]);
  const week = new Date(now.getTime() - 7 * 86_400_000);
  const [sent7d, ok7d, bot] = await Promise.all([
    deps.prisma.automationRun.count({ where: { status: 'SENT', kind: { not: 'TEST' }, createdAt: { gt: week } } }),
    deps.prisma.automationRun.count({ where: { status: { in: ['SENT', 'SKIPPED'] }, kind: { not: 'TEST' }, createdAt: { gt: week } } }),
    readBotStatus(deps.prisma),
  ]);
  const channels = loaded.ok ? describeChannels(loaded.ctx) : [];
  const suitable: Record<string, string[]> = {};
  // Évaluation par salon (avertissements, dérogation requise) pour les salons qui ne sont pas « réservés » : jamais un blocage muet.
  const assessments: Record<string, Record<string, ReturnType<typeof assessAutomationTarget>>> = {};
  if (loaded.ok) {
    const holders = new Map<string, string[]>();
    for (const def of AUTOMATIONS) {
      const signature = def.audience.perms.join('+');
      if (!holders.has(signature)) holders.set(signature, await rolesHoldingAll(deps.prisma, def.audience.perms));
      const cfg = cards.find((c) => c.key === def.key)!;
      suitable[def.key] = channels
        .filter((c) => automationTargetVerdictFor(loaded.ctx, def, { channelId: c.id, roleIds: cfg.roleIds }, holders.get(signature)!).ok)
        .map((c) => c.id);
      const perDef: Record<string, ReturnType<typeof assessAutomationTarget>> = {};
      for (const c of channels) {
        const a = assessAutomationTarget(loaded.ctx, def, { channelId: c.id, roleIds: cfg.roleIds }, holders.get(signature)!);
        if (a.blocked || a.warnings.length > 0) perDef[c.id] = a;
      }
      assessments[def.key] = perDef;
    }
  }
  const waivers = g.ctx.permissions.has('automation.manage')
    ? (await listOpenWaivers(deps.prisma)).map(({ grantedBy, ...w }) => ({ ...w, grantedByMe: grantedBy === g.ctx.user.discordId }))
    : [];
  return jsonResponse({
    canManage: g.ctx.permissions.has('automation.manage'),
    canGoals: g.ctx.permissions.has('automation.goals'),
    canAdvanced: g.ctx.permissions.has('automation.advanced'),
    isOwner: g.ctx.isOwner,
    available: loaded.ok,
    // 13.7.6 : jamais un « injoignable » générique : famille, statut, code Discord, appel, que faire ; date de la dernière lecture réussie.
    discord: loaded.ok
      ? { ok: true, syncedAt: loaded.syncedAt, skipped: loaded.skipped, channelCount: channels.length }
      : { ok: false, syncedAt: null, failure: loaded.failure, skipped: 0, channelCount: 0 },
    cards,
    channels: channels.map((c) => ({ id: c.id, name: c.name, botCanPost: c.botCanPost })),
    suitable,
    assessments,
    waivers,
    variables: TEMPLATE_VARIABLES,
    deliveryLabels: DELIVERY_LABELS,
    roles,
    goals,
    incidents,
    failures,
    stats: { sent7d, ok7d, bot: bot.state },
    canReminders: g.ctx.permissions.has('reminders.manage'),
    errorLabels: AUTOMATION_ERROR_LABELS,
  });
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const advancedShape = {
  title: z.string().max(100).nullable().optional(),
  body: z.string().max(800).nullable().optional(),
  color: z.number().int().min(0).max(0xffffff).nullable().optional(),
  mentionRoleIds: z.array(z.string().regex(SNOWFLAKE)).max(5).optional(),
  delivery: z.enum(DELIVERIES).optional(),
  days: z.array(z.number().int().min(1).max(7)).max(7).optional(),
  windowStart: z.string().regex(HHMM).nullable().optional(),
  windowEnd: z.string().regex(HHMM).nullable().optional(),
};

const putSchema = z
  .object({
    enabled: z.boolean().optional(),
    channelId: z.string().regex(SNOWFLAKE).nullable().optional(),
    roleIds: z.array(z.string().regex(SNOWFLAKE)).max(25).optional(),
    params: z.record(z.string().max(40), z.union([z.string().max(40), z.number(), z.boolean()])).optional(),
    ...advancedShape,
    reset: z.boolean().optional(),
    /** Confirmation unique de l'administrateur principal : envoi complet vers un salon non réservé, enregistré avec la configuration. */
    authorizeFull: z.boolean().optional(),
  })
  .strict();

const unknownAutomation = () => apiError(404, 'introuvable', 'Automatisation introuvable.');

/**
 * PUT — configure UNE automatisation. Désactivée par défaut. Activer ou changer le salon revérifie sur Discord que le salon existe,
 * que le bot peut y écrire et qu'il est réservé aux bons rôles ; désactiver n'a pas besoin de Discord.
 */
export async function handlePutAutomation(deps: Deps, req: Request, key: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: MANAGE,
    mutate: true,
    userLimit: { name: 'automation-write', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const def = KEY.test(key) ? getAutomation(key) : undefined;
  if (!def) return unknownAutomation();
  const body = await readJson(req, putSchema, 8192);
  if (!body.ok) return body.response;
  // Réglages avancés : droit dédié (sensible), vérifié côté serveur à chaque requête.
  if (body.data.authorizeFull === true && !g.ctx.isOwner)
    return apiError(403, 'acces_refuse', 'Seul un administrateur principal peut confirmer l’envoi complet vers un salon non réservé.');
  if (touchesAdvanced(body.data) && !g.ctx.permissions.has('automation.advanced'))
    return apiError(403, 'acces_refuse', 'Les réglages avancés sont réservés aux administrateurs autorisés.');
  const advanced = validateAdvanced(def, body.data);
  if (!advanced.ok) return apiError(422, 'donnees_invalides', `Réglage avancé invalide : ${advanced.field}.`);
  // Les rôles de destinataires ou à mentionner : jamais l'identifiant du serveur (@everyone), toujours des rôles existants.
  if (body.data.roleIds?.length && !(await mentionableRoles(deps, body.data.roleIds)))
    return apiError(422, 'donnees_invalides', 'Rôle inconnu ou non autorisé : choisissez un rôle de la liste.');
  if (body.data.mentionRoleIds?.length && !(await mentionableRoles(deps, body.data.mentionRoleIds)))
    return apiError(422, 'donnees_invalides', 'Réglage avancé invalide : rôle à mentionner inconnu.');
  const configs = await listAutomationConfigs(deps.prisma);
  const current = configs.find((c) => c.key === key)!;
  const reset = body.data.reset === true;
  const next = {
    enabled: body.data.enabled ?? current.enabled,
    channelId: body.data.channelId === undefined ? current.channelId : body.data.channelId,
    roleIds: reset ? [] : (body.data.roleIds ?? current.roleIds),
    mentionRoleIds: reset ? [] : (body.data.mentionRoleIds ?? current.mentionRoleIds),
    delivery: reset ? ('full' as const) : (body.data.delivery ?? current.delivery),
    title: reset ? null : body.data.title === undefined ? current.title : body.data.title,
    body: reset ? null : body.data.body === undefined ? current.body : body.data.body,
    color: reset ? null : body.data.color === undefined ? current.color : body.data.color,
  };
  const wantsAuthorize = body.data.authorizeFull === true && next.delivery === 'full' && next.channelId !== null;
  const check = await verifyTarget(
    deps,
    def,
    next,
    body.data.enabled === true ||
      (body.data.channelId !== undefined && body.data.channelId !== current.channelId) ||
      configHashOf(key, next) !== configHashOf(key, current),
    { wantsAuthorize, isOwner: g.ctx.isOwner },
  );
  if (check instanceof Response) return check;
  const { authorizeFull: _confirmed, ...patch } = body.data;
  // Configuration, autorisation d'envoi complet et activation : UNE transaction (tout ou rien).
  const r = await saveAutomationConfig(deps.prisma, actorOf(g), key, patch, deps.now(), {
    authorizeFull: check === 'authorize',
    ...(check === 'authorize' ? { expectedHash: configHashOf(key, next) } : {}),
  });
  if (r.ok) return jsonResponse({ ok: true });
  const messages = {
    unknown_automation: 'Automatisation introuvable.',
    invalid_channel: 'Identifiant de salon invalide.',
    invalid_roles: 'Rôles invalides pour cette automatisation.',
    invalid_advanced: `Réglage avancé invalide${r.field ? ` : ${r.field}` : ''}.`,
    invalid_params: `Réglage invalide${r.field ? ` : ${r.field}` : ''}.`,
    channel_required: 'Choisissez un salon avant d’activer cette automatisation.',
    roles_required: 'Choisissez au moins un rôle concerné avant d’activer cette automatisation.',
    concurrent_change: 'Cette automatisation vient d’être modifiée par quelqu’un d’autre : rechargez la page et recommencez.',
  } as const;
  return apiError(
    r.code === 'concurrent_change' ? 409 : 422,
    r.code === 'concurrent_change' ? 'modification_concurrente' : 'donnees_invalides',
    messages[r.code],
  );
}

/** Rôles à mentionner : tous présents sur le serveur ; l'identifiant du serveur (= @everyone) est toujours refusé. */
async function mentionableRoles(deps: Deps, ids: string[]): Promise<boolean> {
  if (ids.includes(deps.config.guildId)) return false;
  const found = await deps.prisma.discordRole.count({ where: { id: { in: ids }, deletedAt: null } });
  return found === new Set(ids).size;
}

/**
 * Salon et destinataires revérifiés sur Discord (si on active, change de salon ou de contenu). `null` = accepté.
 * Blocages absolus : salon introuvable, droits du bot. Salon non réservé : mode anonyme, ou dérogation valide pour ce contenu précis.
 */
async function verifyTarget(
  deps: Deps,
  def: AutomationDef,
  next: {
    enabled: boolean;
    channelId: string | null;
    roleIds: string[];
    mentionRoleIds: string[];
    delivery: 'full' | 'anonymous';
    title: string | null;
    body: string | null;
    color: number | null;
  },
  needed: boolean,
  who: { wantsAuthorize: boolean; isOwner: boolean },
): Promise<Response | 'authorize' | null> {
  if (!next.channelId || !((needed && next.enabled) || who.wantsAuthorize)) return null;
  const loaded = await loadContextOr503(deps);
  if (!loaded.ok) return loaded.response;
  const verdict = await resolveAutomationTarget(deps.prisma, loaded.ctx, def, next, configHashOf(def.key, next), deps.now());
  if (verdict.ok) return null;
  if (verdict.code === 'audience_not_allowed') {
    // Confirmation unique de l'administrateur principal : l'autorisation est enregistrée avec la configuration.
    if (who.wantsAuthorize) return 'authorize';
    return apiError(
      409,
      'derogation_requise',
      who.isOwner
        ? 'Ce salon n’est pas réservé aux rôles autorisés : confirmez l’envoi complet à l’enregistrement, ou choisissez le mode anonymisé.'
        : 'Ce salon n’est pas réservé aux rôles autorisés : choisissez le mode anonymisé, ou demandez à un administrateur principal de confirmer l’envoi complet.',
    );
  }
  return apiError(409, 'salon_refuse', `${AUTOMATION_ERROR_LABELS[verdict.code]}.`);
}

/** GET — simulateur (13.7) : prochaines occurrences, doublons évités, place restante dans le salon. Lecture seule, rien n'est envoyé. */
export async function handleSimulateAutomation(deps: Deps, req: Request, key: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: VIEW, userLimit: { name: 'automation-simulate', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const sim = KEY.test(key) ? await simulateAutomation(deps.prisma, key, new Date()) : null;
  return sim ? jsonResponse(sim) : unknownAutomation();
}

/** GET — aperçu du message : exemple aux valeurs fictives (jamais de donnée réelle). */
export async function handlePreviewAutomation(deps: Deps, req: Request, key: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: VIEW, userLimit: { name: 'automation-preview', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const site = await deps.prisma.siteSettings.findUnique({ where: { id: 'site' }, select: { displayName: true } });
  const preview = KEY.test(key) ? previewOf(key, site?.displayName ?? 'ROB RUN') : null;
  return preview ? jsonResponse(preview) : unknownAutomation();
}

const previewSchema = z
  .object({
    channelId: z.string().regex(SNOWFLAKE).nullable().optional(),
    roleIds: z.array(z.string().regex(SNOWFLAKE)).max(25).optional(),
    ...advancedShape,
  })
  .strict();

/**
 * POST — aperçu COMPLET avant enregistrement : message tel qu'il serait publié avec les réglages proposés (valeurs fictives, aucune mention
 * réelle), destinataires en clair, avertissements du salon et état de la dérogation. Les champs absents reprennent les réglages enregistrés.
 */
export async function handlePreviewCustomAutomation(deps: Deps, req: Request, key: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: VIEW,
    mutate: true,
    userLimit: { name: 'automation-preview', limit: 60, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const def = KEY.test(key) ? getAutomation(key) : undefined;
  if (!def) return unknownAutomation();
  const body = await readJson(req, previewSchema, 8192);
  if (!body.ok) return body.response;
  const valid = validateAdvanced(def, body.data);
  if (!valid.ok) return apiError(422, 'donnees_invalides', `Réglage avancé invalide : ${valid.field}.`);
  const configs = await listAutomationConfigs(deps.prisma);
  const current = configs.find((c) => c.key === key)!;
  const d = body.data;
  const next = {
    channelId: d.channelId === undefined ? current.channelId : d.channelId,
    roleIds: d.roleIds ?? current.roleIds,
    mentionRoleIds: d.mentionRoleIds ?? current.mentionRoleIds,
    delivery: d.delivery ?? current.delivery,
    title: d.title === undefined ? current.title : d.title,
    body: d.body === undefined ? current.body : d.body,
    color: d.color === undefined ? current.color : d.color,
  };
  const now = deps.now();
  const site = await deps.prisma.siteSettings.findUnique({ where: { id: 'site' }, select: { displayName: true } });
  const message = buildCustomSample(def, site?.displayName ?? 'ROB RUN', next, now);
  const embed = message.embeds[0] as { title: string; description?: string; color: number; fields?: { name: string; value: string }[] };
  const hash = configHashOf(key, next);
  const nameOf = new Map((await deps.prisma.discordRole.findMany({ select: { id: true, name: true } })).map((r) => [r.id, r.name]));
  const loaded = await loadContextOr503(deps);
  let assessment: ReturnType<typeof assessAutomationTarget> | null = null;
  let verdict: Awaited<ReturnType<typeof resolveAutomationTarget>> | null = null;
  let channelName: string | null = null;
  if (loaded.ok && next.channelId) {
    const holders = def.audience.privateToRoles ? [] : await rolesHoldingAll(deps.prisma, def.audience.perms);
    assessment = assessAutomationTarget(loaded.ctx, def, next, holders);
    verdict = await resolveAutomationTarget(deps.prisma, loaded.ctx, def, next, hash, now);
    channelName = describeChannels(loaded.ctx).find((c) => c.id === next.channelId)?.name ?? null;
  }
  return jsonResponse({
    title: embed.title,
    description: embed.description ?? '',
    fields: embed.fields ?? [],
    color: embed.color,
    delivery: next.delivery,
    recipients: {
      channelName,
      concernedRoles: next.roleIds.map((id) => nameOf.get(id) ?? 'Rôle supprimé'),
      mentionedRoles: [...new Set([...next.mentionRoleIds])].map((id) => nameOf.get(id) ?? 'Rôle supprimé'),
    },
    assessment,
    sendAllowed: verdict ? verdict.ok : null,
    fingerprint: hash.slice(0, 12),
    discordAvailable: loaded.ok,
  });
}

const testSchema = z
  .object({
    channelId: z.string().regex(SNOWFLAKE).nullable().optional(),
    roleIds: z.array(z.string().regex(SNOWFLAKE)).max(25).optional(),
    ...advancedShape,
  })
  .strict();

const WAIVER_MESSAGES = {
  not_found: 'Autorisation introuvable.',
  wrong_state: 'Cette autorisation est déjà révoquée.',
} as const;

/**
 * POST — révoque, à tout moment, l'autorisation d'envoi complet d'une automatisation (administrateurs principaux). L'octroi n'a plus de
 * route à part : il est confirmé et enregistré avec la configuration (PUT, `authorizeFull`).
 */
export async function handleWaiverRevoke(deps: Deps, req: Request, key: string, waiverId: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: MANAGE,
    mutate: true,
    userLimit: { name: 'automation-waiver', limit: 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!g.ctx.isOwner) return apiError(403, 'acces_refuse', 'Réservé aux administrateurs principaux.');
  if (!KEY.test(key) || !getAutomation(key)) return unknownAutomation();
  if (!/^[a-z0-9]{20,32}$/.test(waiverId)) return apiError(404, 'introuvable', WAIVER_MESSAGES.not_found);
  const w = await deps.prisma.automationWaiver.findUnique({ where: { id: waiverId }, select: { automationKey: true } });
  if (w?.automationKey !== key) return apiError(404, 'introuvable', WAIVER_MESSAGES.not_found);
  const r = await revokeWaiver(deps.prisma, actorOf(g), waiverId, deps.now());
  if (r.ok) return jsonResponse({ ok: true, id: r.id });
  return apiError(r.code === 'not_found' ? 404 : 409, 'autorisation_refusee', WAIVER_MESSAGES[r.code]);
}

/** POST — envoie le message d'exemple dans le salon (enregistré, ou choisi dans le formulaire), après les contrôles d'un envoi réel. */
export async function handleTestAutomation(deps: Deps, req: Request, key: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: MANAGE,
    mutate: true,
    userLimit: { name: 'automation-test', limit: 6, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!KEY.test(key) || !getAutomation(key)) return unknownAutomation();
  const body = await readJson(req, testSchema, 2048);
  if (!body.ok) return body.response;
  // Mêmes droits que l'enregistrement pour les réglages avancés (titre, texte, couleur, mode, mentions).
  if (touchesAdvanced(body.data) && !g.ctx.permissions.has('automation.advanced'))
    return apiError(403, 'acces_refuse', 'Les réglages avancés sont réservés aux administrateurs autorisés.');
  const r = await sendAutomationTest(
    { prisma: deps.prisma, discord: deps.discord, guildId: deps.config.guildId, now: deps.now, logger: deps.logger },
    actorOf(g),
    key,
    body.data,
  );
  if (r.ok) return jsonResponse({ ok: true });
  // Cause précise (appel, statut HTTP, code Discord) : jamais un simple code.
  const why = r.code === 'rate_limited' || !r.detail ? '' : ` ${r.detail}`;
  if (r.code === 'discord_unavailable') return apiError(503, 'discord_indisponible', `Discord est injoignable pour le moment.${why}`);
  if (r.code === 'not_configured') return apiError(409, 'salon_non_configure', 'Choisissez d’abord un salon.');
  if (r.code === 'rate_limited')
    return apiError(429, 'trop_de_tests', 'Trop de tests récents pour cette automatisation : patientez quelques minutes.');
  return apiError(409, 'test_refuse', `${AUTOMATION_ERROR_LABELS[r.code]}.${why}`);
}

/**
 * GET — diagnostic Discord en LECTURE SEULE (aucun envoi) : jeton, serveur, rôles, salons, puis, pour chaque automatisation, si un envoi
 * serait accepté et sinon pourquoi. Administrateurs de l'automatisation uniquement ; limité en fréquence (appels à Discord).
 */
/**
 * GET — modèles prédéfinis (phase 12.6) : pour chaque automatisation, les conseils (fréquence, seuils, mention), les cinq styles et un
 * indicateur « personnalisée » (appliquer un modèle demande alors une confirmation). Données pures : aucune donnée de membre, aucun envoi.
 */
export async function handleGetAutomationPresets(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: VIEW, userLimit: { name: 'automation-presets', limit: 30, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const configs = new Map((await listAutomationConfigs(deps.prisma)).map((c) => [c.key, c]));
  const items = presetCatalogue().map(({ advice, styles }) => {
    const def = getAutomation(advice.automation)!;
    const cfg = configs.get(def.key);
    return {
      key: def.key,
      label: def.label,
      group: def.group,
      advice,
      recommended: recommendedStyle(def),
      styles,
      customised: cfg ? isCustomised(def, cfg) : false,
      enabled: cfg?.enabled ?? false,
      channelId: cfg?.channelId ?? null,
    };
  });
  return jsonResponse({
    canAdvanced: g.ctx.permissions.has('automation.advanced'),
    canManage: g.ctx.permissions.has('automation.manage'),
    styles: PRESET_STYLES.map((id) => ({ id, ...PRESET_STYLE_LABELS[id] })),
    items,
  });
}

export async function handleAutomationDiagnostic(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: MANAGE, userLimit: { name: 'automation-diagnostic', limit: 6, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const result = await diagnoseAutomations({ prisma: deps.prisma, discord: deps.discord, guildId: deps.config.guildId, now: deps.now });
  const failed = result.steps.filter((s) => !s.ok).map((s) => s.id);
  deps.logger.info('Diagnostic des automatisations', {
    guildId: result.guildId,
    failedSteps: failed,
    automationsInError: result.automations.filter((a) => a.status === 'error').map((a) => a.key),
  });
  return jsonResponse(result);
}

/**
 * POST — « Exécuter maintenant » : envoie le VRAI message (données réelles) dans le salon enregistré, sans attendre l'horaire et même
 * si la programmation est désactivée. Mêmes contrôles qu'un envoi planifié ; tracé dans l'historique et l'audit (acteur nommé).
 */
export async function handleRunAutomationNow(deps: Deps, req: Request, key: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: MANAGE,
    mutate: true,
    userLimit: { name: 'automation-run-now', limit: 6, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!KEY.test(key) || !getAutomation(key)) return unknownAutomation();
  const r = await runAutomationNow(
    { prisma: deps.prisma, discord: deps.discord, guildId: deps.config.guildId, now: deps.now, logger: deps.logger },
    actorOf(g),
    key,
  );
  if (r.ok && r.outcome === 'sent') return jsonResponse({ ok: true, outcome: 'sent', runId: r.runId });
  if (r.ok)
    return jsonResponse({ ok: true, outcome: 'nothing', runId: r.runId, message: 'Rien à signaler : aucun message n’a été envoyé.' });
  if (r.code === 'already_running')
    return apiError(
      409,
      'execution_en_cours',
      'Une exécution vient d’être lancée pour cette automatisation : patientez quelques secondes.',
    );
  if (r.code === 'not_configured') return apiError(409, 'salon_non_configure', 'Choisissez d’abord un salon.');
  if (r.code === 'unknown' && !r.runId) return unknownAutomation();
  const why = r.detail ? ` ${r.detail}` : '';
  if (r.code === 'discord_unavailable') return apiError(503, 'discord_indisponible', `Discord est injoignable pour le moment.${why}`);
  if (r.code === 'rate_limited')
    return apiError(
      429,
      'trop_de_messages',
      `${AUTOMATION_ERROR_LABELS.rate_limited.replace(' : envoi différé', '')} : patientez avant de relancer.`,
    );
  return apiError(409, 'execution_refusee', `${AUTOMATION_ERROR_LABELS[r.code]}.${why}`);
}

/** POST — relance les exécutions en échec des dernières 24 h (un message déjà envoyé n'est jamais renvoyé). */
export async function handleRetryAutomation(deps: Deps, req: Request, key: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: MANAGE,
    mutate: true,
    userLimit: { name: 'automation-retry', limit: 10, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!KEY.test(key) || !getAutomation(key)) return unknownAutomation();
  return jsonResponse(await retryFailedRuns(deps.prisma, actorOf(g), key, deps.now()));
}

/** GET — historique des exécutions. ?key= &status= &page= &quiet=1 (inclut les créneaux « rien à signaler »). */
export async function handleAutomationRuns(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: VIEW, userLimit: { name: 'automation-runs', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const q = new URL(req.url).searchParams;
  const key = q.get('key');
  const status = q.get('status');
  const page = Number(q.get('page') ?? '1');
  if (
    (key && !(KEY.test(key) && getAutomation(key))) ||
    (status && !['PENDING', 'SENT', 'SKIPPED', 'FAILED'].includes(status)) ||
    !Number.isInteger(page) ||
    page < 1
  )
    return apiError(400, 'requete_invalide', 'Paramètres invalides.');
  return jsonResponse(
    await listAutomationRuns(deps.prisma, {
      automationKey: key ?? undefined,
      status: (status as 'PENDING' | 'SENT' | 'SKIPPED' | 'FAILED' | null) ?? undefined,
      page,
      includeQuiet: q.get('quiet') === '1',
    }),
  );
}

const goalSchema = z
  .object({
    scope: z.enum(GOAL_SCOPES),
    roleId: z.string().regex(SNOWFLAKE).nullable().optional(),
    period: z.enum(GOAL_PERIODS),
    targetAmount: z.string().regex(/^\d{1,16}$/),
  })
  .strict();

/** PUT — fixe l'objectif actif d'un rôle (ou collectif) pour une période. Droit dédié, sensible ; aucun effet automatique sur les membres. */
export async function handlePutGoal(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: GOALS,
    mutate: true,
    userLimit: { name: 'automation-goal', limit: 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, goalSchema, 1024);
  if (!body.ok) return body.response;
  if (body.data.scope === 'ROLE') {
    const role = body.data.roleId
      ? await deps.prisma.discordRole.findUnique({ where: { id: body.data.roleId }, select: { id: true } })
      : null;
    if (!role) return apiError(422, 'role_invalide', 'Choisissez un rôle du serveur.');
  } else if (body.data.roleId) return apiError(422, 'role_invalide', 'Un objectif collectif ne cible aucun rôle.');
  const r = await saveGoal(deps.prisma, actorOf(g), body.data);
  if (r.ok) return jsonResponse({ goal: r.goal });
  return apiError(422, 'donnees_invalides', r.message ?? 'Objectif invalide.');
}

/** POST — désactive un objectif (jamais supprimé). */
export async function handleDeactivateGoal(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: GOALS,
    mutate: true,
    userLimit: { name: 'automation-goal', limit: 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!/^[a-z0-9]{20,32}$/.test(id)) return apiError(404, 'introuvable', 'Objectif introuvable.');
  const r = await deactivateGoal(deps.prisma, actorOf(g), id);
  return r.ok ? jsonResponse({ ok: true }) : apiError(404, 'introuvable', 'Objectif introuvable ou déjà désactivé.');
}
