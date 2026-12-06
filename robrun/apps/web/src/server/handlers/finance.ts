import 'server-only';
import {
  DiscordApiError,
  DiscordUnavailableError,
  MAX_FINANCE_PAGE_SIZE,
  PERIOD_KINDS,
  RANKING_SORTS,
  applyFinanceRoles,
  applyRecruitRole,
  getClanFinanceDashboard,
  getFinanceLeaderboard,
  inspectFinanceRoles,
  inspectRecruitRole,
  resolvePeriod,
  type PermissionKey,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';
import { parseQuery, readJson, validationError } from './http';

const periodFields = {
  period: z.enum(PERIOD_KINDS).default('all'),
  from: z.string().max(10).optional(),
  to: z.string().max(10).optional(),
};

const boardQuery = z
  .object({
    ...periodFields,
    sort: z.enum(RANKING_SORTS).default('ratio'),
    q: z.string().max(64).optional(),
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_FINANCE_PAGE_SIZE).default(25),
  })
  .strict();

const dashboardQuery = z.object({ ...periodFields }).strict();

/** GET /api/finance/leaderboard — classement de rentabilité (ou alternatif) + joueurs non classés. Exige contributions.leaderboard.view. */
export async function handleFinanceLeaderboard(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['contributions.leaderboard.view'],
    userLimit: { name: 'finance-board', limit: 120, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const q = parseQuery(req, boardQuery);
  if (!q.ok) return q.response;
  const period = resolvePeriod({ kind: q.data.period, from: q.data.from, to: q.data.to, now: deps.now() });
  if (!period.ok) return validationError([{ field: 'period', message: period.message }]);
  return jsonResponse(
    await getFinanceLeaderboard(deps.prisma, {
      period: period.period,
      sort: q.data.sort,
      q: q.data.q,
      page: q.data.page,
      pageSize: q.data.pageSize,
    }),
  );
}

/**
 * GET /api/finance/dashboard — statistiques financières du clan. Exige contributions.view ; les classements (meilleurs
 * contributeurs, rentabilité) ne sont calculés et renvoyés que si contributions.leaderboard.view est aussi détenue.
 */
export async function handleClanFinance(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['contributions.view'],
    consider: ['contributions.leaderboard.view'],
    userLimit: { name: 'finance-dashboard', limit: 120, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const q = parseQuery(req, dashboardQuery);
  if (!q.ok) return q.response;
  const period = resolvePeriod({ kind: q.data.period, from: q.data.from, to: q.data.to, now: deps.now() });
  if (!period.ok) return validationError([{ field: 'period', message: period.message }]);
  const withRankings = g.ctx.permissions.has('contributions.leaderboard.view');
  return jsonResponse(await getClanFinanceDashboard(deps.prisma, { period: period.period, withRankings }));
}

// ------------------------------------------------------------------------------------------- rôles financiers réels

const AREA = ['admin.access', 'permissions.manage'] as const satisfies readonly PermissionKey[];

async function liveRolesOr503(deps: Deps) {
  try {
    return { ok: true as const, roles: await deps.discord.getGuildRoles(deps.config.guildId) };
  } catch (err) {
    if (err instanceof DiscordUnavailableError || err instanceof DiscordApiError) {
      deps.logger.warn('Rôles du serveur non vérifiables', { error: err });
      return {
        ok: false as const,
        response: apiError(
          503,
          'verification_impossible',
          'Les rôles du serveur Discord ne peuvent pas être vérifiés pour le moment. Aucune modification n’a été faite.',
          { 'retry-after': '30' },
        ),
      };
    }
    throw err;
  }
}

/** GET /api/admin/finance-roles — les deux rôles financiers existent-ils sur le serveur configuré ? Quelles permissions manquent ? */
export async function handleGetFinanceRoles(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: AREA, userLimit: { name: 'finance-roles', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const live = await liveRolesOr503(deps);
  if (!live.ok) return live.response;
  const at = { liveRoles: live.roles, guildId: deps.config.guildId };
  return jsonResponse({ roles: await inspectFinanceRoles(deps.prisma, at), recruit: await inspectRecruitRole(deps.prisma, at) });
}

/** POST /api/admin/finance-roles — applique (en ajout) les permissions financières aux rôles Capitaine et Officier du clan, s'ils existent sur le serveur. */
export async function handleApplyFinanceRoles(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: AREA,
    mutate: true,
    userLimit: { name: 'finance-roles-apply', limit: 10, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const live = await liveRolesOr503(deps);
  if (!live.ok) return live.response;
  const results = await applyFinanceRoles(deps.prisma, {
    actor: { discordId: g.ctx.user.discordId, username: g.ctx.user.username, roleIds: g.ctx.roleIds, isOwner: g.ctx.isOwner },
    liveRoles: live.roles,
    guildId: deps.config.guildId,
    ip: g.ip,
  });
  const at = { liveRoles: live.roles, guildId: deps.config.guildId };
  return jsonResponse({
    results,
    roles: await inspectFinanceRoles(deps.prisma, at),
    recruit: await inspectRecruitRole(deps.prisma, at),
  });
}

const recruitSchema = z.object({ confirm: z.boolean(), removeIncompatible: z.boolean().default(false) }).strict();

/**
 * POST /api/admin/recruit-role — applique la LECTURE SEULE au rôle Recrue (phase 3.1). Exige `confirm: true` (confirmation explicite
 * du fondateur) ; `removeIncompatible: true` confirme en plus le retrait des permissions d'écriture déjà attribuées à ce rôle.
 * Le rôle doit exister sur le serveur configuré (relu en direct) ; Discord injoignable = 503.
 */
export async function handleApplyRecruitRole(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: AREA,
    mutate: true,
    userLimit: { name: 'recruit-role-apply', limit: 10, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, recruitSchema, 1024);
  if (!body.ok) return body.response;
  if (!body.data.confirm)
    return apiError(422, 'confirmation_requise', 'Confirmez explicitement l’application des permissions au rôle Recrue.');
  const live = await liveRolesOr503(deps);
  if (!live.ok) return live.response;
  const at = { liveRoles: live.roles, guildId: deps.config.guildId };
  const result = await applyRecruitRole(deps.prisma, {
    actor: { discordId: g.ctx.user.discordId, username: g.ctx.user.username, roleIds: g.ctx.roleIds, isOwner: g.ctx.isOwner },
    ...at,
    removeIncompatible: body.data.removeIncompatible,
    ip: g.ip,
  });
  return jsonResponse({ result, recruit: await inspectRecruitRole(deps.prisma, at), roles: await inspectFinanceRoles(deps.prisma, at) });
}
