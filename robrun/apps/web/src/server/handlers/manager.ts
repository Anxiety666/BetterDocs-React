import 'server-only';
import { z } from 'zod';
import {
  panelInputSchema,
  publishPanel,
  type PanelInput,
  addNote,
  autoRolesAboveActor,
  changeTicket,
  channelInputSchema,
  communityDashboard,
  confidentialTicketChannelIds,
  compareConfigs,
  compareTwoRoles,
  createBackup,
  createChannel,
  createRole,
  decideApplication,
  deleteBackup,
  deleteChannel,
  deleteRole,
  duplicateChannel,
  duplicateRole,
  effectiveMemberPermissions,
  exportBackup,
  getApplication,
  getManagerSettings,
  getRecruitmentConfig,
  getTicket,
  getVoiceConfig,
  getWelcomeConfig,
  importBackup,
  listApplications,
  listBackups,
  listChannels,
  listRoles,
  listTicketCategories,
  listTickets,
  loadManagerContext,
  managerSettingsSchema,
  onboardingStats,
  overwriteSchema,
  previewChannelDeletion,
  previewRole,
  purgeOldStats,
  recruitmentInputSchema,
  recruitmentStats,
  removeOverwrite,
  reorderChannelList,
  reorderRoles,
  restoreSelective,
  roleInputSchema,
  saveManagerSettings,
  saveRecruitmentConfig,
  saveTicketCategory,
  saveVoiceConfig,
  saveWelcomeConfig,
  setMemberRole,
  setOverwrite,
  simulateRestore,
  structureHistory,
  ticketCategoryInputSchema,
  ticketStats,
  updateChannel,
  updateRole,
  voiceInputSchema,
  welcomeInputSchema,
  failure,
  type CenterFailure,
  type ManagerContext,
  type PermissionKey,
  type TicketViewer,
  TICKET_PRIORITIES,
} from '@robrun/core';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse, type ApiGuardResult } from '../guard';
import { actorOf, centerDeps, hasPerm, refuse } from './discord-center';
import { readJson } from './http';

/**
 * SERVER MANAGER (phase 13.7.5) : une table d'actions unique, `GET|POST /api/admin/manager/<zone>/<action>`. Chaque entrée déclare sa
 * méthode et les permissions EXIGÉES (toutes sensibles, jamais accordées automatiquement) ; `guardApi` est appelé pour CHAQUE requête
 * avec vérification des rôles EN DIRECT. Le cœur revérifie ensuite les droits Discord de l'administrateur ET du bot, la hiérarchie et
 * l'interrupteur d'écriture. Aucun jeton, aucune conversation, aucune donnée personnelle superflue ne transite.
 */
type Guard = Extract<ApiGuardResult, { ok: true }>;
type Out = CenterFailure | ({ ok: true } & Record<string, unknown>);
interface Ctx {
  deps: Deps;
  g: Guard;
  query: URLSearchParams;
  body: unknown;
}
interface Action {
  method: 'GET' | 'POST';
  perms: readonly PermissionKey[];
  body?: z.ZodType;
  /** Charge le contexte serveur (rôles, salons, droits Discord) pour les actions de structure. */
  structure?: boolean;
  run: (c: Ctx, m: () => Promise<ManagerContext | CenterFailure>) => Promise<Out>;
}

const KEY = z.string().min(16).max(64);
const SNOW = z.string().regex(/^\d{17,20}$/);
const ID = z.string().regex(/^[a-z0-9]{20,32}$/);
const q = (c: Ctx, name: string) => c.query.get(name) ?? '';

const viewerOf = (c: Ctx): TicketViewer => ({
  userId: c.g.ctx.user.id,
  discordId: c.g.ctx.user.discordId,
  username: c.g.ctx.user.username,
  roleIds: c.g.ctx.roleIds,
  isOwner: c.g.ctx.isOwner,
  ip: c.g.ip,
});
const cd = (c: Ctx) => centerDeps(c.deps);
const isFail = (x: unknown): x is CenterFailure => typeof x === 'object' && x !== null && 'ok' in x && x.ok === false;

const P = {
  rolesView: ['discord.roles.view'],
  rolesManage: ['discord.roles.manage'],
  rolesAssign: ['discord.roles.assign'],
  channels: ['discord.channels.manage'],
  welcome: ['discord.welcome.manage'],
  tView: ['discord.tickets.view'],
  tHandle: ['discord.tickets.handle'],
  tManage: ['discord.tickets.manage'],
  rView: ['discord.recruitment.view'],
  rReview: ['discord.recruitment.review'],
  rManage: ['discord.recruitment.manage'],
  voice: ['discord.voice.manage'],
  stats: ['discord.stats.view'],
  bView: ['discord.backup.view'],
  bCreate: ['discord.backup.create'],
  bRestore: ['discord.backup.restore'],
  settings: ['discord.settings.manage'],
} as const satisfies Record<string, readonly PermissionKey[]>;

const panelBody = panelInputSchema.omit({ kind: true });
function panelAction(perms: readonly PermissionKey[], kind: PanelInput['kind']): Action {
  return {
    method: 'POST',
    perms,
    structure: true,
    body: panelBody,
    run: (c, m) => withCtx(m, (x) => publishPanel(x, { ...(c.body as Omit<PanelInput, 'kind'>), kind })),
  };
}

const ACTIONS: Record<string, Action> = {
  // ------------------------------------------------------------------------------------------------------------ rôles
  'roles/list': { method: 'GET', perms: P.rolesView, structure: true, run: (_c, m) => withCtx(m, (x) => listRoles(x)) },
  'roles/effective': {
    method: 'GET',
    perms: P.rolesView,
    structure: true,
    run: (c, m) =>
      withCtx(m, (x) => {
        const ids = q(c, 'roles')
          .split(',')
          .filter((s) => /^\d{17,20}$/.test(s))
          .slice(0, 50);
        return Promise.resolve({ ok: true as const, permissions: effectiveMemberPermissions(x, ids) });
      }),
  },
  'roles/compare': {
    method: 'GET',
    perms: P.rolesView,
    structure: true,
    run: (c, m) => withCtx(m, (x) => Promise.resolve(compareTwoRoles(x, q(c, 'a'), q(c, 'b')))),
  },
  'roles/preview': {
    method: 'POST',
    perms: P.rolesManage,
    structure: true,
    body: z.object({ roleId: SNOW, permissions: z.string().regex(/^\d{1,20}$/) }).strict(),
    run: (c, m) =>
      withCtx(m, (x) => previewRole(x, (c.body as { roleId: string }).roleId, (c.body as { permissions: string }).permissions)),
  },
  'roles/create': {
    method: 'POST',
    perms: P.rolesManage,
    structure: true,
    body: z.object({ input: roleInputSchema, idempotencyKey: KEY }).strict(),
    run: (c, m) =>
      withCtx(m, (x) =>
        createRole(x, b<{ input: never; idempotencyKey: string }>(c).input, b<{ idempotencyKey: string }>(c).idempotencyKey),
      ),
  },
  'roles/update': {
    method: 'POST',
    perms: P.rolesManage,
    structure: true,
    body: z.object({ roleId: SNOW, input: roleInputSchema, idempotencyKey: KEY }).strict(),
    run: (c, m) =>
      withCtx(m, (x) => {
        const v = b<{ roleId: string; input: never; idempotencyKey: string }>(c);
        return updateRole(x, v.roleId, v.input, v.idempotencyKey);
      }),
  },
  'roles/duplicate': {
    method: 'POST',
    perms: P.rolesManage,
    structure: true,
    body: z.object({ roleId: SNOW, idempotencyKey: KEY }).strict(),
    run: (c, m) => withCtx(m, (x) => duplicateRole(x, b<{ roleId: string }>(c).roleId, b<{ idempotencyKey: string }>(c).idempotencyKey)),
  },
  'roles/delete': {
    method: 'POST',
    perms: P.rolesManage,
    structure: true,
    body: z.object({ roleId: SNOW, confirmName: z.string().max(100), idempotencyKey: KEY }).strict(),
    run: (c, m) =>
      withCtx(m, (x) => {
        const v = b<{ roleId: string; confirmName: string; idempotencyKey: string }>(c);
        return deleteRole(x, v.roleId, v.confirmName, v.idempotencyKey);
      }),
  },
  'roles/reorder': {
    method: 'POST',
    perms: P.rolesManage,
    structure: true,
    body: z.object({ orderedIds: z.array(SNOW).min(1).max(250), idempotencyKey: KEY }).strict(),
    run: (c, m) =>
      withCtx(m, (x) => reorderRoles(x, b<{ orderedIds: string[] }>(c).orderedIds, b<{ idempotencyKey: string }>(c).idempotencyKey)),
  },
  'roles/assign': {
    method: 'POST',
    perms: P.rolesAssign,
    structure: true,
    body: z.object({ memberDiscordId: SNOW, roleId: SNOW, add: z.boolean(), idempotencyKey: KEY }).strict(),
    run: (c, m) =>
      withCtx(m, (x) => setMemberRole(x, b<{ memberDiscordId: string; roleId: string; add: boolean; idempotencyKey: string }>(c))),
  },
  // ----------------------------------------------------------------------------------------------------------- salons
  'channels/list': { method: 'GET', perms: P.channels, structure: true, run: (_c, m) => withCtx(m, (x) => listChannels(x)) },
  'channels/delete-preview': {
    method: 'GET',
    perms: P.channels,
    structure: true,
    run: (c, m) => withCtx(m, (x) => previewChannelDeletion(x, q(c, 'id'))),
  },
  'channels/create': {
    method: 'POST',
    perms: P.channels,
    structure: true,
    body: z.object({ input: channelInputSchema, idempotencyKey: KEY }).strict(),
    run: (c, m) => withCtx(m, (x) => createChannel(x, b<{ input: never }>(c).input, b<{ idempotencyKey: string }>(c).idempotencyKey)),
  },
  'channels/update': {
    method: 'POST',
    perms: P.channels,
    structure: true,
    body: z.object({ channelId: SNOW, input: channelInputSchema, idempotencyKey: KEY }).strict(),
    run: (c, m) =>
      withCtx(m, (x) => {
        const v = b<{ channelId: string; input: never; idempotencyKey: string }>(c);
        return updateChannel(x, v.channelId, v.input, v.idempotencyKey);
      }),
  },
  'channels/duplicate': {
    method: 'POST',
    perms: P.channels,
    structure: true,
    body: z.object({ channelId: SNOW, idempotencyKey: KEY }).strict(),
    run: (c, m) =>
      withCtx(m, (x) => duplicateChannel(x, b<{ channelId: string }>(c).channelId, b<{ idempotencyKey: string }>(c).idempotencyKey)),
  },
  'channels/delete': {
    method: 'POST',
    perms: P.channels,
    structure: true,
    body: z.object({ channelId: SNOW, confirmName: z.string().max(100), idempotencyKey: KEY }).strict(),
    run: (c, m) =>
      withCtx(m, (x) => {
        const v = b<{ channelId: string; confirmName: string; idempotencyKey: string }>(c);
        return deleteChannel(x, v.channelId, v.confirmName, v.idempotencyKey);
      }),
  },
  'channels/reorder': {
    method: 'POST',
    perms: P.channels,
    structure: true,
    body: z
      .object({
        desired: z
          .array(z.object({ id: SNOW, parentId: SNOW.nullable() }).strict())
          .min(1)
          .max(500),
        idempotencyKey: KEY,
      })
      .strict(),
    run: (c, m) =>
      withCtx(m, (x) =>
        reorderChannelList(
          x,
          b<{ desired: { id: string; parentId: string | null }[] }>(c).desired,
          b<{ idempotencyKey: string }>(c).idempotencyKey,
        ),
      ),
  },
  'channels/overwrite-set': {
    method: 'POST',
    perms: P.channels,
    structure: true,
    body: z.object({ channelId: SNOW, input: overwriteSchema, idempotencyKey: KEY }).strict(),
    run: (c, m) =>
      withCtx(m, (x) => {
        const v = b<{ channelId: string; input: never; idempotencyKey: string }>(c);
        return setOverwrite(x, v.channelId, v.input, v.idempotencyKey);
      }),
  },
  'channels/overwrite-remove': {
    method: 'POST',
    perms: P.channels,
    structure: true,
    body: z.object({ channelId: SNOW, roleId: SNOW, idempotencyKey: KEY }).strict(),
    run: (c, m) =>
      withCtx(m, (x) => {
        const v = b<{ channelId: string; roleId: string; idempotencyKey: string }>(c);
        return removeOverwrite(x, v.channelId, v.roleId, v.idempotencyKey);
      }),
  },
  // ---------------------------------------------------------------------------------------------------- accueil
  'welcome/get': {
    method: 'GET',
    perms: P.welcome,
    run: async (c) => ({ ok: true, config: await getWelcomeConfig(c.deps.prisma), onboarding: await onboardingStats(c.deps.prisma) }),
  },
  'welcome/save': {
    method: 'POST',
    perms: P.welcome,
    body: welcomeInputSchema,
    run: (c, m) =>
      withCtx(m, (x) => {
        const b = c.body as { selfRoleIds: string[]; rulesRoleId: string | null };
        const ids = [...b.selfRoleIds, ...(b.rulesRoleId ? [b.rulesRoleId] : [])];
        if (autoRolesAboveActor(x, ids))
          return failure(403, 'hierarchie', 'Vous ne pouvez choisir qu’un rôle situé sous votre propre rôle le plus haut.');
        return saveWelcomeConfig(cd(c), actorOf(c.g), c.body as never);
      }),
  },
  // ---------------------------------------------------------------------------------------------------- tickets
  'tickets/categories': {
    method: 'GET',
    perms: P.tView,
    run: async (c) => ({
      ok: true,
      categories: await listTicketCategories(cd(c), viewerOf(c), { includeDisabled: true }),
      kinds: ['SUPPORT', 'RECRUITMENT', 'REPORT', 'ADMIN', 'FINANCE', 'CUSTOM'],
    }),
  },
  'tickets/category-save': {
    method: 'POST',
    perms: P.tManage,
    body: ticketCategoryInputSchema,
    run: (c) => saveTicketCategory(cd(c), viewerOf(c), c.body as never),
  },
  'tickets/list': {
    method: 'GET',
    perms: P.tView,
    run: (c) =>
      listTickets(cd(c), viewerOf(c), {
        status: q(c, 'status'),
        priority: q(c, 'priority'),
        categoryKey: q(c, 'category'),
        mine: q(c, 'mine') === '1',
      }),
  },
  'tickets/get': { method: 'GET', perms: P.tView, run: (c) => getTicket(cd(c), viewerOf(c), q(c, 'id')) },
  'tickets/stats': { method: 'GET', perms: P.tView, run: (c) => ticketStats(cd(c), viewerOf(c)) },
  'tickets/change': {
    method: 'POST',
    perms: P.tHandle,
    body: z
      .object({
        id: ID,
        version: z.number().int().min(0),
        change: z.discriminatedUnion('kind', [
          z.object({ kind: z.literal('assign'), assigneeUserId: ID.nullable() }).strict(),
          z.object({ kind: z.literal('status'), status: z.enum(['OPEN', 'IN_PROGRESS', 'WAITING']) }).strict(),
          z.object({ kind: z.literal('priority'), priority: z.enum(TICKET_PRIORITIES) }).strict(),
          z.object({ kind: z.literal('close'), reason: z.string().max(200) }).strict(),
          z.object({ kind: z.literal('reopen') }).strict(),
        ]),
      })
      .strict(),
    run: (c) => {
      const v = b<{ id: string; version: number; change: never }>(c);
      return changeTicket(cd(c), viewerOf(c), v.id, v.version, v.change);
    },
  },
  // ----------------------------------------------------------------------------------------------- recrutement
  'recruitment/config': {
    method: 'GET',
    perms: P.rView,
    run: async (c) => ({ ok: true, config: await getRecruitmentConfig(c.deps.prisma) }),
  },
  'recruitment/config-save': {
    method: 'POST',
    perms: P.rManage,
    body: recruitmentInputSchema,
    run: (c, m) =>
      withCtx(m, (x) => {
        const id = (c.body as { acceptRoleId: string | null }).acceptRoleId;
        if (id && autoRolesAboveActor(x, [id]))
          return failure(403, 'hierarchie', 'Vous ne pouvez choisir qu’un rôle situé sous votre propre rôle le plus haut.');
        return saveRecruitmentConfig(cd(c), viewerOf(c), c.body as never);
      }),
  },
  'recruitment/list': { method: 'GET', perms: P.rView, run: (c) => listApplications(cd(c), { status: q(c, 'status') }) },
  'recruitment/stats': { method: 'GET', perms: P.rView, run: (c) => recruitmentStats(c.deps.prisma) },
  'recruitment/get': {
    method: 'GET',
    perms: P.rView,
    // Les notes internes ne sont renvoyées qu'aux détenteurs de `discord.recruitment.review`.
    run: (c) => getApplication(cd(c), q(c, 'id'), hasPerm(c.g, 'discord.recruitment.review')),
  },
  'recruitment/note': {
    method: 'POST',
    perms: P.rReview,
    body: z.object({ id: ID, text: z.string().min(2).max(1000) }).strict(),
    run: (c) => addNote(cd(c), viewerOf(c), b<{ id: string }>(c).id, b<{ text: string }>(c).text),
  },
  'recruitment/decide': {
    method: 'POST',
    perms: P.rReview,
    body: z
      .object({
        id: ID,
        version: z.number().int().min(0),
        decision: z.enum(['ACCEPTED', 'REFUSED', 'HOLD']),
        publicReason: z.string().max(200).default(''),
      })
      .strict(),
    run: (c) => {
      const v = b<{ id: string; version: number; decision: 'ACCEPTED' | 'REFUSED' | 'HOLD'; publicReason: string }>(c);
      return decideApplication(cd(c), viewerOf(c), v.id, v.version, v.decision, v.publicReason);
    },
  },
  // ------------------------------------------------------------------------------------------------------- vocal
  'voice/config': { method: 'GET', perms: P.voice, run: async (c) => ({ ok: true, config: await getVoiceConfig(c.deps.prisma) }) },
  'voice/config-save': {
    method: 'POST',
    perms: P.voice,
    body: voiceInputSchema,
    run: (c) => saveVoiceConfig(cd(c), viewerOf(c), c.body as never),
  },
  // ---------------------------------------------------------------------------------------------------- panneaux
  'panels/tickets': panelAction(P.tManage, 'tickets'),
  'panels/recruitment': panelAction(P.rManage, 'recruitment'),
  'panels/rules': panelAction(P.welcome, 'rules'),
  // ---------------------------------------------------------------------------------------------------- statistiques
  'stats/dashboard': {
    method: 'GET',
    perms: P.stats,
    run: async (c) => {
      const channels = await c.deps.discord.listManagedChannels(c.deps.config.guildId).catch(() => []);
      const hidden = await confidentialTicketChannelIds(c.deps.prisma);
      const d = await communityDashboard(c.deps.prisma, {
        days: Number(q(c, 'days')) || 30,
        now: c.deps.now(),
        channelNames: new Map(channels.map((x) => [x.id, hidden.has(x.id) ? 'Salon confidentiel' : x.name])),
      });
      return { ok: true, dashboard: d };
    },
  },
  'stats/purge': {
    method: 'POST',
    perms: P.settings,
    body: z.object({}).strict(),
    run: async (c) => {
      if (!c.g.ctx.isOwner)
        return { ok: false, status: 403, code: 'reserve_proprietaire', message: 'Réservé aux administrateurs principaux.' };
      return { ok: true, purged: await purgeOldStats(c.deps.prisma, c.deps.now()) };
    },
  },
  // ----------------------------------------------------------------------------------------------------- sauvegardes
  'backups/list': { method: 'GET', perms: P.bView, structure: true, run: (_c, m) => withCtx(m, (x) => listBackups(x)) },
  'backups/history': {
    method: 'GET',
    perms: P.bView,
    structure: true,
    run: (_c, m) => withCtx(m, (x) => structureHistory(x)),
  },
  'backups/compare': {
    method: 'GET',
    perms: P.bView,
    structure: true,
    run: (c, m) => withCtx(m, (x) => compareConfigs(x, q(c, 'a'), q(c, 'b'))),
  },
  'backups/simulate': {
    method: 'GET',
    perms: P.bRestore,
    structure: true,
    run: (c, m) => withCtx(m, (x) => simulateRestore(x, q(c, 'id'))),
  },
  'backups/export': {
    method: 'GET',
    perms: P.bView,
    structure: true,
    run: (c, m) => withCtx(m, (x) => exportBackup(x, q(c, 'id'))),
  },
  'backups/create': {
    method: 'POST',
    perms: P.bCreate,
    structure: true,
    body: z.object({ label: z.string().min(2).max(80) }).strict(),
    run: (c, m) => withCtx(m, (x) => createBackup(x, b<{ label: string }>(c).label)),
  },
  'backups/delete': {
    method: 'POST',
    perms: P.bCreate,
    structure: true,
    body: z.object({ id: z.string().min(1).max(64) }).strict(),
    run: (c, m) => withCtx(m, (x) => deleteBackup(x, b<{ id: string }>(c).id)),
  },
  'backups/import': {
    method: 'POST',
    perms: P.bCreate,
    structure: true,
    body: z.object({ envelope: z.unknown(), label: z.string().min(2).max(80) }).strict(),
    run: (c, m) => withCtx(m, (x) => importBackup(x, b<{ envelope: unknown }>(c).envelope, b<{ label: string }>(c).label)),
  },
  'backups/restore': {
    method: 'POST',
    perms: P.bRestore,
    structure: true,
    body: z
      .object({
        backupId: z.string().min(1).max(64),
        opIds: z.array(z.string().max(120)).min(1).max(300),
        confirmPhrase: z.string().max(60).optional(),
        idempotencyKey: KEY,
      })
      .strict(),
    run: (c, m) =>
      withCtx(m, (x) => restoreSelective(x, b<{ backupId: string; opIds: string[]; confirmPhrase?: string; idempotencyKey: string }>(c))),
  },
  // --------------------------------------------------------------------------------------------------------- réglages
  'settings/get': {
    method: 'GET',
    perms: P.settings,
    run: async (c) => ({ ok: true, settings: await getManagerSettings(c.deps.prisma), isOwner: c.g.ctx.isOwner }),
  },
  'settings/save': {
    method: 'POST',
    perms: P.settings,
    body: managerSettingsSchema,
    run: (c) => saveManagerSettings(cd(c), actorOf(c.g), c.g.ctx.isOwner, c.body as never),
  },
};

function b<T>(c: Ctx): T {
  return c.body as T;
}

async function withCtx(m: () => Promise<ManagerContext | CenterFailure>, fn: (x: ManagerContext) => unknown): Promise<Out> {
  const x = await m();
  if (isFail(x)) return x;
  return (await fn(x)) as Out;
}

export const MANAGER_ACTIONS = Object.keys(ACTIONS);

/** Zones affichées par la navigation de l'interface (selon les permissions détenues) — aucune donnée, jamais un droit. */
export async function handleManagerOverview(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: ['admin.access'], anyOf: ALL_MANAGER_PERMS, fresh: true });
  if (!g.ok) return g.response;
  const s = await getManagerSettings(deps.prisma);
  const has = (k: PermissionKey) => hasPerm(g, k);
  return jsonResponse({
    writeEnabled: s.writeEnabled,
    isOwner: g.ctx.isOwner,
    zones: {
      roles: has('discord.roles.view'),
      rolesManage: has('discord.roles.manage'),
      rolesAssign: has('discord.roles.assign'),
      channels: has('discord.channels.manage'),
      welcome: has('discord.welcome.manage'),
      tickets: has('discord.tickets.view'),
      ticketsHandle: has('discord.tickets.handle'),
      ticketsManage: has('discord.tickets.manage'),
      recruitment: has('discord.recruitment.view'),
      recruitmentReview: has('discord.recruitment.review'),
      recruitmentManage: has('discord.recruitment.manage'),
      voice: has('discord.voice.manage'),
      stats: has('discord.stats.view'),
      backups: has('discord.backup.view'),
      backupCreate: has('discord.backup.create'),
      backupRestore: has('discord.backup.restore'),
      settings: has('discord.settings.manage'),
      center: has('discord.channels.view'),
    },
    csrfToken: g.ctx.csrfToken,
  });
}

export const ALL_MANAGER_PERMS: readonly PermissionKey[] = [
  'discord.roles.view',
  'discord.roles.manage',
  'discord.roles.assign',
  'discord.channels.manage',
  'discord.welcome.manage',
  'discord.tickets.view',
  'discord.tickets.handle',
  'discord.tickets.manage',
  'discord.recruitment.view',
  'discord.recruitment.review',
  'discord.recruitment.manage',
  'discord.voice.manage',
  'discord.stats.view',
  'discord.backup.view',
  'discord.backup.create',
  'discord.backup.restore',
];

/** Répartiteur : `/api/admin/manager/<zone>/<action>`. */
export async function handleManager(deps: Deps, req: Request, path: string[]): Promise<Response> {
  const name = path.join('/');
  const action = Object.hasOwn(ACTIONS, name) ? ACTIONS[name] : undefined;
  if (!action) return apiError(404, 'introuvable', 'Action inconnue.');
  if (req.method !== action.method) return apiError(405, 'methode_non_permise', 'Méthode non permise.', { allow: action.method });
  const write = action.method === 'POST';
  const g = await guardApi(deps, req, {
    required: ['admin.access', ...action.perms],
    fresh: true,
    ...(write ? { mutate: true } : {}),
    userLimit: write ? { name: 'manager-write', limit: 60, windowMs: 60_000 } : { name: 'manager-read', limit: 240, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  let body: unknown = undefined;
  if (action.body) {
    const r = await readJson(req, action.body, 256 * 1024);
    if (!r.ok) return r.response;
    body = r.data;
  }
  const c: Ctx = { deps, g, query: new URL(req.url).searchParams, body };
  const result = await action.run(c, () => loadManagerContext(centerDeps(deps), actorOf(g), g.ctx.isOwner).then((r) => (r.ok ? r.ctx : r)));
  if (isFail(result)) return refuse(result);
  const { ok: _ok, ...rest } = result;
  return jsonResponse(rest);
}
