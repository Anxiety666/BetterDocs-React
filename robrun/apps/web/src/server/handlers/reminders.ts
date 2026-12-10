import 'server-only';
import {
  enqueueReminders,
  getReminderSettings,
  MAX_BATCH,
  previewReminder,
  reminderHistory,
  reminderOverview,
  REMINDER_MAX_CUSTOM,
  REMINDER_DEFAULTS,
  saveReminderSettings,
  validateReminderText,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';
import { readJson } from './http';

/**
 * Rappels privés (phase 11). Le site ne contacte jamais Discord ici : il met les rappels en file, le bot les envoie un par un après
 * avoir revérifié le droit de l'acteur. Permission dédiée sensible `reminders.manage` (jamais accordée automatiquement).
 */
/** La liste est nominative : `members.view` est exigé EN PLUS (même règle que l'annuaire). */
const MANAGE = ['admin.access', 'reminders.manage', 'members.view'] as const;

const actorOf = (g: { ctx: { user: { id: string; discordId: string; username: string } }; ip: string }) => ({
  userId: g.ctx.user.id,
  discordId: g.ctx.user.discordId,
  username: g.ctx.user.username,
  ip: g.ip,
});

const siteName = async (deps: Deps) =>
  (await deps.prisma.siteSettings.findUnique({ where: { id: 'site' }, select: { displayName: true } }))?.displayName ?? 'ROB RUN';

/** GET — membres concernés, réglages, historique. Aucun identifiant Discord n'est renvoyé. */
export async function handleGetReminders(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: MANAGE });
  if (!g.ok) return g.response;
  const now = deps.now();
  const [overview, history] = await Promise.all([reminderOverview(deps.prisma, now), reminderHistory(deps.prisma, 60)]);
  return jsonResponse({
    ...overview,
    history,
    limits: { maxBatch: MAX_BATCH, maxCustomLength: REMINDER_MAX_CUSTOM },
    siteLinked: !!deps.config.appOrigin,
  });
}

const sendSchema = z.object({
  userIds: z.array(z.string().min(1).max(40)).min(1).max(200),
  confirmCount: z.number().int().min(0).max(1000),
});

/** POST — met en file un rappel privé par membre sélectionné (confirmation du nombre exigée). */
export async function handleSendReminders(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: MANAGE,
    mutate: true,
    userLimit: { name: 'reminders-send', limit: 6, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, sendSchema, 16_384);
  if (!body.ok) return body.response;
  const r = await enqueueReminders({ prisma: deps.prisma, now: deps.now }, actorOf(g), body.data.userIds, body.data.confirmCount);
  if (!r.ok) {
    if (r.code === 'count_mismatch')
      return apiError(409, 'nombre_different', 'Le nombre de destinataires confirmé ne correspond pas à la sélection.');
    if (r.code === 'too_many') return apiError(422, 'trop_de_destinataires', `Au plus ${MAX_BATCH} destinataires par envoi.`);
    if (r.code === 'daily_limit')
      return apiError(429, 'limite_quotidienne', 'La limite quotidienne de rappels est atteinte : réessayez demain.');
    return apiError(422, 'aucun_destinataire', 'Sélectionnez au moins un membre.');
  }
  deps.logger.info('Rappels privés mis en file', { queued: r.queued, skipped: r.skipped });
  return jsonResponse({ ok: true, queued: r.queued, skipped: r.skipped, batchId: r.batchId });
}

const settingsSchema = z
  .object({
    autoEnabled: z.boolean(),
    minIntervalDays: z.number().int(),
    maxReminders: z.number().int(),
    graceDays: z.number().int(),
    customMessage: z
      .string()
      .max(REMINDER_MAX_CUSTOM + 200)
      .nullable(),
  })
  .partial()
  .strict();

/** PUT — réglages : message, délais, envoi automatique (désactivé par défaut). */
export async function handlePutReminderSettings(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: MANAGE,
    mutate: true,
    userLimit: { name: 'reminders-settings', limit: 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, settingsSchema, 8192);
  if (!body.ok) return body.response;
  const r = await saveReminderSettings(deps.prisma, actorOf(g), body.data, deps.now());
  if (!r.ok) return apiError(422, 'donnees_invalides', r.message);
  return jsonResponse({ ok: true, settings: r.settings });
}

const previewSchema = z
  .object({
    message: z
      .string()
      .max(REMINDER_MAX_CUSTOM + 200)
      .nullable()
      .optional(),
  })
  .strict();

/** POST — aperçu du message privé (pseudo d'exemple), sans aucun envoi. */
export async function handlePreviewReminder(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: MANAGE,
    mutate: true,
    userLimit: { name: 'reminders-preview', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, previewSchema, 4096);
  if (!body.ok) return body.response;
  if (body.data.message) {
    const bad = validateReminderText(body.data.message);
    if (bad) return apiError(422, 'donnees_invalides', bad);
  }
  const row = await getReminderSettings(deps.prisma);
  const settings = row ? { ...REMINDER_DEFAULTS, customMessage: row.customMessage } : REMINDER_DEFAULTS;
  const message = previewReminder(
    settings,
    await siteName(deps),
    deps.config.appOrigin,
    g.ctx.user.globalName ?? g.ctx.user.username,
    body.data.message === undefined ? undefined : body.data.message,
  );
  return jsonResponse({ ok: true, message });
}
