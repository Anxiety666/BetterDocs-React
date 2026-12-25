import 'server-only';
import {
  applyWorkshopTemplate,
  AUTO_STOP_AFTER,
  AUTOMATIONS,
  AUTOMATION_ERROR_LABELS,
  buildWorkshopPreview,
  CONDITION_KINDS,
  deleteWorkshopTemplate,
  detectIssues,
  DISCORD_BANNERS,
  duplicatePresentation,
  explainRule,
  exportConfiguration,
  getAutomation,
  getAutomationConfig,
  getSmart,
  importConfiguration,
  listAutomationRuns,
  listWorkshopTemplates,
  notifications,
  parseExport,
  parseWorkshop,
  PRIORITIES,
  PRIORITY_LABELS,
  resumeAutomation,
  saveSmart,
  saveWorkshopTemplate,
  setArchived,
  simulateAutomation,
  SITE_LINKS,
  superviseAutomations,
  TEMPLATE_VARIABLES,
  MAX_WORKSHOP_BUTTONS,
  MAX_WORKSHOP_FIELDS,
  ERROR_ADVICE,
  type Workshop,
} from '@robrun/core';
import { z } from 'zod';
import manifest from '@/lib/game-icons.manifest.json';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';
import { readJson } from './http';

const VIEW = ['admin.access', 'automation.view'] as const;
const MANAGE = ['admin.access', 'automation.manage'] as const;
const KEY = /^[a-z_]{3,40}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const ICONS = new Set<string>(manifest.available);

const actorOf = (g: { ctx: { user: { discordId: string; username: string } }; ip: string }) => ({
  discordId: g.ctx.user.discordId,
  username: g.ctx.user.username,
  ip: g.ip,
});
const unknown = () => apiError(404, 'introuvable', 'Automatisation introuvable.');

/** Vignette : seulement une icône du catalogue (jamais un nom libre). */
function thumbnailOk(w: Workshop): boolean {
  return w.thumbnail === null || ICONS.has(w.thumbnail);
}

/**
 * GET — tableau de supervision SMART : une ligne par automatisation (état, échecs, arrêt automatique expliqué, prochaine exécution), catalogues
 * de l'éditeur (conditions, bannières, liens, icônes, variables) et modèles enregistrés. Lecture seule, aucune donnée de membre.
 * Effet de bord volontaire et sûr : l'arrêt automatique crée UNE notification d'alerte (dédoublonnée) pour l'administrateur qui consulte.
 */
export async function handleSmartOverview(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: VIEW,
    consider: ['automation.manage', 'automation.advanced'],
    userLimit: { name: 'automation-smart', limit: 60, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const now = deps.now();
  const [rows, templates] = await Promise.all([superviseAutomations(deps.prisma, now), listWorkshopTemplates(deps.prisma)]);
  const canManage = g.ctx.permissions.has('automation.manage');
  if (canManage) {
    for (const r of rows.filter((x) => x.state === 'stopped' && x.autoStop)) {
      await notifications
        .notify(deps.prisma, {
          userId: g.ctx.user.id,
          category: 'AUTOMATION',
          priority: 'HIGH',
          title: `Automatisation arrêtée : ${r.label}`,
          body: `${r.autoStop!.label}. ${r.autoStop!.advice}`,
          href: '/admin/automatisation/studio',
          dedupeKey: `automation-stop:${r.key}:${new Date(r.autoStop!.at).getTime()}`,
          groupKey: 'automation-stop',
        })
        .catch(() => undefined);
    }
  }
  const mine = new Map(AUTOMATIONS.map((a) => [a.key, a]));
  return jsonResponse({
    canManage,
    canAdvanced: g.ctx.permissions.has('automation.advanced'),
    autoStopAfter: AUTO_STOP_AFTER,
    rows: rows.map((r) => ({ ...r, schedule: mine.get(r.key)!.schedule, description: mine.get(r.key)!.description })),
    templates: templates.map((t) => ({ id: t.id, name: t.name, workshop: t.workshop, createdAt: t.createdAt.toISOString() })),
    catalogue: {
      conditionKinds: CONDITION_KINDS,
      priorities: PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p] })),
      banners: DISCORD_BANNERS,
      siteLinks: SITE_LINKS,
      icons: manifest.available,
      variables: TEMPLATE_VARIABLES,
      limits: { fields: MAX_WORKSHOP_FIELDS, buttons: MAX_WORKSHOP_BUTTONS },
    },
    errorLabels: AUTOMATION_ERROR_LABELS,
    errorAdvice: ERROR_ADVICE,
  });
}

/** GET — dossier d'UNE automatisation : réglages SMART, règle expliquée, simulation, export sans secret, historique récent. */
export async function handleSmartGet(deps: Deps, req: Request, automation: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: VIEW, userLimit: { name: 'automation-smart', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const def = KEY.test(automation) ? getAutomation(automation) : undefined;
  if (!def) return unknown();
  const now = deps.now();
  const [smart, cfg, simulation, exported, runs] = await Promise.all([
    getSmart(deps.prisma, automation),
    getAutomationConfig(deps.prisma, automation),
    simulateAutomation(deps.prisma, automation, now),
    exportConfiguration(deps.prisma, automation),
    listAutomationRuns(deps.prisma, { automationKey: automation, page: 1, includeQuiet: true }),
  ]);
  if (!smart || !cfg) return unknown();
  const ruleCfg = { params: cfg.params, days: cfg.days, windowStart: cfg.windowStart, windowEnd: cfg.windowEnd };
  return jsonResponse({
    key: automation,
    label: def.label,
    smart: {
      ...omitUpdatedBy(smart),
      archivedAt: smart.archivedAt?.toISOString() ?? null,
      autoStoppedAt: smart.autoStoppedAt?.toISOString() ?? null,
    },
    config: {
      enabled: cfg.enabled,
      channelId: cfg.channelId,
      title: cfg.title,
      body: cfg.body,
      color: cfg.color,
      delivery: cfg.delivery,
      days: cfg.days,
      windowStart: cfg.windowStart,
      windowEnd: cfg.windowEnd,
      params: cfg.params,
    },
    rule: explainRule(def, ruleCfg, smart),
    issues: detectIssues(def, ruleCfg, smart),
    simulation,
    export: exported,
    runs: runs.items.slice(0, 20),
  });
}

const condition = z.record(z.string().max(20), z.unknown());
const patchSchema = z
  .object({
    displayName: z.string().max(80).nullable().optional(),
    description: z.string().max(300).nullable().optional(),
    priority: z.enum(PRIORITIES).optional(),
    maxRuns: z.number().int().min(1).max(100000).nullable().optional(),
    quietStart: z.string().regex(HHMM).nullable().optional(),
    quietEnd: z.string().regex(HHMM).nullable().optional(),
    conditionMode: z.enum(['AND', 'OR']).optional(),
    conditions: z.array(condition).max(8).optional(),
    workshop: z.record(z.string().max(20), z.unknown()).optional(),
  })
  .strict();

const FIELD_MESSAGES: Record<string, string> = {
  displayName: 'Nom invalide (1 à 80 caractères).',
  description: 'Description trop longue (300 caractères au plus).',
  priority: 'Priorité inconnue.',
  maxRuns: 'Nombre maximal d’envois invalide.',
  quietStart: 'Heures silencieuses invalides (deux heures différentes, ou aucune).',
  conditionMode: 'Combinaison inconnue (ET / OU).',
  conditions: 'Condition invalide ou configuration qui ne s’exécuterait jamais.',
};
const fieldMessage = (field?: string) =>
  field?.startsWith('workshop')
    ? `Atelier invalide : ${field.replace('workshop.', '')}.`
    : (FIELD_MESSAGES[field ?? ''] ?? 'Réglage invalide.');

/** PUT — enregistre les réglages SMART (et l'atelier de message). L'atelier exige `automation.advanced`, comme les textes personnalisés. */
export async function handleSmartPut(deps: Deps, req: Request, automation: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: MANAGE,
    mutate: true,
    userLimit: { name: 'automation-write', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!KEY.test(automation) || !getAutomation(automation)) return unknown();
  const body = await readJson(req, patchSchema, 16_384);
  if (!body.ok) return body.response;
  if (body.data.workshop !== undefined) {
    if (!g.ctx.permissions.has('automation.advanced'))
      return apiError(403, 'acces_refuse', 'L’atelier de message est réservé aux administrateurs autorisés (réglages avancés).');
    const w = parseWorkshop(body.data.workshop);
    if (!w.ok) return apiError(422, 'donnees_invalides', fieldMessage(`workshop.${w.field}${w.reason ? ` (${w.reason})` : ''}`));
    if (!thumbnailOk(w.workshop)) return apiError(422, 'donnees_invalides', 'Vignette inconnue : choisissez une icône de la liste.');
  }
  const cfg = await getAutomationConfig(deps.prisma, automation);
  if (!cfg) return unknown();
  const r = await saveSmart(deps.prisma, actorOf(g), automation, body.data, cfg);
  if (!r.ok) {
    if (r.code === 'unknown_automation') return unknown();
    const issue = r.issues?.find((i) => i.level === 'error');
    return apiError(422, 'donnees_invalides', issue?.message ?? fieldMessage(r.field));
  }
  return jsonResponse({ ok: true, issues: r.issues });
}

const actionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('archive') }).strict(),
  z.object({ action: z.literal('restore') }).strict(),
  z.object({ action: z.literal('resume') }).strict(),
  z.object({ action: z.literal('duplicate'), to: z.string().regex(KEY) }).strict(),
  z.object({ action: z.literal('import'), data: z.unknown() }).strict(),
  z.object({ action: z.literal('apply_template'), templateId: z.string().min(1).max(60) }).strict(),
]);

const TRANSFER_MESSAGES: Record<string, string> = {
  wrong_automation: 'Ce fichier concerne une autre automatisation.',
  advanced_required: 'Ce contenu personnalise les messages : il exige les réglages avancés.',
  unknown_automation: 'Automatisation introuvable.',
  invalid: 'Configuration invalide ou qui ne s’exécuterait jamais.',
  invalid_params: 'Un paramètre du fichier est invalide.',
  invalid_advanced: 'Un réglage avancé du fichier est invalide.',
};

/** POST — actions de cycle de vie : archiver, restaurer, reprendre après arrêt, dupliquer, importer, appliquer un modèle. Jamais d'activation. */
export async function handleSmartAction(deps: Deps, req: Request, automation: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: MANAGE,
    mutate: true,
    userLimit: { name: 'automation-write', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!KEY.test(automation) || !getAutomation(automation)) return unknown();
  const body = await readJson(req, actionSchema, 65_536);
  if (!body.ok) return body.response;
  const actor = actorOf(g);
  const now = deps.now();
  const advanced = g.ctx.permissions.has('automation.advanced');
  const d = body.data;
  if (d.action === 'archive' || d.action === 'restore') {
    await setArchived(deps.prisma, actor, automation, d.action === 'archive', now);
    return jsonResponse({ ok: true });
  }
  if (d.action === 'resume') {
    const r = await resumeAutomation(deps.prisma, actor, automation);
    return r.ok ? jsonResponse({ ok: true, wasStopped: r.wasStopped }) : unknown();
  }
  if (d.action === 'duplicate') {
    if (!getAutomation(d.to)) return unknown();
    const r = await duplicatePresentation(deps.prisma, actor, automation, d.to, now, advanced);
    if (!r.ok)
      return apiError(
        r.code === 'advanced_required' ? 403 : 422,
        r.code === 'advanced_required' ? 'acces_refuse' : 'donnees_invalides',
        TRANSFER_MESSAGES[r.code] ?? 'Duplication impossible.',
      );
    return jsonResponse({ ok: true, issues: r.issues });
  }
  if (d.action === 'import') {
    const parsed = parseExport(d.data);
    if (!parsed.ok) return apiError(422, 'donnees_invalides', `Fichier invalide : ${parsed.field}.`);
    if (!thumbnailOk(parsed.data.smart.workshop)) return apiError(422, 'donnees_invalides', 'Fichier invalide : vignette inconnue.');
    const r = await importConfiguration(deps.prisma, actor, automation, parsed.data, now, advanced);
    if (!r.ok) {
      const issue = r.issues?.find((i) => i.level === 'error');
      return apiError(
        r.code === 'advanced_required' ? 403 : 422,
        r.code === 'advanced_required' ? 'acces_refuse' : 'donnees_invalides',
        issue?.message ?? TRANSFER_MESSAGES[r.code] ?? 'Import impossible.',
      );
    }
    return jsonResponse({ ok: true, issues: r.issues });
  }
  // apply_template
  if (!advanced) return apiError(403, 'acces_refuse', 'Les modèles de message exigent les réglages avancés.');
  const templates = await listWorkshopTemplates(deps.prisma);
  const tpl = templates.find((t) => t.id === d.templateId);
  const cfg = await getAutomationConfig(deps.prisma, automation);
  if (!tpl || !cfg) return apiError(404, 'introuvable', 'Modèle introuvable.');
  const r = await applyWorkshopTemplate(deps.prisma, actor, automation, tpl, cfg);
  return r.ok ? jsonResponse({ ok: true }) : apiError(422, 'donnees_invalides', 'Modèle inapplicable.');
}

const previewSchema = z
  .object({
    workshop: z.record(z.string().max(20), z.unknown()).optional(),
    title: z.string().max(100).nullable().optional(),
    body: z.string().max(800).nullable().optional(),
    color: z.number().int().min(0).max(0xffffff).nullable().optional(),
    delivery: z.enum(['full', 'anonymous']).optional(),
  })
  .strict();

/** POST — aperçu IMMÉDIAT de l'atelier : message construit par les vrais constructeurs (valeurs fictives, aucune mention, rien d'envoyé). */
export async function handleSmartPreview(deps: Deps, req: Request, automation: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: VIEW,
    mutate: true,
    userLimit: { name: 'automation-preview', limit: 120, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const def = KEY.test(automation) ? getAutomation(automation) : undefined;
  if (!def) return unknown();
  const body = await readJson(req, previewSchema, 16_384);
  if (!body.ok) return body.response;
  const cfg = await getAutomationConfig(deps.prisma, automation);
  const smart = await getSmart(deps.prisma, automation);
  if (!cfg || !smart) return unknown();
  const w = body.data.workshop === undefined ? { ok: true as const, workshop: smart.workshop } : parseWorkshop(body.data.workshop);
  if (!w.ok) return apiError(422, 'donnees_invalides', fieldMessage(`workshop.${w.field}${w.reason ? ` (${w.reason})` : ''}`));
  if (!thumbnailOk(w.workshop)) return apiError(422, 'donnees_invalides', 'Vignette inconnue : choisissez une icône de la liste.');
  const site = await deps.prisma.siteSettings.findUnique({ where: { id: 'site' }, select: { displayName: true } });
  const custom = {
    title: body.data.title === undefined ? cfg.title : body.data.title,
    body: body.data.body === undefined ? cfg.body : body.data.body,
    color: body.data.color === undefined ? cfg.color : body.data.color,
    mentionRoleIds: [],
    delivery: body.data.delivery ?? cfg.delivery,
  };
  const preview = buildWorkshopPreview(def, custom, w.workshop, {
    siteName: site?.displayName ?? 'ROB RUN',
    siteUrl: deps.config.appOrigin,
    now: deps.now(),
  });
  return jsonResponse({ message: preview.body, issues: preview.issues, siteUrl: deps.config.appOrigin });
}

const templateSchema = z.object({ name: z.string().min(1).max(60), workshop: z.record(z.string().max(20), z.unknown()) }).strict();

/** POST/DELETE — modèles de message enregistrables (réglages avancés exigés). */
export async function handleWorkshopTemplateSave(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: [...MANAGE, 'automation.advanced'],
    mutate: true,
    userLimit: { name: 'automation-write', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, templateSchema, 16_384);
  if (!body.ok) return body.response;
  const w = parseWorkshop(body.data.workshop);
  if (w.ok && !thumbnailOk(w.workshop)) return apiError(422, 'donnees_invalides', 'Vignette inconnue : choisissez une icône de la liste.');
  const r = await saveWorkshopTemplate(deps.prisma, actorOf(g), body.data.name, body.data.workshop);
  if (r.ok) return jsonResponse({ ok: true, id: r.id });
  const messages = {
    invalid_name: 'Nom invalide (1 à 60 caractères).',
    invalid: `Atelier invalide : ${r.field ?? ''}.`,
    exists: 'Un modèle porte déjà ce nom.',
    limit: 'Nombre maximal de modèles atteint (100).',
  } as const;
  return apiError(r.code === 'exists' ? 409 : 422, r.code === 'exists' ? 'existe_deja' : 'donnees_invalides', messages[r.code]);
}

export async function handleWorkshopTemplateDelete(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: [...MANAGE, 'automation.advanced'],
    mutate: true,
    userLimit: { name: 'automation-write', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!/^[a-z0-9]{10,40}$/.test(id)) return apiError(404, 'introuvable', 'Modèle introuvable.');
  return (await deleteWorkshopTemplate(deps.prisma, actorOf(g), id))
    ? jsonResponse({ ok: true })
    : apiError(404, 'introuvable', 'Modèle introuvable.');
}

/** L'identifiant Discord du dernier modificateur n'est jamais renvoyé (l'interface ne l'utilise pas). */
function omitUpdatedBy<T extends { updatedBy?: unknown }>(smart: T): Omit<T, 'updatedBy'> {
  const { updatedBy: _omitted, ...safe } = smart;
  void _omitted;
  return safe;
}
