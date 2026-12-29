import 'server-only';
import { z } from 'zod';
import {
  AUTONOMY_LABELS,
  AUTO_KINDS,
  AUTO_KIND_LABELS,
  applyFinding,
  dismissFinding,
  listFindings,
  AUTOPILOT_MODES,
  MODE_LABELS,
  analyzeServer,
  applyPlan,
  detectAutopilotIssues,
  getDashboard,
  getDeferredAutomations,
  getOperationsReport,
  listAutomationConfigs,
  reportToText,
  summarizeWaves,
  repairAssociations,
  restoreSnapshot,
  runMaintenance,
  saveAutopilotSettings,
  suspendAll,
  createSnapshot,
  type AutopilotSettingsPatch,
  type CategoryId,
  type CenterFailure,
  type PermissionKey,
  type PlanCustomization,
} from '@robrun/core';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';
import { actorOf, centerDeps, hasPerm, refuse } from './discord-center';
import { readJson } from './http';

/**
 * SMART AUTOPILOT (phase 13.7.7) : `GET|POST /api/admin/autopilot/<action>`. Aucune permission nouvelle : consulter = `automation.view` +
 * `discord.channels.manage` ; appliquer/restaurer/suspendre/réparer = `automation.manage` + `discord.channels.manage` ; textes, couleurs,
 * jours et plages (réglages avancés) = `automation.advanced`. `guardApi` est appelé pour CHAQUE requête avec vérification de rôle EN
 * DIRECT ; le cœur revérifie ensuite les droits Discord de l'administrateur ET du bot et l'interrupteur d'écriture du SERVER MANAGER.
 */
const KEY = z
  .string()
  .min(16)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);
const MODE = z.enum(AUTOPILOT_MODES);
const SLOTS = z.array(z.string().regex(/^[a-z0-9-]{1,40}$/)).max(30);
const SLOT_ID = z.string().regex(/^[a-z0-9-]{1,40}$/);
const AUTO_KEY = z.string().regex(/^[a-z0-9_]{1,60}$/);
const few = <T extends z.ZodType>(v: T) => z.record(z.string().max(60), v).refine((o) => Object.keys(o).length <= 60);
/** Personnalisation du plan : rien n'est cru sur parole, le cœur revalide chaque choix (regroupement, salon, nom, fréquence). */
const customBody = z
  .object({
    exclude: z.array(AUTO_KEY).max(60).default([]),
    include: z.array(AUTO_KEY).max(60).default([]),
    rename: few(z.string().min(1).max(60)).default({}),
    bind: few(z.string().regex(/^\d{15,25}$/)).default({}),
    group: few(SLOT_ID).default({}),
    params: few(z.record(z.string().max(40), z.union([z.string().max(20), z.number(), z.boolean()]))).default({}),
  })
  .strict();
const planBody = z.object({ mode: MODE.optional(), optionalSlots: SLOTS.optional(), custom: customBody.optional() }).strict();

type Out = CenterFailure | ({ ok: true } & Record<string, unknown>);
const VIEW: readonly PermissionKey[] = ['automation.view', 'discord.channels.manage'];
const MANAGE: readonly PermissionKey[] = ['automation.manage', 'discord.channels.manage'];

interface Ctx {
  deps: Deps;
  g: Extract<Awaited<ReturnType<typeof guardApi>>, { ok: true }>;
  body: unknown;
}
interface Action {
  method: 'GET' | 'POST';
  perms: readonly PermissionKey[];
  body?: z.ZodType;
  run: (c: Ctx) => Promise<Out>;
}
const cd = (c: Ctx) => centerDeps(c.deps);
const bodyOf = <T>(c: Ctx) => c.body as T;
const isFail = (x: unknown): x is CenterFailure => typeof x === 'object' && x !== null && 'ok' in x && x.ok === false;

const ACTIONS: Record<string, Action> = {
  dashboard: {
    method: 'GET',
    perms: VIEW,
    run: async (c) => ({
      ok: true,
      ...(await getDashboard(cd(c))),
      modes: MODE_LABELS,
      autonomy: AUTONOMY_LABELS,
      autoKindLabels: AUTO_KIND_LABELS,
    }),
  },
  /** Contrôle de santé (journalise les constats, corrige seulement en mode « Corrections non sensibles »). */
  check: {
    method: 'POST',
    perms: MANAGE,
    body: z.object({}).strict(),
    run: async (c) => {
      const r = await runMaintenance(cd(c), { force: true });
      return { ok: true, ran: r.ran, issues: r.detection?.issues ?? [], repaired: r.repaired };
    },
  },
  findings: {
    method: 'GET',
    perms: VIEW,
    run: async (c) => ({ ok: true, findings: await listFindings(c.deps.prisma, { all: true }) }),
  },
  'findings/apply': {
    method: 'POST',
    perms: MANAGE,
    body: z.object({ id: z.string().min(10).max(40) }).strict(),
    run: (c) => applyFinding(cd(c), actorOf(c.g), bodyOf<{ id: string }>(c).id),
  },
  'findings/dismiss': {
    method: 'POST',
    perms: MANAGE,
    body: z.object({ id: z.string().min(10).max(40) }).strict(),
    run: (c) => dismissFinding(cd(c), actorOf(c.g), bodyOf<{ id: string }>(c).id),
  },
  issues: {
    method: 'GET',
    perms: VIEW,
    run: async (c) => ({ ok: true, ...(await detectAutopilotIssues(cd(c))) }),
  },
  report: {
    method: 'GET',
    perms: VIEW,
    run: async (c) => {
      const report = await getOperationsReport(cd(c));
      return { ok: true, report, text: reportToText(report) };
    },
  },
  analyze: {
    method: 'POST',
    perms: VIEW,
    body: planBody,
    run: async (c) => {
      const r = await analyzeServer(cd(c), actorOf(c.g), c.g.ctx.isOwner, bodyOf<z.infer<typeof planBody>>(c));
      // Installation progressive : résumé des vagues (lecture seule, calculé sur le plan montré).
      if (!r.ok) return r;
      const [deferred, configs] = await Promise.all([getDeferredAutomations(c.deps.prisma), listAutomationConfigs(c.deps.prisma)]);
      return { ...r, waves: summarizeWaves(r.plan, { deferred, enabled: configs.filter((x) => x.enabled).map((x) => x.key) }) };
    },
  },
  apply: {
    method: 'POST',
    perms: MANAGE,
    body: z
      .object({
        mode: MODE,
        optionalSlots: SLOTS.default([]),
        custom: customBody.optional(),
        activate: z.boolean(),
        waves: z
          .array(z.enum(['technique', 'info', 'operations', 'progression', 'communaute', 'gestion']))
          .max(6)
          .optional(),
        planHash: z.string().regex(/^[a-f0-9]{16,64}$/),
        idempotencyKey: KEY,
      })
      .strict(),
    run: (c) => {
      const v = bodyOf<{
        mode: (typeof AUTOPILOT_MODES)[number];
        optionalSlots: string[];
        custom?: PlanCustomization;
        activate: boolean;
        waves?: CategoryId[];
        planHash: string;
        idempotencyKey: string;
      }>(c);
      return applyPlan(cd(c), actorOf(c.g), c.g.ctx.isOwner, { ...v, canAdvanced: hasPerm(c.g, 'automation.advanced') });
    },
  },
  repair: {
    method: 'POST',
    perms: MANAGE,
    body: z.object({}).strict(),
    run: async (c) => ({ ok: true, reports: await repairAssociations(cd(c), actorOf(c.g), { auto: false, allowDisable: false }) }),
  },
  suspend: {
    method: 'POST',
    perms: MANAGE,
    body: z.object({ confirm: z.literal(true) }).strict(),
    run: (c) => suspendAll(cd(c), actorOf(c.g)),
  },
  'snapshot/create': {
    method: 'POST',
    perms: MANAGE,
    body: z.object({ label: z.string().trim().min(3).max(120) }).strict(),
    run: async (c) => ({
      ok: true,
      ...(await createSnapshot(cd(c), bodyOf<{ label: string }>(c).label, 'MANUAL', actorOf(c.g).discordId)),
    }),
  },
  'snapshot/restore': {
    method: 'POST',
    perms: MANAGE,
    body: z.object({ snapshotId: z.string().min(10).max(40), confirm: z.literal(true) }).strict(),
    run: (c) => restoreSnapshot(cd(c), actorOf(c.g), bodyOf<{ snapshotId: string }>(c).snapshotId, hasPerm(c.g, 'automation.advanced')),
  },
  settings: {
    method: 'POST',
    perms: MANAGE,
    body: z
      .object({
        mode: MODE.optional(),
        autonomy: z.enum(['MONITOR', 'ASSIST', 'CONTROLLED']).optional(),
        emergencyStop: z.boolean().optional(),
        watchEnabled: z.boolean().optional(),
        watchIntervalMin: z.number().int().min(5).max(240).optional(),
        maxAutoPerHour: z.number().int().min(0).max(20).optional(),
        maxAutoPerDay: z.number().int().min(0).max(100).optional(),
        autoKinds: z.array(z.enum(AUTO_KINDS)).max(2).optional(),
      })
      .strict(),
    run: (c) => saveAutopilotSettings(cd(c), actorOf(c.g), bodyOf<AutopilotSettingsPatch>(c)),
  },
};

export const AUTOPILOT_ACTIONS = Object.keys(ACTIONS);

export async function handleAutopilot(deps: Deps, req: Request, path: string[]): Promise<Response> {
  const name = path.join('/');
  const action = Object.hasOwn(ACTIONS, name) ? ACTIONS[name] : undefined;
  if (!action) return apiError(404, 'introuvable', 'Action inconnue.');
  if (req.method !== action.method) return apiError(405, 'methode_non_permise', 'Méthode non permise.', { allow: action.method });
  const write = action.method === 'POST';
  const g = await guardApi(deps, req, {
    required: ['admin.access', ...action.perms],
    fresh: true,
    ...(write ? { mutate: true } : {}),
    userLimit: write ? { name: 'autopilot-write', limit: 30, windowMs: 60_000 } : { name: 'autopilot-read', limit: 120, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  let body: unknown = undefined;
  if (action.body) {
    const r = await readJson(req, action.body, 64 * 1024);
    if (!r.ok) return r.response;
    body = r.data;
  }
  const result = await action.run({ deps, g, body });
  if (isFail(result)) return refuse(result);
  const { ok: _ok, ...rest } = result;
  return jsonResponse(rest);
}
