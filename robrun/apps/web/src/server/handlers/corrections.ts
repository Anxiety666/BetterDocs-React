import 'server-only';
import {
  CORRECTION_ACTIONS,
  CORRECTION_SCOPES,
  applyCorrection,
  listCorrectionHistory,
  previewCorrection,
  resolveSessionId,
  writeAudit,
  type CorrectionFailure,
  type CorrectionInput,
  type PermissionKey,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse, type AuthContext } from '../guard';
import { authoritativeDecision, denyResponse } from './contributions';
import { readJson, validationError } from './http';

const MAX_BODY = 8 * 1024;
const SNOWFLAKE = /^\d{17,20}$/;
const ID = /^[A-Za-z0-9_-]{3,40}$/;
const KEY = /^[A-Za-z0-9_-]{16,64}$/;
const date = z.iso.datetime({ offset: true }).transform((s) => new Date(s));

const bodySchema = z
  .object({
    scope: z.enum(CORRECTION_SCOPES),
    action: z.enum(CORRECTION_ACTIONS),
    memberDiscordId: z.string().regex(SNOWFLAKE).optional(),
    targetId: z.string().regex(ID).optional(),
    expectedVersion: z.number().int().min(1).optional(),
    // Les montants sont des CHAÎNES : un nombre JSON est refusé, jamais arrondi.
    amount: z.string().max(40).optional(),
    occurredAt: date.optional(),
    comment: z.string().max(2000).nullable().optional(),
    categoryId: z.string().regex(ID).optional(),
    entryKind: z.enum(['INCOME', 'EXPENSE']).optional(),
    contributionKind: z.enum(['CONTRIBUTION', 'EXPENSE']).optional(),
    reason: z.string().max(2000),
  })
  .strict();
const applySchema = bodySchema.extend({ idempotencyKey: z.string().regex(KEY), confirm: z.literal(true) }).strict();

const CONSIDER: PermissionKey[] = ['contributions.create', 'contributions.correct', 'treasury.create', 'treasury.correct'];

const actorOf = (ctx: AuthContext, ip: string) => ({ discordId: ctx.user.discordId, username: ctx.user.username, ip });

/** Droit d'écriture habituel que la correction DEMANDE EN PLUS de `corrections.apply` (jamais remplacé par lui). */
function underlying(scope: 'MEMBER' | 'BANK', action: string): PermissionKey {
  const create = action === 'ADD' || action === 'REDO';
  if (scope === 'MEMBER') return create ? 'contributions.create' : 'contributions.correct';
  return create ? 'treasury.create' : 'treasury.correct';
}

const FAILURES: Record<CorrectionFailure, [number, string, string]> = {
  not_found: [404, 'ecriture_introuvable', 'Cette écriture est introuvable.'],
  cancelled: [409, 'ecriture_annulee', 'Cette écriture est déjà annulée : elle ne peut plus être modifiée ni annulée une seconde fois.'],
  not_cancelled: [409, 'ecriture_non_annulee', 'Seule une écriture annulée peut être refaite.'],
  archived: [409, 'session_archivee', 'Cette écriture appartient à une session archivée : elle est en lecture seule.'],
  already_redone: [409, 'deja_refaite', 'Cette écriture annulée a déjà été refaite.'],
  member_not_found: [404, 'membre_introuvable', 'Ce membre est introuvable.'],
  member_left: [409, 'membre_parti', 'Ce membre a quitté le serveur : aucune écriture ne peut lui être ajoutée.'],
  key_conflict: [409, 'cle_reutilisee', 'Cette demande a déjà été utilisée avec d’autres données. Rouvrez la fenêtre de saisie.'],
  not_initialized: [409, 'banque_non_initialisee', 'La banque n’est pas initialisée dans la session de jeu active.'],
  category_invalid: [422, 'categorie_invalide', 'Catégorie introuvable, inactive ou de sens contraire.'],
  adjustment_immutable: [
    409,
    'regularisation_immuable',
    'Une régularisation ne se corrige pas : compensez-la par une nouvelle régularisation.',
  ],
  too_much: [422, 'montant_trop_eleve', 'Le montant à retirer doit être inférieur au montant de l’écriture (sinon, annulez-la).'],
  no_change: [422, 'aucune_modification', 'Aucune modification : changez au moins un champ.'],
  conflict: [409, 'conflit_version', 'Cette écriture a été modifiée entre-temps. Relancez l’aperçu.'],
};
const failure = (code: CorrectionFailure) => apiError(...FAILURES[code]);

type Parsed = z.infer<typeof bodySchema>;
const toInput = (b: Parsed): CorrectionInput => ({
  scope: b.scope,
  action: b.action,
  memberDiscordId: b.memberDiscordId,
  targetId: b.targetId,
  expectedVersion: b.expectedVersion,
  amount: b.amount,
  occurredAt: b.occurredAt,
  comment: b.comment,
  categoryId: b.categoryId,
  entryKind: b.entryKind,
  contributionKind: b.contributionKind,
  reason: b.reason,
});

/** Contrôles communs à l'aperçu et à l'exécution : droit sous-jacent, hiérarchie EN DIRECT sur le membre concerné. */
async function authorize(deps: Deps, g: { ctx: AuthContext; ip: string }, b: Parsed): Promise<Response | null> {
  // Un ajout ne vise AUCUNE écriture existante : sinon la hiérarchie serait contrôlée sur le propriétaire de la cible alors que
  // l'écriture irait à un autre membre.
  if (b.action === 'ADD' && b.targetId)
    return validationError([{ field: 'targetId', message: 'Un ajout ne vise aucune écriture existante.' }]);
  const need = underlying(b.scope, b.action);
  if (!g.ctx.permissions.has(need))
    return apiError(403, 'permission_insuffisante', 'Vous n’avez pas la permission d’effectuer cette action.');
  if (b.scope !== 'MEMBER') return null;
  let memberId = b.memberDiscordId;
  if (b.targetId) {
    const c = await deps.prisma.contribution.findUnique({ where: { id: b.targetId }, select: { memberDiscordId: true } });
    if (!c) return failure('not_found');
    memberId = c.memberDiscordId;
  }
  if (!memberId) return validationError([{ field: 'memberDiscordId', message: 'Choisissez le membre.' }]);
  const member = await deps.prisma.user.findUnique({
    where: { discordId: memberId },
    select: { discordId: true, roleIds: true, inGuild: true },
  });
  if (!member) return failure('member_not_found');
  const auth = await authoritativeDecision(deps, g.ctx, member);
  if (!auth.ok) return auth.response;
  if (!auth.decision.allowed)
    return denyResponse(deps, g.ctx, g.ip, member.discordId, auth.decision, `correction.${b.action.toLowerCase()}`);
  return null;
}

/** GET /api/corrections — historique des corrections de la session (corrections.view). ?scope=MEMBER|BANK &member=<id> &page=. */
export async function handleCorrectionHistory(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['corrections.view'],
    userLimit: { name: 'corrections-read', limit: 60, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const q = new URL(req.url).searchParams;
  const scope = q.get('scope');
  const member = q.get('member');
  const page = Number(q.get('page') ?? '1');
  if ((scope && scope !== 'MEMBER' && scope !== 'BANK') || (member && !SNOWFLAKE.test(member)) || !Number.isInteger(page) || page < 1)
    return apiError(400, 'requete_invalide', 'Paramètres invalides.');
  return jsonResponse(
    await listCorrectionHistory(deps.prisma, {
      scope: scope === 'MEMBER' || scope === 'BANK' ? scope : undefined,
      memberDiscordId: member ?? undefined,
      page,
    }),
  );
}

/** GET /api/corrections/targets?scope=MEMBER&member=<id> | scope=BANK — écritures de la session active que l'on peut corriger (corrections.apply). */
export async function handleCorrectionTargets(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['corrections.apply'],
    consider: CONSIDER,
    userLimit: { name: 'corrections-targets', limit: 60, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const q = new URL(req.url).searchParams;
  const scope = q.get('scope');
  const sessionId = await resolveSessionId(deps.prisma);
  if (scope === 'BANK') {
    if (
      !g.ctx.permissions.has('treasury.history.view') ||
      (!g.ctx.permissions.has('treasury.correct') && !g.ctx.permissions.has('treasury.create'))
    )
      return apiError(403, 'permission_insuffisante', 'Vous n’avez pas la permission d’effectuer cette action.');
    const rows = await deps.prisma.treasuryEntry.findMany({
      where: { sessionId, kind: { not: 'ADJUSTMENT' } },
      include: { category: { select: { name: true } }, correctionRedoneBy: { select: { id: true } } },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: 100,
    });
    return jsonResponse({
      targets: rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        label: r.category?.name ?? '—',
        amount: r.amount.toFixed(0),
        occurredAt: r.occurredAt.toISOString(),
        comment: r.comment,
        status: r.status,
        version: r.version,
        redone: Boolean(r.correctionRedoneBy),
      })),
    });
  }
  const member = q.get('member');
  if (scope !== 'MEMBER' || !member || !SNOWFLAKE.test(member)) return apiError(400, 'requete_invalide', 'Paramètres invalides.');
  if (
    !g.ctx.permissions.has('contributions.history.view') ||
    (!g.ctx.permissions.has('contributions.correct') && !g.ctx.permissions.has('contributions.create'))
  )
    return apiError(403, 'permission_insuffisante', 'Vous n’avez pas la permission d’effectuer cette action.');
  const rows = await deps.prisma.contribution.findMany({
    where: { sessionId, memberDiscordId: member },
    include: { correctionRedoneBy: { select: { id: true } } },
    orderBy: [{ contributedAt: 'desc' }, { id: 'desc' }],
    take: 100,
  });
  return jsonResponse({
    targets: rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      label: r.kind === 'CONTRIBUTION' ? 'Argent rapporté' : 'Argent dépensé',
      amount: r.amount.toFixed(0),
      occurredAt: r.contributedAt.toISOString(),
      comment: r.comment,
      status: r.status,
      version: r.version,
      redone: Boolean(r.correctionRedoneBy),
    })),
  });
}

/** POST /api/corrections/preview — aperçu SANS écriture (effet sur le joueur ou la banque, solde avant/après). */
export async function handlePreviewCorrection(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['corrections.apply'],
    consider: CONSIDER,
    mutate: true,
    userLimit: { name: 'corrections-preview', limit: 60, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, bodySchema, MAX_BODY);
  if (!body.ok) return body.response;
  const denied = await authorize(deps, g, body.data);
  if (denied) return denied;
  const r = await previewCorrection(deps.prisma, toInput(body.data), deps.now());
  if (r.ok) return jsonResponse({ preview: r.preview });
  return r.code === 'invalid' ? validationError(r.issues) : failure(r.code);
}

/** POST /api/corrections — applique la correction (confirmation explicite, motif obligatoire, clé d'idempotence). */
export async function handleApplyCorrection(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['corrections.apply'],
    consider: CONSIDER,
    mutate: true,
    userLimit: { name: 'corrections-apply', limit: 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const parsed = await readJson(req, applySchema, MAX_BODY);
  if (!parsed.ok) return parsed.response;
  const { idempotencyKey, ...b } = parsed.data;
  // La version affichée à l'aperçu fait foi : sans elle, une écriture modifiée entre-temps serait corrigée à l'aveugle.
  if (b.targetId && b.action !== 'ADD' && b.action !== 'REDO' && b.expectedVersion === undefined)
    return validationError([{ field: 'expectedVersion', message: 'Relancez l’aperçu : la version de l’écriture est requise.' }]);
  const denied = await authorize(deps, g, b);
  if (denied) return denied;
  const r = await applyCorrection(deps.prisma, { actor: actorOf(g.ctx, g.ip), input: toInput(b), idempotencyKey, now: deps.now() });
  if (r.ok) {
    // Journal d'audit : identifiants et nature seulement (jamais de montant ni de motif).
    if (!r.duplicate)
      await writeAudit(deps.prisma, {
        category: 'SYSTEM',
        action: `correction.${b.action.toLowerCase()}`,
        actorDiscordId: g.ctx.user.discordId,
        actorName: g.ctx.user.username,
        targetType: b.scope === 'MEMBER' ? 'contribution' : 'treasury_entry',
        targetId: b.targetId ?? (r.scope === 'MEMBER' ? r.contribution.id : r.entry.id),
        details: { scope: b.scope, action: b.action },
        ip: g.ip,
      });
    return jsonResponse({ ...r }, r.duplicate ? 200 : 201);
  }
  return r.code === 'invalid' ? validationError(r.issues) : failure(r.code);
}

/** GET /api/corrections/members?q= — recherche de membres présents (20 au plus) pour choisir le joueur concerné (corrections.apply). */
export async function handleCorrectionMembers(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['corrections.apply', 'members.view'],
    userLimit: { name: 'corrections-members', limit: 90, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const q = (new URL(req.url).searchParams.get('q') ?? '').trim().slice(0, 40);
  if (q.length < 2) return jsonResponse({ members: [] });
  const rows = await deps.prisma.user.findMany({
    where: {
      inGuild: true,
      OR: [
        { username: { contains: q, mode: 'insensitive' } },
        { globalName: { contains: q, mode: 'insensitive' } },
        { robPseudo: { contains: q, mode: 'insensitive' } },
      ],
    },
    select: { discordId: true, username: true, globalName: true, robPseudo: true },
    orderBy: [{ username: 'asc' }, { id: 'asc' }],
    take: 20,
  });
  return jsonResponse({ members: rows.map((u) => ({ discordId: u.discordId, name: u.robPseudo ?? u.globalName ?? u.username })) });
}
