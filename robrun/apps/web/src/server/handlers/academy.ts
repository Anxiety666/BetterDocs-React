import 'server-only';
import {
  academyOverview,
  completeModule,
  ensureAcademyIfEmpty,
  getModuleView,
  listAllModules,
  listContributions,
  liveDashboard,
  refreshKnowledge,
  resetProgress,
  reviewChange,
  reviewContribution,
  saveModule,
  searchAcademy,
  setFavorite,
  submitContribution,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse, type AuthContext } from '../guard';
import { readJson, validationError } from './http';

/**
 * ZOBIUM ACADEMY et ZOBIUM LIVE. Lecture, quiz, favoris et propositions : `wiki.view`. Brouillons et relecture des propositions : `wiki.edit`.
 * Publier un module, lancer la veille et valider ses changements : `wiki.manage`. Aucune route n'attribue ni ne retire un rôle Discord.
 */
const VIEW = ['wiki.view'] as const;
const EDIT = ['wiki.edit'] as const;
const MANAGE = ['wiki.manage'] as const;
const SLUG = /^[a-z0-9][a-z0-9._-]{0,120}$/u;
const ID = /^[a-z0-9]{20,32}$/u;
const read = { name: 'academy-read', limit: 120, windowMs: 60_000 } as const;
const write = { name: 'academy-write', limit: 40, windowMs: 60_000 } as const;
const staffWrite = { name: 'academy-staff', limit: 30, windowMs: 60_000 } as const;

const actorOf = (c: AuthContext) => ({ userId: c.user.id, discordId: c.user.discordId, username: c.user.username });

/** GET /api/academy?q= — parcours, progression personnelle (si enregistrée) et recherche. */
export async function handleAcademyOverview(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: VIEW, userLimit: read });
  if (!g.ok) return g.response;
  await ensureAcademyIfEmpty(deps.prisma);
  const q = (new URL(req.url).searchParams.get('q') ?? '').slice(0, 80);
  const [overview, results] = await Promise.all([
    academyOverview(deps.prisma, g.ctx.user.id),
    q.trim().length >= 2 ? searchAcademy(deps.prisma, q) : Promise.resolve([]),
  ]);
  return jsonResponse({ ...overview, results });
}

/** GET /api/academy/modules/{slug} — jamais de bonne réponse avant la validation du quiz. */
export async function handleAcademyModule(deps: Deps, req: Request, slug: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: VIEW, userLimit: read });
  if (!g.ok) return g.response;
  if (!SLUG.test(slug)) return apiError(404, 'introuvable', 'Module introuvable.');
  await ensureAcademyIfEmpty(deps.prisma);
  const view = await getModuleView(deps.prisma, slug, g.ctx.user.id);
  return view ? jsonResponse(view) : apiError(404, 'introuvable', 'Module introuvable.');
}

const completeSchema = z
  .object({ answers: z.array(z.number().int().min(0).max(9).nullable()).max(10).nullable(), save: z.boolean() })
  .strict();

/** POST /api/academy/modules/{slug} — corrige le quiz (explications) ; enregistre la progression SEULEMENT si `save`. */
export async function handleAcademyComplete(deps: Deps, req: Request, slug: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: VIEW, mutate: true, userLimit: write });
  if (!g.ok) return g.response;
  if (!SLUG.test(slug)) return apiError(404, 'introuvable', 'Module introuvable.');
  const body = await readJson(req, completeSchema, 2048);
  if (!body.ok) return body.response;
  const r = await completeModule(deps.prisma, g.ctx.user.id, slug, body.data.answers, body.data.save);
  if (!r.ok)
    return r.code === 'not_found'
      ? apiError(404, 'introuvable', 'Module introuvable.')
      : apiError(422, 'donnees_invalides', 'Réponses invalides.');
  return jsonResponse({ result: r.result, saved: r.saved });
}

const favoriteSchema = z.object({ kind: z.enum(['MODULE', 'ENTRY']), ref: z.string().min(1).max(121), on: z.boolean() }).strict();

/** POST /api/academy/favorites */
export async function handleAcademyFavorite(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: VIEW, mutate: true, userLimit: write });
  if (!g.ok) return g.response;
  const body = await readJson(req, favoriteSchema, 1024);
  if (!body.ok) return body.response;
  const ok = await setFavorite(deps.prisma, g.ctx.user.id, body.data.kind, body.data.ref, body.data.on);
  return ok ? jsonResponse({ ok: true }) : apiError(404, 'introuvable', 'Fiche introuvable.');
}

/** DELETE /api/academy/progress — efface la progression personnelle (droit d'effacement immédiat). */
export async function handleAcademyReset(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: VIEW, mutate: true, userLimit: write });
  if (!g.ok) return g.response;
  return jsonResponse({ deleted: await resetProgress(deps.prisma, g.ctx.user.id) });
}

const contributionSchema = z
  .object({
    kind: z.enum(['TIP', 'CORRECTION', 'QUESTION']),
    targetSlug: z.string().max(121).nullable().optional(),
    text: z.string().max(1500),
  })
  .strict();

/** POST /api/academy/contributions — proposition d'un membre ; relue par le staff, jamais publiée automatiquement. */
export async function handleAcademyContribute(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: VIEW,
    mutate: true,
    userLimit: { name: 'academy-contribute', limit: 10, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, contributionSchema, 4096);
  if (!body.ok) return body.response;
  const r = await submitContribution(deps.prisma, g.ctx.user.id, body.data);
  if (r.ok) return jsonResponse({ id: r.id }, 201);
  return r.code === 'too_many'
    ? apiError(429, 'trop_de_propositions', r.message)
    : validationError([{ field: 'text', message: r.message }]);
}

// ───────────────────────────── administration (wiki.edit)
/** GET /api/admin/academy — tous les modules (brouillons compris) et les propositions en attente. */
export async function handleAdminAcademy(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: EDIT, userLimit: read });
  if (!g.ok) return g.response;
  await ensureAcademyIfEmpty(deps.prisma);
  const [modules, pending, accepted] = await Promise.all([
    listAllModules(deps.prisma),
    listContributions(deps.prisma, 'PENDING'),
    listContributions(deps.prisma, 'ACCEPTED', 20),
  ]);
  return jsonResponse({ modules, pending, accepted, canManage: g.ctx.permissions.has('wiki.manage') });
}

const quizItem = z.object({
  q: z.string().max(400),
  choices: z.array(z.string().max(300)).max(6),
  answer: z.number().int(),
  explain: z.string().max(1000),
});
const moduleSchema = z
  .object({
    expectedVersion: z.number().int().min(1).nullable(),
    module: z.object({
      slug: z.string().max(121),
      trackId: z.string().max(30),
      position: z.number().int(),
      title: z.string().max(200),
      summary: z.string().max(600),
      objectives: z.array(z.string().max(400)).max(10),
      body: z.string().max(12000),
      tips: z.array(z.string().max(600)).max(12),
      checklist: z.array(z.string().max(300)).max(14),
      quiz: z.array(quizItem).max(12),
      readingSlugs: z.array(z.string().max(121)).max(10),
      minutes: z.number().int(),
      status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']),
    }),
  })
  .strict();

/** PUT /api/admin/academy — crée ou corrige un module (brouillon : wiki.edit ; publier, archiver, corriger un publié : wiki.manage). */
export async function handleAdminSaveModule(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: EDIT, mutate: true, userLimit: staffWrite });
  if (!g.ok) return g.response;
  const body = await readJson(req, moduleSchema, 64 * 1024);
  if (!body.ok) return body.response;
  const r = await saveModule(
    deps.prisma,
    { ...actorOf(g.ctx), canManage: g.ctx.permissions.has('wiki.manage') },
    body.data.module,
    body.data.expectedVersion,
  );
  if (r.ok) return jsonResponse({ module: r.module });
  if (r.code === 'forbidden') return apiError(403, 'permission_insuffisante', r.issues[0] ?? 'Action réservée.');
  if (r.code === 'conflict' || r.code === 'exists')
    return apiError(409, r.code === 'exists' ? 'deja_existant' : 'conflit_version', r.issues[0] ?? 'Conflit.');
  return validationError(r.issues.map((message) => ({ field: 'module', message })));
}

const reviewSchema = z.object({ decision: z.enum(['ACCEPTED', 'REJECTED']), note: z.string().max(300).nullable().optional() }).strict();

/** POST /api/admin/academy/contributions/{id} */
export async function handleAdminReviewContribution(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: EDIT, mutate: true, userLimit: staffWrite });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const body = await readJson(req, reviewSchema, 1024);
  if (!body.ok) return body.response;
  const r = await reviewContribution(deps.prisma, { ...actorOf(g.ctx) }, id, body.data.decision, body.data.note ?? null, deps.now());
  if (r === 'not_found') return apiError(404, 'introuvable', 'Proposition introuvable.');
  if (r === 'already') return apiError(409, 'deja_traite', 'Cette proposition a déjà été traitée.');
  return jsonResponse({ ok: true });
}

// ───────────────────────────── ZOBIUM LIVE
/** GET /api/admin/veille — tableau de bord de la veille (lecture : wiki.edit). */
export async function handleLiveDashboard(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: EDIT, userLimit: read });
  if (!g.ok) return g.response;
  return jsonResponse({ ...(await liveDashboard(deps.prisma, deps.now())), canManage: g.ctx.permissions.has('wiki.manage') });
}

/** POST /api/admin/veille — lance la veille (wiki.manage). Aucune publication automatique : les nouveautés arrivent en brouillon. */
export async function handleLiveRefresh(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: MANAGE, mutate: true, userLimit: { name: 'live-refresh', limit: 6, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const r = await refreshKnowledge(
    { prisma: deps.prisma, now: deps.now },
    { discordId: g.ctx.user.discordId, username: g.ctx.user.username },
    deps.intelFetch,
  );
  if (r.ok) return jsonResponse(r);
  if (r.code === 'cooldown')
    return apiError(
      429,
      'trop_tot',
      `Une veille a déjà eu lieu : réessayez dans ${Math.ceil((r.retryAfterSeconds ?? 60) / 60)} minute(s).`,
    );
  if (r.code === 'busy') return apiError(409, 'deja_en_cours', 'Une veille est déjà en cours.');
  return apiError(503, 'source_indisponible', 'La source des données du jeu est indisponible : rien n’a été modifié.');
}

const changeSchema = z.object({ decision: z.enum(['VALIDATED', 'REJECTED']), note: z.string().max(300).nullable().optional() }).strict();

/** POST /api/admin/veille/changes/{id} — validation humaine d'un changement détecté (wiki.manage). */
export async function handleLiveReview(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: MANAGE, mutate: true, userLimit: staffWrite });
  if (!g.ok) return g.response;
  if (!ID.test(id)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const body = await readJson(req, changeSchema, 1024);
  if (!body.ok) return body.response;
  const r = await reviewChange(deps.prisma, actorOf(g.ctx), id, body.data.decision, body.data.note ?? null, deps.now());
  if (r === 'ok') return jsonResponse({ ok: true });
  if (r === 'already') return apiError(409, 'deja_traite', 'Ce changement a déjà été traité.');
  return apiError(404, 'introuvable', 'Changement ou fiche introuvable.');
}
