import 'server-only';
import {
  DiscordApiError,
  DiscordUnavailableError,
  PERIOD_KINDS,
  MAX_LEADERBOARD_PAGE_SIZE,
  cancelContribution,
  correctContribution,
  evaluateContributionActor,
  findContributionTarget,
  findMemberTarget,
  getLeaderboard,
  getMemberContributionView,
  recordContribution,
  resolvePeriod,
  writeAudit,
  type ContributionActorDecision,
  type PermissionKey,
  type ReviseResult,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse, type AuthContext } from '../guard';
import { parseQuery, readJson, validationError } from './http';

const MAX_BODY = 4 * 1024;
const USER_ID = /^[a-z0-9]{20,32}$/;
const CONTRIBUTION_ID = /^[a-z0-9]{20,32}$/;
const KEY = /^[A-Za-z0-9_-]{16,64}$/;

const date = z.iso.datetime({ offset: true }).transform((s) => new Date(s));
// Le montant est une CHAÎNE : un nombre JSON (flottant) est refusé par le schéma, jamais arrondi en silence.
const amountText = z.string().max(40);

const recordSchema = z
  .object({
    /** Catégorie : argent rapporté (défaut) ou argent dépensé. */
    kind: z.enum(['CONTRIBUTION', 'EXPENSE']).default('CONTRIBUTION'),
    amount: amountText,
    contributedAt: date,
    comment: z.string().max(2000).nullable().optional(),
    idempotencyKey: z.string().regex(KEY),
  })
  .strict();

const correctSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    amount: amountText.optional(),
    contributedAt: date.optional(),
    comment: z.string().max(2000).nullable().optional(),
    reason: z.string().max(2000),
  })
  .strict();

const cancelSchema = z.object({ expectedVersion: z.number().int().min(1), reason: z.string().max(2000) }).strict();

const memberQuery = z
  .object({
    kind: z.enum(['all', 'CONTRIBUTION', 'EXPENSE']).default('all'),
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

const leaderboardQuery = z
  .object({
    period: z.enum(PERIOD_KINDS).default('all'),
    from: z.string().max(10).optional(),
    to: z.string().max(10).optional(),
    q: z.string().max(64).optional(),
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_LEADERBOARD_PAGE_SIZE).default(25),
  })
  .strict();

const READ_ANY = [
  'contributions.view',
  'contributions.history.view',
  'contributions.leaderboard.view',
  'contributions.create',
  'contributions.correct',
] as const satisfies readonly PermissionKey[];

const actorOf = (ctx: AuthContext, ip: string) => ({ discordId: ctx.user.discordId, username: ctx.user.username, ip });

/** Décision de hiérarchie « indicative » (positions en cache) : sert uniquement à afficher ou masquer les boutons. */
async function advisoryDecision(
  deps: Deps,
  ctx: AuthContext,
  target: { discordId: string; roleIds: string[] },
): Promise<ContributionActorDecision> {
  const ids = [...new Set([...ctx.roleIds, ...target.roleIds])];
  const roles = ids.length
    ? await deps.prisma.discordRole.findMany({ where: { id: { in: ids }, deletedAt: null }, select: { id: true, position: true } })
    : [];
  return evaluateContributionActor({
    actorIsOwner: ctx.isOwner,
    actorDiscordId: ctx.user.discordId,
    targetDiscordId: target.discordId,
    actorRoleIds: ctx.roleIds,
    targetRoleIds: target.roleIds,
    positions: new Map(roles.map((r) => [r.id, r.position])),
  });
}

/**
 * Décision de hiérarchie FAISANT FOI pour une écriture : positions des rôles ET rôles du membre concerné lus EN DIRECT sur
 * Discord (les rôles de l'acteur viennent de la vérification en direct déjà faite par `guardApi`). Discord injoignable = refus (503).
 */
async function authoritativeDecision(
  deps: Deps,
  ctx: AuthContext,
  target: { discordId: string; roleIds: string[]; inGuild: boolean },
): Promise<{ ok: true; decision: ContributionActorDecision } | { ok: false; response: Response }> {
  try {
    const liveRoles = await deps.discord.getGuildRoles(deps.config.guildId);
    let targetRoleIds = target.roleIds;
    if (target.inGuild) {
      const live = await deps.discord.getGuildMember(deps.config.guildId, target.discordId);
      if (live) targetRoleIds = live.roles;
    }
    return {
      ok: true,
      decision: evaluateContributionActor({
        actorIsOwner: ctx.isOwner,
        actorDiscordId: ctx.user.discordId,
        targetDiscordId: target.discordId,
        actorRoleIds: ctx.roleIds,
        targetRoleIds,
        positions: new Map(liveRoles.map((r) => [r.id, r.position])),
      }),
    };
  } catch (err) {
    if (err instanceof DiscordUnavailableError || err instanceof DiscordApiError) {
      deps.logger.warn('Hiérarchie des contributions non vérifiable', { error: err });
      return {
        ok: false,
        response: apiError(
          503,
          'verification_impossible',
          'La hiérarchie des rôles ne peut pas être vérifiée pour le moment. Aucune modification n’a été faite.',
          {
            'retry-after': '30',
          },
        ),
      };
    }
    throw err;
  }
}

async function denyResponse(
  deps: Deps,
  ctx: AuthContext,
  ip: string,
  targetDiscordId: string,
  decision: Extract<ContributionActorDecision, { allowed: false }>,
  verb: string,
) {
  await writeAudit(deps.prisma, {
    category: 'SYSTEM',
    action: decision.reason === 'self' ? 'contribution.self_blocked' : 'contribution.hierarchy_blocked',
    actorDiscordId: ctx.user.discordId,
    actorName: ctx.user.username,
    targetType: 'member',
    targetId: targetDiscordId,
    details: { attempted: verb },
    ip,
  });
  return decision.reason === 'self'
    ? apiError(
        403,
        'contribution_personnelle',
        'Vous ne pouvez pas enregistrer ni corriger vos propres contributions : demandez à un membre de rang supérieur.',
      )
    : apiError(
        403,
        'hierarchie_interdite',
        'Vous ne pouvez agir que sur les membres dont le rôle le plus élevé est strictement inférieur au vôtre.',
      );
}

function reviseResponse(result: ReviseResult): Response {
  if (result.ok) return jsonResponse({ contribution: result.contribution });
  switch (result.code) {
    case 'not_found':
      return apiError(404, 'contribution_introuvable', 'Cette contribution est introuvable.');
    case 'cancelled':
      return apiError(409, 'contribution_annulee', 'Cette contribution est annulée : elle ne peut plus être modifiée.');
    case 'conflict':
      return jsonResponse(
        {
          erreur: 'conflit_version',
          message: 'Cette contribution a été modifiée entre-temps. Rechargez-la avant de réessayer.',
          current: result.current,
        },
        409,
      );
    case 'invalid':
      return validationError(result.issues);
  }
}

/** GET /api/contributions/members/{id} — sections renvoyées selon les permissions ACTUELLES du lecteur. */
export async function handleMemberContributions(deps: Deps, req: Request, userId: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: [], anyOf: READ_ANY, userLimit: { name: 'contrib-read', limit: 120, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  if (!USER_ID.test(userId)) return apiError(400, 'requete_invalide', 'Identifiant de membre invalide.');
  const q = parseQuery(req, memberQuery);
  if (!q.ok) return q.response;
  const target = await findMemberTarget(deps.prisma, userId);
  if (!target) return apiError(404, 'membre_introuvable', 'Ce membre est introuvable.');

  const perms = g.ctx.permissions;
  const canHistory = perms.has('contributions.history.view');
  const view = await getMemberContributionView(deps.prisma, target.discordId, {
    summary: perms.has('contributions.view'),
    rank: perms.has('contributions.leaderboard.view'),
    history: canHistory ? { page: q.data.page, pageSize: q.data.pageSize, kind: q.data.kind } : false,
  });
  const decision =
    perms.has('contributions.create') || perms.has('contributions.correct') ? await advisoryDecision(deps, g.ctx, target) : null;
  return jsonResponse({
    ...view,
    inGuild: target.inGuild,
    // Indications d'affichage UNIQUEMENT : chaque écriture est revérifiée côté serveur (permission fraîche + hiérarchie en direct).
    capabilities: {
      canCreate: Boolean(decision?.allowed) && perms.has('contributions.create') && target.inGuild,
      canCorrect: Boolean(decision?.allowed) && perms.has('contributions.correct') && canHistory,
    },
  });
}

/** POST /api/contributions/members/{id} — enregistre un don (idempotent par clé). */
export async function handleRecordContribution(deps: Deps, req: Request, userId: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['contributions.create'],
    mutate: true,
    userLimit: { name: 'contrib-write', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!USER_ID.test(userId)) return apiError(400, 'requete_invalide', 'Identifiant de membre invalide.');
  const body = await readJson(req, recordSchema, MAX_BODY);
  if (!body.ok) return body.response;

  const target = await findMemberTarget(deps.prisma, userId);
  if (!target) return apiError(404, 'membre_introuvable', 'Ce membre est introuvable.');
  if (!target.inGuild)
    return apiError(409, 'membre_parti', 'Ce membre a quitté le serveur : aucune nouvelle contribution ne peut être enregistrée.');

  const auth = await authoritativeDecision(deps, g.ctx, target);
  if (!auth.ok) return auth.response;
  if (!auth.decision.allowed) return denyResponse(deps, g.ctx, g.ip, target.discordId, auth.decision, 'create');

  const result = await recordContribution(deps.prisma, {
    actor: actorOf(g.ctx, g.ip),
    memberDiscordId: target.discordId,
    kind: body.data.kind,
    input: { amount: body.data.amount, contributedAt: body.data.contributedAt, comment: body.data.comment },
    idempotencyKey: body.data.idempotencyKey,
    now: deps.now(),
  });
  if (result.ok) {
    // Le créateur a saisi ces valeurs : on ne renvoie que l'essentiel (pas l'historique) sauf s'il peut le consulter.
    return jsonResponse({ contribution: result.contribution, duplicate: result.duplicate }, result.duplicate ? 200 : 201);
  }
  switch (result.code) {
    case 'member_not_found':
      return apiError(404, 'membre_introuvable', 'Ce membre est introuvable.');
    case 'member_left':
      return apiError(409, 'membre_parti', 'Ce membre a quitté le serveur : aucune nouvelle contribution ne peut être enregistrée.');
    case 'key_conflict':
      return apiError(409, 'cle_reutilisee', 'Cette demande a déjà été utilisée avec d’autres données. Rouvrez la fenêtre de saisie.');
    case 'invalid':
      return validationError(result.issues);
  }
}

async function reviseGuard(deps: Deps, contributionId: string, ip: string, ctx: AuthContext, verb: 'correct' | 'cancel') {
  if (!CONTRIBUTION_ID.test(contributionId))
    return { ok: false as const, response: apiError(400, 'requete_invalide', 'Identifiant de contribution invalide.') };
  const target = await findContributionTarget(deps.prisma, contributionId);
  if (!target) return { ok: false as const, response: apiError(404, 'contribution_introuvable', 'Cette contribution est introuvable.') };
  if (target.status === 'CANCELLED') {
    return {
      ok: false as const,
      response: apiError(409, 'contribution_annulee', 'Cette contribution est annulée : elle ne peut plus être modifiée.'),
    };
  }
  const auth = await authoritativeDecision(deps, ctx, {
    discordId: target.memberDiscordId,
    roleIds: target.member.roleIds,
    inGuild: target.member.inGuild,
  });
  if (!auth.ok) return auth;
  if (!auth.decision.allowed)
    return { ok: false as const, response: await denyResponse(deps, ctx, ip, target.memberDiscordId, auth.decision, verb) };
  return { ok: true as const };
}

const REVISE_GUARD = {
  // Corriger exige de pouvoir CONSULTER ce que l'on corrige (l'historique, avec montant d'origine et révisions).
  required: ['contributions.correct', 'contributions.history.view'],
  mutate: true,
  userLimit: { name: 'contrib-revise', limit: 30, windowMs: 60_000 },
} as const;

/** PATCH /api/contributions/{id} — correction (motif obligatoire, original conservé). */
export async function handleCorrectContribution(deps: Deps, req: Request, contributionId: string): Promise<Response> {
  const g = await guardApi(deps, req, REVISE_GUARD);
  if (!g.ok) return g.response;
  const body = await readJson(req, correctSchema, MAX_BODY);
  if (!body.ok) return body.response;
  const pre = await reviseGuard(deps, contributionId, g.ip, g.ctx, 'correct');
  if (!pre.ok) return pre.response;
  const result = await correctContribution(deps.prisma, {
    actor: actorOf(g.ctx, g.ip),
    contributionId,
    expectedVersion: body.data.expectedVersion,
    reason: body.data.reason,
    now: deps.now(),
    changes: { amount: body.data.amount, contributedAt: body.data.contributedAt, comment: body.data.comment },
  });
  return reviseResponse(result);
}

/** POST /api/contributions/{id}/cancel — annulation (motif obligatoire, définitive, tracée). */
export async function handleCancelContribution(deps: Deps, req: Request, contributionId: string): Promise<Response> {
  const g = await guardApi(deps, req, REVISE_GUARD);
  if (!g.ok) return g.response;
  const body = await readJson(req, cancelSchema, MAX_BODY);
  if (!body.ok) return body.response;
  const pre = await reviseGuard(deps, contributionId, g.ip, g.ctx, 'cancel');
  if (!pre.ok) return pre.response;
  const result = await cancelContribution(deps.prisma, {
    actor: actorOf(g.ctx, g.ip),
    contributionId,
    expectedVersion: body.data.expectedVersion,
    reason: body.data.reason,
    now: deps.now(),
  });
  return reviseResponse(result);
}

/** GET /api/contributions/leaderboard */
export async function handleLeaderboard(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['contributions.leaderboard.view'],
    userLimit: { name: 'contrib-board', limit: 120, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const q = parseQuery(req, leaderboardQuery);
  if (!q.ok) return q.response;
  const period = resolvePeriod({ kind: q.data.period, from: q.data.from, to: q.data.to, now: deps.now() });
  if (!period.ok) return validationError([{ field: 'period', message: period.message }]);
  const page = await getLeaderboard(deps.prisma, { period: period.period, q: q.data.q, page: q.data.page, pageSize: q.data.pageSize });
  return jsonResponse(page);
}
