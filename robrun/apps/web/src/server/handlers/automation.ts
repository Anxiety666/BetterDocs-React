import 'server-only';
import {
  AUTOMATION_ERROR_LABELS,
  AUTOMATIONS,
  automationTargetVerdictFor,
  countRecentAutomationFailures,
  deactivateGoal,
  describeChannels,
  getAutomation,
  getAutomationOverview,
  GOAL_PERIODS,
  GOAL_SCOPES,
  listAutomationConfigs,
  listAutomationRuns,
  listGoals,
  listTechnicalIncidents,
  previewOf,
  retryFailedRuns,
  rolesHoldingAll,
  saveAutomationConfig,
  saveGoal,
  sendAutomationTest,
  type AutomationDef,
  type TargetVerdict,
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

const verdictMessage = (v: Extract<TargetVerdict, { ok: false }>): string =>
  `${AUTOMATION_ERROR_LABELS[v.code]}${v.leaks.length ? ` (${v.leaks.slice(0, 5).join(', ')})` : ''}.`;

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
  const channels = loaded.ok ? describeChannels(loaded.ctx) : [];
  const suitable: Record<string, string[]> = {};
  if (loaded.ok) {
    const holders = new Map<string, string[]>();
    for (const def of AUTOMATIONS) {
      const signature = def.audience.perms.join('+');
      if (!holders.has(signature)) holders.set(signature, await rolesHoldingAll(deps.prisma, def.audience.perms));
      const cfg = cards.find((c) => c.key === def.key)!;
      suitable[def.key] = channels
        .filter((c) => automationTargetVerdictFor(loaded.ctx, def, { channelId: c.id, roleIds: cfg.roleIds }, holders.get(signature)!).ok)
        .map((c) => c.id);
    }
  }
  return jsonResponse({
    canManage: g.ctx.permissions.has('automation.manage'),
    canGoals: g.ctx.permissions.has('automation.goals'),
    available: loaded.ok,
    cards,
    channels: channels.map((c) => ({ id: c.id, name: c.name, botCanPost: c.botCanPost })),
    suitable,
    roles,
    goals,
    incidents,
    failures,
    errorLabels: AUTOMATION_ERROR_LABELS,
  });
}

const putSchema = z
  .object({
    enabled: z.boolean().optional(),
    channelId: z.string().regex(SNOWFLAKE).nullable().optional(),
    roleIds: z.array(z.string().regex(SNOWFLAKE)).max(25).optional(),
    params: z.record(z.string().max(40), z.union([z.string().max(40), z.number(), z.boolean()])).optional(),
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
  const body = await readJson(req, putSchema, 4096);
  if (!body.ok) return body.response;
  const configs = await listAutomationConfigs(deps.prisma);
  const current = configs.find((c) => c.key === key)!;
  const next = {
    enabled: body.data.enabled ?? current.enabled,
    channelId: body.data.channelId === undefined ? current.channelId : body.data.channelId,
    roleIds: body.data.roleIds ?? current.roleIds,
  };
  const check = await verifyTarget(
    deps,
    def,
    next,
    body.data.enabled === true || (body.data.channelId !== undefined && body.data.channelId !== current.channelId),
  );
  if (check) return check;
  const r = await saveAutomationConfig(deps.prisma, actorOf(g), key, body.data, deps.now());
  if (r.ok) return jsonResponse({ ok: true });
  const messages = {
    unknown_automation: 'Automatisation introuvable.',
    invalid_channel: 'Identifiant de salon invalide.',
    invalid_roles: 'Rôles invalides pour cette automatisation.',
    invalid_params: `Réglage invalide${r.field ? ` : ${r.field}` : ''}.`,
    channel_required: 'Choisissez un salon avant d’activer cette automatisation.',
    roles_required: 'Choisissez au moins un rôle concerné avant d’activer cette automatisation.',
  } as const;
  return apiError(422, 'donnees_invalides', messages[r.code]);
}

/** Salon et destinataires revérifiés sur Discord (seulement si on active ou change de salon). `null` = accepté. */
async function verifyTarget(
  deps: Deps,
  def: AutomationDef,
  next: { enabled: boolean; channelId: string | null; roleIds: string[] },
  needed: boolean,
): Promise<Response | null> {
  if (!needed || !next.enabled || !next.channelId) return null;
  const loaded = await loadContextOr503(deps);
  if (!loaded.ok) return loaded.response;
  const holders = await rolesHoldingAll(deps.prisma, def.audience.perms);
  const verdict = automationTargetVerdictFor(loaded.ctx, def, next, holders);
  return verdict.ok ? null : apiError(409, 'salon_refuse', verdictMessage(verdict));
}

/** GET — aperçu du message : exemple aux valeurs fictives (jamais de donnée réelle). */
export async function handlePreviewAutomation(deps: Deps, req: Request, key: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: VIEW, userLimit: { name: 'automation-preview', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const site = await deps.prisma.siteSettings.findUnique({ where: { id: 'site' }, select: { displayName: true } });
  const preview = KEY.test(key) ? previewOf(key, site?.displayName ?? 'ROB RUN') : null;
  return preview ? jsonResponse(preview) : unknownAutomation();
}

const testSchema = z
  .object({
    channelId: z.string().regex(SNOWFLAKE).nullable().optional(),
    roleIds: z.array(z.string().regex(SNOWFLAKE)).max(25).optional(),
  })
  .strict();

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
  const r = await sendAutomationTest(
    { prisma: deps.prisma, discord: deps.discord, guildId: deps.config.guildId, now: deps.now },
    actorOf(g),
    key,
    body.data,
  );
  if (r.ok) return jsonResponse({ ok: true });
  if (r.code === 'discord_unavailable') return apiError(503, 'discord_indisponible', 'Discord est injoignable pour le moment.');
  if (r.code === 'not_configured') return apiError(409, 'salon_non_configure', 'Choisissez d’abord un salon.');
  if (r.code === 'rate_limited')
    return apiError(429, 'trop_de_tests', 'Trop de tests récents pour cette automatisation : patientez quelques minutes.');
  return apiError(409, 'test_refuse', AUTOMATION_ERROR_LABELS[r.code]);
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
