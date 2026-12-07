import 'server-only';
import {
  DiscordApiError,
  DiscordUnavailableError,
  LEDGER_SOURCES,
  LEDGER_STATUSES,
  MAX_LEDGER_PAGE_SIZE,
  PERIOD_KINDS,
  applyTreasuryRoles,
  cancelTreasuryEntry,
  correctTreasuryEntry,
  createCategory,
  getTreasurySummary,
  initializeTreasury,
  inspectTreasuryRoles,
  listCategories,
  listInitializations,
  listReconciliations,
  listTreasuryLedger,
  previewReconciliation,
  reconcileTreasury,
  recordTreasuryEntry,
  resolvePeriod,
  updateCategory,
  type PermissionKey,
  type ReviseEntryResult,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse, type AuthContext } from '../guard';
import { parseQuery, readJson, validationError } from './http';

const MAX_BODY = 4 * 1024;
const ID = /^[A-Za-z0-9_-]{3,40}$/;
const KEY = /^[A-Za-z0-9_-]{16,64}$/;
const date = z.iso.datetime({ offset: true }).transform((s) => new Date(s));
// Les montants sont des CHAÎNES : un nombre JSON (flottant) est refusé par le schéma, jamais arrondi en silence.
const amountText = z.string().max(40);

const periodFields = {
  period: z.enum(PERIOD_KINDS).default('all'),
  from: z.string().max(10).optional(),
  to: z.string().max(10).optional(),
};

const summaryQuery = z.object({ ...periodFields }).strict();

const ledgerQuery = z
  .object({
    ...periodFields,
    source: z.enum(LEDGER_SOURCES).default('all'),
    direction: z.enum(['IN', 'OUT']).optional(),
    categoryId: z.string().regex(ID).optional(),
    status: z.enum(LEDGER_STATUSES).default('all'),
    q: z.string().max(64).optional(),
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_LEDGER_PAGE_SIZE).default(25),
  })
  .strict();

const recordSchema = z
  .object({
    kind: z.enum(['INCOME', 'EXPENSE']),
    categoryId: z.string().regex(ID),
    amount: amountText,
    occurredAt: date,
    comment: z.string().max(2000).nullable().optional(),
    idempotencyKey: z.string().regex(KEY),
  })
  .strict();

const correctSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    amount: amountText.optional(),
    occurredAt: date.optional(),
    comment: z.string().max(2000).nullable().optional(),
    categoryId: z.string().regex(ID).optional(),
    reason: z.string().max(2000),
  })
  .strict();

const cancelSchema = z.object({ expectedVersion: z.number().int().min(1), reason: z.string().max(2000) }).strict();

const initSchema = z
  .object({
    confirm: z.boolean(),
    amount: amountText,
    effectiveAt: date,
    note: z.string().max(2000),
    idempotencyKey: z.string().regex(KEY),
  })
  .strict();

const reconcileSchema = z
  .object({
    declaredAmount: amountText,
    /** Aperçu seul (n'écrit rien) ou enregistrement du constat. */
    dryRun: z.boolean().default(false),
    expectedComputed: z.string().max(40).optional(),
    regularize: z.boolean().default(false),
    reason: z.string().max(2000).nullable().optional(),
    note: z.string().max(2000).nullable().optional(),
    confirm: z.boolean().default(false),
    idempotencyKey: z.string().regex(KEY).optional(),
  })
  .strict();

const categorySchema = z.object({ name: z.string().max(200), direction: z.enum(['IN', 'OUT']) }).strict();
const categoryPatchSchema = z.object({ name: z.string().max(200).optional(), active: z.boolean().optional() }).strict();

const actorOf = (ctx: AuthContext, ip: string) => ({ discordId: ctx.user.discordId, username: ctx.user.username, ip });

const NOT_INITIALIZED = apiError(
  409,
  'caisse_non_initialisee',
  'La caisse n’est pas encore initialisée : le fondateur doit d’abord indiquer le montant réellement disponible en jeu.',
);

function capabilities(perms: ReadonlySet<PermissionKey>) {
  return {
    canViewHistory: perms.has('treasury.history.view'),
    canCreate: perms.has('treasury.create'),
    canCorrect: perms.has('treasury.correct') && perms.has('treasury.history.view'),
    canReconcile: perms.has('treasury.reconcile'),
  };
}

const CAP_CONSIDER = [
  'treasury.history.view',
  'treasury.create',
  'treasury.correct',
  'treasury.reconcile',
] as const satisfies readonly PermissionKey[];

/** GET /api/treasury/summary — solde calculé, totaux, évolution, répartition (exige treasury.view). */
export async function handleTreasurySummary(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['treasury.view'],
    consider: CAP_CONSIDER,
    userLimit: { name: 'treasury-summary', limit: 120, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const q = parseQuery(req, summaryQuery);
  if (!q.ok) return q.response;
  const period = resolvePeriod({ kind: q.data.period, from: q.data.from, to: q.data.to, now: deps.now() });
  if (!period.ok) return validationError([{ field: 'period', message: period.message }]);
  const summary = await getTreasurySummary(deps.prisma, { period: period.period, now: deps.now() });
  return jsonResponse({ ...summary, capabilities: capabilities(g.ctx.permissions) });
}

/** GET /api/treasury/ledger — historique chronologique (exige treasury.history.view ; champs des finances individuelles selon vos droits). */
export async function handleTreasuryLedger(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['treasury.history.view'],
    consider: ['contributions.view', 'contributions.history.view', 'treasury.correct'],
    userLimit: { name: 'treasury-ledger', limit: 120, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const q = parseQuery(req, ledgerQuery);
  if (!q.ok) return q.response;
  const period = resolvePeriod({ kind: q.data.period, from: q.data.from, to: q.data.to, now: deps.now() });
  if (!period.ok) return validationError([{ field: 'period', message: period.message }]);
  const perms = g.ctx.permissions;
  const page = await listTreasuryLedger(deps.prisma, {
    period: period.period,
    source: q.data.source,
    direction: q.data.direction,
    categoryId: q.data.categoryId,
    status: q.data.status,
    q: q.data.q,
    page: q.data.page,
    pageSize: q.data.pageSize,
    viewer: { members: perms.has('contributions.view'), details: perms.has('contributions.history.view') },
  });
  const canCorrect = perms.has('treasury.correct');
  return jsonResponse({ ...page, lines: page.lines.map((l) => ({ ...l, editable: l.editable && canCorrect })) });
}

// ------------------------------------------------------------------------------------------------------- catégories

/** GET /api/treasury/categories — catégories actives (treasury.view, .create ou .reconcile) ; `?all=1` (toutes) exige treasury.reconcile. */
export async function handleListCategories(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: [],
    anyOf: ['treasury.view', 'treasury.create', 'treasury.reconcile'],
    consider: ['treasury.reconcile'],
    userLimit: { name: 'treasury-categories', limit: 120, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const all = new URL(req.url).searchParams.get('all') === '1';
  if (all && !g.ctx.permissions.has('treasury.reconcile'))
    return apiError(403, 'permission_insuffisante', 'Vous n’avez pas la permission d’effectuer cette action.');
  return jsonResponse({ categories: await listCategories(deps.prisma, { includeInactive: all }) });
}

function categoryFailure(code: 'invalid' | 'duplicate' | 'not_found', message?: string): Response {
  if (code === 'duplicate')
    return apiError(409, 'categorie_existante', 'Une catégorie de ce nom existe déjà pour ce sens (recette ou dépense).');
  if (code === 'not_found') return apiError(404, 'categorie_introuvable', 'Cette catégorie est introuvable.');
  return validationError([{ field: 'name', message: message ?? 'Nom invalide.' }]);
}

/** POST /api/treasury/categories — crée une catégorie (treasury.reconcile). */
export async function handleCreateCategory(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['treasury.reconcile'],
    mutate: true,
    userLimit: { name: 'treasury-category-write', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, categorySchema, MAX_BODY);
  if (!body.ok) return body.response;
  const r = await createCategory(deps.prisma, {
    actor: actorOf(g.ctx, g.ip),
    name: body.data.name,
    direction: body.data.direction,
    now: deps.now(),
  });
  return r.ok ? jsonResponse({ category: r.category }, 201) : categoryFailure(r.code, 'message' in r ? r.message : undefined);
}

/** PATCH /api/treasury/categories/{id} — renomme, active ou désactive (jamais supprimée). */
export async function handleUpdateCategory(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['treasury.reconcile'],
    mutate: true,
    userLimit: { name: 'treasury-category-write', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant de catégorie invalide.');
  const body = await readJson(req, categoryPatchSchema, MAX_BODY);
  if (!body.ok) return body.response;
  if (body.data.name === undefined && body.data.active === undefined)
    return apiError(400, 'requete_invalide', 'Aucune modification demandée.');
  const r = await updateCategory(deps.prisma, {
    actor: actorOf(g.ctx, g.ip),
    id,
    name: body.data.name,
    active: body.data.active,
    now: deps.now(),
  });
  return r.ok ? jsonResponse({ category: r.category }) : categoryFailure(r.code, 'message' in r ? r.message : undefined);
}

// --------------------------------------------------------------------------------------------------------- opérations

/** POST /api/treasury/entries — enregistre une recette ou une dépense collective (treasury.create ; idempotent par clé). */
export async function handleRecordEntry(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['treasury.create'],
    mutate: true,
    userLimit: { name: 'treasury-write', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, recordSchema, MAX_BODY);
  if (!body.ok) return body.response;
  const r = await recordTreasuryEntry(deps.prisma, {
    actor: actorOf(g.ctx, g.ip),
    kind: body.data.kind,
    categoryId: body.data.categoryId,
    input: { amount: body.data.amount, occurredAt: body.data.occurredAt, comment: body.data.comment },
    idempotencyKey: body.data.idempotencyKey,
    now: deps.now(),
  });
  if (r.ok) return jsonResponse({ entry: r.entry, duplicate: r.duplicate }, r.duplicate ? 200 : 201);
  switch (r.code) {
    case 'not_initialized':
      return NOT_INITIALIZED;
    case 'category_invalid':
      return validationError([
        { field: 'categoryId', message: 'Catégorie introuvable, désactivée ou incompatible avec ce type d’opération.' },
      ]);
    case 'key_conflict':
      return apiError(409, 'cle_reutilisee', 'Cette demande a déjà été utilisée avec d’autres données. Rouvrez la fenêtre de saisie.');
    case 'invalid':
      return validationError(r.issues);
  }
}

function reviseResponse(r: ReviseEntryResult): Response {
  if (r.ok) return jsonResponse({ entry: r.entry });
  switch (r.code) {
    case 'not_found':
      return apiError(404, 'operation_introuvable', 'Cette opération est introuvable.');
    case 'cancelled':
      return apiError(409, 'operation_annulee', 'Cette opération est annulée : elle ne peut plus être modifiée.');
    case 'archived':
      return apiError(409, 'session_archivee', 'Cette opération appartient à une session de jeu archivée : elle est en lecture seule.');
    case 'adjustment_immutable':
      return apiError(
        409,
        'regularisation_immuable',
        'Une régularisation ne se modifie pas : compensez-la par une nouvelle régularisation depuis le rapprochement.',
      );
    case 'category_invalid':
      return validationError([
        { field: 'categoryId', message: 'Catégorie introuvable, désactivée ou incompatible avec ce type d’opération.' },
      ]);
    case 'conflict':
      return new Response(
        JSON.stringify({
          erreur: 'conflit_version',
          message: 'Cette opération a été modifiée entre-temps. Rechargez-la avant de réessayer.',
          current: r.current,
        }),
        { status: 409, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } },
      );
    case 'invalid':
      return validationError(r.issues);
  }
}

/** POST /api/treasury/entries/{id}/correct — corrige une opération (treasury.correct + treasury.history.view, motif obligatoire). */
export async function handleCorrectEntry(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['treasury.correct', 'treasury.history.view'],
    mutate: true,
    userLimit: { name: 'treasury-revise', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant d’opération invalide.');
  const body = await readJson(req, correctSchema, MAX_BODY);
  if (!body.ok) return body.response;
  return reviseResponse(
    await correctTreasuryEntry(deps.prisma, {
      actor: actorOf(g.ctx, g.ip),
      entryId: id,
      expectedVersion: body.data.expectedVersion,
      reason: body.data.reason,
      now: deps.now(),
      changes: { amount: body.data.amount, occurredAt: body.data.occurredAt, comment: body.data.comment, categoryId: body.data.categoryId },
    }),
  );
}

/** POST /api/treasury/entries/{id}/cancel — annule une opération (définitif et tracé, motif obligatoire). */
export async function handleCancelEntry(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['treasury.correct', 'treasury.history.view'],
    mutate: true,
    userLimit: { name: 'treasury-revise', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant d’opération invalide.');
  const body = await readJson(req, cancelSchema, MAX_BODY);
  if (!body.ok) return body.response;
  return reviseResponse(
    await cancelTreasuryEntry(deps.prisma, {
      actor: actorOf(g.ctx, g.ip),
      entryId: id,
      expectedVersion: body.data.expectedVersion,
      reason: body.data.reason,
      now: deps.now(),
    }),
  );
}

// ------------------------------------------------------------------------------- initialisation et rapprochement

/** GET /api/treasury/initialization — initialisations enregistrées (la plus récente fait foi) et rapprochements passés (treasury.reconcile). */
export async function handleGetInitialization(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['treasury.reconcile'],
    userLimit: { name: 'treasury-init-read', limit: 60, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const initializations = await listInitializations(deps.prisma);
  return jsonResponse({ initializations, current: initializations[0] ?? null, reconciliations: await listReconciliations(deps.prisma) });
}

/**
 * POST /api/treasury/initialization — initialise la caisse (treasury.reconcile) avec le montant RÉELLEMENT disponible en jeu à une date précise.
 * `confirm: true` obligatoire. Les opérations antérieures à cette date ne sont jamais comptées.
 */
export async function handleInitialize(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['treasury.reconcile'],
    mutate: true,
    userLimit: { name: 'treasury-init', limit: 10, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, initSchema, MAX_BODY);
  if (!body.ok) return body.response;
  if (!body.data.confirm)
    return apiError(
      422,
      'confirmation_requise',
      'Confirmez explicitement que ce montant est celui réellement disponible en jeu à cette date.',
    );
  const r = await initializeTreasury(deps.prisma, {
    actor: actorOf(g.ctx, g.ip),
    amount: body.data.amount,
    effectiveAt: body.data.effectiveAt,
    note: body.data.note,
    idempotencyKey: body.data.idempotencyKey,
    now: deps.now(),
  });
  if (r.ok)
    return jsonResponse({ initialization: r.initialization, duplicate: r.duplicate, replaced: r.replaced }, r.duplicate ? 200 : 201);
  if (r.code === 'key_conflict')
    return apiError(409, 'cle_reutilisee', 'Cette demande a déjà été utilisée avec d’autres données. Rouvrez la fenêtre de saisie.');
  return validationError(r.issues);
}

/**
 * POST /api/treasury/reconcile — rapprochement (treasury.reconcile). `dryRun: true` : compare sans rien écrire (l'écart s'affiche).
 * Sinon enregistre le constat ; `regularize: true` ajoute une opération DISTINCTE (motif obligatoire) ; `confirm: true` exigé.
 */
export async function handleReconcile(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['treasury.reconcile'],
    mutate: true,
    userLimit: { name: 'treasury-reconcile', limit: 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, reconcileSchema, MAX_BODY);
  if (!body.ok) return body.response;
  const d = body.data;
  if (d.dryRun) {
    const p = await previewReconciliation(deps.prisma, { declared: d.declaredAmount });
    if (p.ok) return jsonResponse({ preview: p.preview });
    return p.code === 'not_initialized' ? NOT_INITIALIZED : validationError(p.issues);
  }
  if (!d.confirm) return apiError(422, 'confirmation_requise', 'Confirmez explicitement l’enregistrement de ce rapprochement.');
  if (!d.idempotencyKey || d.expectedComputed === undefined)
    return apiError(400, 'requete_invalide', 'Clé d’idempotence et solde attendu requis.');
  const r = await reconcileTreasury(deps.prisma, {
    actor: actorOf(g.ctx, g.ip),
    declaredAmount: d.declaredAmount,
    expectedComputed: d.expectedComputed,
    regularize: d.regularize,
    reason: d.reason,
    note: d.note,
    idempotencyKey: d.idempotencyKey,
    now: deps.now(),
  });
  if (r.ok) return jsonResponse({ reconciliation: r.reconciliation, duplicate: r.duplicate }, r.duplicate ? 200 : 201);
  switch (r.code) {
    case 'not_initialized':
      return NOT_INITIALIZED;
    case 'key_conflict':
      return apiError(409, 'cle_reutilisee', 'Cette demande a déjà été utilisée avec d’autres données. Rouvrez la fenêtre de saisie.');
    case 'no_gap':
      return apiError(409, 'aucun_ecart', 'Aucun écart à régulariser : le solde calculé correspond au montant déclaré.');
    case 'gap_too_large':
      return apiError(422, 'ecart_trop_grand', 'L’écart dépasse le plafond d’une opération (10¹⁵) : vérifiez le montant déclaré.');
    case 'balance_changed':
      return new Response(
        JSON.stringify({
          erreur: 'solde_modifie',
          message: 'Le solde calculé a changé depuis la comparaison. Relancez la comparaison avant d’enregistrer.',
          computed: r.computed,
        }),
        { status: 409, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } },
      );
    case 'invalid':
      return validationError(r.issues);
  }
}

// ----------------------------------------------------------------------------------------------- rôles (administration)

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

/** GET /api/admin/treasury-roles — droits de trésorerie manquants par rôle (Capitaine, Officier), modèle Fondateur, Recrue. */
export async function handleGetTreasuryRoles(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: AREA, userLimit: { name: 'treasury-roles', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const live = await liveRolesOr503(deps);
  if (!live.ok) return live.response;
  return jsonResponse({ state: await inspectTreasuryRoles(deps.prisma, { liveRoles: live.roles, guildId: deps.config.guildId }) });
}

const applyRolesSchema = z.object({ confirm: z.boolean(), includeFounderTemplate: z.boolean().default(true) }).strict();

/** POST /api/admin/treasury-roles — accorde (en ajout) les droits de trésorerie aux rôles Capitaine/Officier et complète le modèle Fondateur. `confirm: true` obligatoire. */
export async function handleApplyTreasuryRoles(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: AREA,
    mutate: true,
    userLimit: { name: 'treasury-roles-apply', limit: 10, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, applyRolesSchema, 1024);
  if (!body.ok) return body.response;
  if (!body.data.confirm) return apiError(422, 'confirmation_requise', 'Confirmez explicitement l’attribution des droits de trésorerie.');
  const live = await liveRolesOr503(deps);
  if (!live.ok) return live.response;
  const at = { liveRoles: live.roles, guildId: deps.config.guildId };
  const result = await applyTreasuryRoles(deps.prisma, {
    actor: { discordId: g.ctx.user.discordId, username: g.ctx.user.username, roleIds: g.ctx.roleIds, isOwner: g.ctx.isOwner },
    ...at,
    includeFounderTemplate: body.data.includeFounderTemplate,
    ip: g.ip,
  });
  return jsonResponse({ result, state: await inspectTreasuryRoles(deps.prisma, at) });
}
