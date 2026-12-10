import 'server-only';
import {
  DIFFICULTIES,
  KNOWLEDGE_KINDS,
  KnowledgeError,
  RELIABILITIES,
  STATUSES,
  importEditorial,
  importMetaForge,
  writeAudit,
  writeEntry,
  type Difficulty,
  type KnowledgeKind,
  type KnowledgeStatus,
  type Reliability,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';
import { readJson } from './http';

/**
 * Administration de l'encyclopédie (phase 12). `wiki.edit` : brouillons ; `wiki.manage` : publier, archiver, modifier une fiche publiée,
 * lancer les imports. Les deux sont sensibles (vérification Discord en direct pour toute modification) et jamais accordées automatiquement.
 */
const EDIT = ['wiki.edit'] as const;
const MANAGE = ['wiki.manage'] as const;
const SLUG = /^[a-z0-9][a-z0-9._-]{0,120}$/;

const entrySchema = z
  .object({
    kind: z.enum(KNOWLEDGE_KINDS as unknown as [KnowledgeKind, ...KnowledgeKind[]]),
    category: z.string().regex(/^[a-z0-9-]{1,40}$/),
    nameEn: z.string().trim().min(1).max(120),
    nameFr: z.string().trim().max(120).nullable().default(null),
    summary: z.string().max(600).default(''),
    body: z.string().max(60_000).nullable().default(null),
    difficulty: z
      .enum(DIFFICULTIES as unknown as [Difficulty, ...Difficulty[]])
      .nullable()
      .default(null),
    reliability: z.enum(RELIABILITIES as unknown as [Reliability, ...Reliability[]]),
    gameVersion: z.string().trim().max(120).nullable().default(null),
    status: z.enum(STATUSES as unknown as [KnowledgeStatus, ...KnowledgeStatus[]]),
    outdatedNote: z.string().max(1000).nullable().optional(),
    synonyms: z.array(z.string().trim().min(1).max(60)).max(40).default([]),
    tags: z.array(z.string().trim().min(1).max(40)).max(30).default([]),
    verified: z.boolean().default(false),
    sources: z
      .array(
        z
          .object({
            publisher: z.string().trim().min(1).max(80),
            title: z.string().trim().max(200).default(''),
            url: z
              .string()
              .max(500)
              .regex(/^https:\/\/[^\s]+$/)
              .nullable()
              .default(null),
            language: z
              .string()
              .regex(/^[a-z]{2}$/)
              .default('fr'),
          })
          .strict(),
      )
      .max(20)
      .optional(),
  })
  .strict();

const actor = (g: { ctx: { user: { discordId: string; username: string } } }) => ({
  discordId: g.ctx.user.discordId,
  name: g.ctx.user.username,
});

/** GET — liste des fiches (tous statuts) ; filtres facultatifs. */
export async function handleWikiAdminList(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: EDIT });
  if (!g.ok) return g.response;
  const sp = new URL(req.url).searchParams;
  const q = (sp.get('q') ?? '').trim().slice(0, 80);
  const status = sp.get('status');
  const kind = sp.get('type');
  const rows = await deps.prisma.knowledgeEntry.findMany({
    where: {
      ...(status && (STATUSES as readonly string[]).includes(status) ? { status } : {}),
      ...(kind && (KNOWLEDGE_KINDS as readonly string[]).includes(kind) ? { kind } : {}),
      ...(q
        ? {
            OR: [
              { slug: { contains: q.toLowerCase(), mode: 'insensitive' as const } },
              { nameEn: { contains: q, mode: 'insensitive' as const } },
              { nameFr: { contains: q, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    },
    select: {
      slug: true,
      kind: true,
      nameEn: true,
      nameFr: true,
      status: true,
      reliability: true,
      origin: true,
      updatedAt: true,
      version: true,
    },
    orderBy: { updatedAt: 'desc' },
    take: 100,
  });
  const runs = await deps.prisma.knowledgeImportRun.findMany({
    orderBy: { startedAt: 'desc' },
    take: 5,
    select: { source: true, startedAt: true, status: true, created: true, updated: true, unchanged: true, protectedCount: true },
  });
  return jsonResponse({ entries: rows, runs, canManage: g.ctx.permissions.has('wiki.manage') });
}

/** GET — une fiche pour édition, avec ses 20 dernières révisions. */
export async function handleWikiAdminGet(deps: Deps, req: Request, slug: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: EDIT });
  if (!g.ok) return g.response;
  if (!SLUG.test(slug)) return apiError(404, 'introuvable', 'Fiche introuvable.');
  const e = await deps.prisma.knowledgeEntry.findUnique({
    where: { slug },
    include: {
      sources: { select: { publisher: true, title: true, url: true, language: true } },
      revisions: { orderBy: { version: 'desc' }, take: 20, select: { version: true, origin: true, changedFields: true, createdAt: true } },
    },
  });
  if (!e) return apiError(404, 'introuvable', 'Fiche introuvable.');
  const { id: _id, importHash: _h, nameSearch: _n, searchText: _s, ...rest } = e;
  void _id;
  void _h;
  void _n;
  void _s;
  return jsonResponse({ entry: rest });
}

/** PUT — crée ou corrige une fiche (origine MANUELLE : les champs modifiés sont verrouillés contre les imports). */
export async function handleWikiAdminPut(deps: Deps, req: Request, slug: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: EDIT, mutate: true, userLimit: { name: 'wiki-write', limit: 40, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  if (!SLUG.test(slug)) return apiError(422, 'identifiant_invalide', 'Identifiant invalide (minuscules, chiffres, tirets ; sans accents).');
  const body = await readJson(req, entrySchema, 120_000);
  if (!body.ok) return body.response;
  const d = body.data;
  const existing = await deps.prisma.knowledgeEntry.findUnique({ where: { slug }, select: { status: true } });
  const publishing = d.status !== 'DRAFT' || (existing !== null && existing.status !== 'DRAFT');
  if (publishing && !g.ctx.permissions.has('wiki.manage')) {
    return apiError(
      403,
      'permission_insuffisante',
      'Publier, archiver ou modifier une fiche publiée exige « Administrer l’encyclopédie ».',
    );
  }
  const now = deps.now();
  try {
    const r = await writeEntry(
      deps.prisma,
      {
        slug,
        kind: d.kind,
        category: d.category,
        nameEn: d.nameEn,
        nameFr: d.nameFr,
        summary: d.summary,
        body: d.body,
        difficulty: d.difficulty,
        reliability: d.reliability,
        gameVersion: d.gameVersion,
        status: d.status,
        ...(d.outdatedNote !== undefined ? { outdatedNote: d.outdatedNote } : {}),
        synonyms: d.synonyms,
        tags: d.tags,
        ...(d.verified ? { verifiedAt: now } : {}),
        ...(d.sources
          ? {
              sources: d.sources.map((s) => ({
                publisher: s.publisher,
                title: s.title,
                url: s.url ?? undefined,
                language: s.language,
                retrievedAt: now,
              })),
            }
          : {}),
      },
      'MANUAL',
      actor(g),
      now,
      { draftOnly: !g.ctx.permissions.has('wiki.manage') },
    );
    return jsonResponse({ ok: true, outcome: r.outcome });
  } catch (e) {
    if (e instanceof KnowledgeError && e.code === 'forbidden_status')
      return apiError(
        403,
        'permission_insuffisante',
        'Publier, archiver ou modifier une fiche publiée exige « Administrer l’encyclopédie ».',
      );
    if (typeof e === 'object' && e !== null && (e as { code?: unknown }).code === 'P2002')
      return apiError(409, 'conflit', 'Cette fiche vient d’être créée ou modifiée par quelqu’un d’autre : rechargez la page.');
    if (e instanceof KnowledgeError) return apiError(422, 'donnees_invalides', `Données invalides (${e.code}).`);
    throw e;
  }
}

/** POST — relance l'import des fiches rédigées puis des données MetaForge (cache partagé, quotas respectés ; corrections manuelles préservées). */
export async function handleWikiAdminImport(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: MANAGE, mutate: true, userLimit: { name: 'wiki-import', limit: 3, windowMs: 600_000 } });
  if (!g.ok) return g.response;
  // MetaForge d'abord : les fiches rédigées peuvent y renvoyer (relations résolues à la seconde passe).
  const metaforge = await importMetaForge({ prisma: deps.prisma, now: deps.now });
  const editorial = await importEditorial(deps.prisma, deps.now);
  await deps.prisma.$transaction((tx) =>
    writeAudit(tx, {
      category: 'SYSTEM',
      action: 'wiki.import_run',
      actorDiscordId: g.ctx.user.discordId,
      actorName: g.ctx.user.username,
      targetType: 'KnowledgeImportRun',
      details: { editorial: editorial.created + editorial.updated, metaforge: metaforge.status },
    }),
  );
  deps.logger.info('Import encyclopédie', { editorial: editorial.created + editorial.updated, metaforge: metaforge.status });
  return jsonResponse({ ok: true, editorial, metaforge });
}
