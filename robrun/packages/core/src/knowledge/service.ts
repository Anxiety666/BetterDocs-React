import { createHash } from 'node:crypto';
import { Prisma, type Db, type PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import {
  DIFFICULTIES,
  KNOWLEDGE_KINDS,
  RELIABILITIES,
  SLUG_RE,
  STATUSES,
  type Difficulty,
  type KnowledgeKind,
  type KnowledgeStatus,
  type Reliability,
  type RelationType,
} from './constants';
import { buildNameSearch, buildSearchText, queryTerms } from './normalize';

export interface SourceInput {
  publisher: string;
  title?: string;
  url?: string | null;
  language?: string;
  retrievedAt: Date;
  note?: string | null;
}
export interface RelationInput {
  toSlug: string;
  type: RelationType;
}
export interface EntryInput {
  slug: string;
  kind: KnowledgeKind;
  category: string;
  nameEn: string;
  nameFr?: string | null;
  summary?: string;
  body?: string | null;
  data?: Prisma.InputJsonValue;
  difficulty?: Difficulty | null;
  reliability?: Reliability;
  gameVersion?: string | null;
  verifiedAt?: Date | null;
  synonyms?: string[];
  tags?: string[];
  status?: KnowledgeStatus;
  sources?: SourceInput[];
  relations?: RelationInput[];
  outdatedNote?: string | null;
}

/** Champs qu'un import peut écrire, et qu'une correction manuelle verrouille. */
export const IMPORTABLE_FIELDS = [
  'category',
  'nameEn',
  'nameFr',
  'summary',
  'body',
  'data',
  'difficulty',
  'reliability',
  'gameVersion',
  'synonyms',
  'tags',
] as const;
type Importable = (typeof IMPORTABLE_FIELDS)[number];

const stable = (v: unknown): string =>
  JSON.stringify(v, (_k, x: unknown) =>
    x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x,
  );
const hashOf = (o: unknown) => createHash('sha256').update(stable(o)).digest('hex').slice(0, 32);

/** Passages indexables indépendamment (≤ 900 caractères), chacun avec son titre : base du futur RAG. */
export function buildChunks(e: {
  nameEn: string;
  nameFr?: string | null;
  summary: string;
  body?: string | null;
  data: unknown;
}): { heading: string; text: string }[] {
  const title = e.nameFr ? `${e.nameFr} (${e.nameEn})` : e.nameEn;
  const out: { heading: string; text: string }[] = [];
  const facts = factsLine(e.data);
  const head = [e.summary, facts].filter(Boolean).join(' — ');
  if (head) out.push({ heading: title, text: head.slice(0, 900) });
  let heading = title;
  let buf = '';
  const flush = () => {
    if (buf.trim()) out.push({ heading, text: buf.trim().slice(0, 1800) });
    buf = '';
  };
  for (const line of (e.body ?? '').split('\n')) {
    const h = /^#{1,4}\s+(.*)$/.exec(line);
    if (h) {
      flush();
      heading = `${title} · ${h[1]?.trim() ?? ''}`.slice(0, 160);
    } else if (buf.length + line.length > 900) {
      flush();
      buf = line + '\n';
    } else buf += line + '\n';
  }
  flush();
  return out.slice(0, 60);
}

/** Résumé des données structurées (clé: valeur) pour l'indexation et les passages : uniquement des scalaires courts. */
function factsLine(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  return Object.entries(data as Record<string, unknown>)
    .filter(([, v]) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')
    .slice(0, 16)
    .map(([k, v]) => `${k} ${String(v)}`)
    .join(', ')
    .slice(0, 500);
}

function validate(i: EntryInput): void {
  if (!SLUG_RE.test(i.slug)) throw new KnowledgeError('invalid_slug');
  if (!(KNOWLEDGE_KINDS as readonly string[]).includes(i.kind)) throw new KnowledgeError('invalid_kind');
  if (i.difficulty && !(DIFFICULTIES as readonly string[]).includes(i.difficulty)) throw new KnowledgeError('invalid_difficulty');
  if (i.reliability && !(RELIABILITIES as readonly string[]).includes(i.reliability)) throw new KnowledgeError('invalid_reliability');
  if (i.status && !(STATUSES as readonly string[]).includes(i.status)) throw new KnowledgeError('invalid_status');
  if (!/^[a-z0-9-]{1,40}$/.test(i.category)) throw new KnowledgeError('invalid_category');
  if (!i.nameEn.trim() || i.nameEn.length > 120) throw new KnowledgeError('invalid_name');
  if ((i.summary ?? '').length > 600 || (i.body ?? '').length > 60000) throw new KnowledgeError('too_long');
  for (const s of i.sources ?? []) if (s.url && !/^https:\/\/[^\s]+$/.test(s.url)) throw new KnowledgeError('invalid_source_url');
}

export class KnowledgeError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export type WriteMode = 'IMPORT' | 'MANUAL';
export type WriteOutcome = 'created' | 'updated' | 'unchanged' | 'protected';

/**
 * Écriture unique d'une fiche (import ET correction manuelle). Historique en ajout seul, passages et texte de recherche reconstruits.
 * - IMPORT : ne touche jamais aux champs verrouillés (corrigés à la main) ; sans changement réel, ne fait rien ;
 * - MANUAL : verrouille les champs modifiés d'une fiche importée, pour qu'un prochain import ne les écrase pas ; auditée.
 */
export async function writeEntry(
  prisma: PrismaClient,
  input: EntryInput,
  mode: WriteMode,
  actor?: { discordId?: string | null; name?: string | null },
  now: Date = new Date(),
  guard: { draftOnly?: boolean } = {},
): Promise<{ outcome: WriteOutcome; id: string }> {
  validate(input);
  return prisma.$transaction(async (tx) => {
    const existing = await tx.knowledgeEntry.findUnique({ where: { slug: input.slug } });
    // Contrôle relu DANS la transaction : un rédacteur ne peut ni publier ni modifier une fiche passée entre-temps hors brouillon.
    if (guard.draftOnly && (input.status ?? 'DRAFT') !== 'DRAFT') throw new KnowledgeError('forbidden_status');
    if (guard.draftOnly && existing && existing.status !== 'DRAFT') throw new KnowledgeError('forbidden_status');
    const cleanFr = input.nameFr?.trim() ?? '';
    const incoming: Record<Importable, unknown> = {
      category: input.category,
      nameEn: input.nameEn.trim(),
      nameFr: cleanFr.length > 0 ? cleanFr : null,
      summary: (input.summary ?? '').trim(),
      body: input.body ?? null,
      data: input.data ?? {},
      difficulty: input.difficulty ?? null,
      reliability: input.reliability ?? 'TO_CONFIRM',
      gameVersion: input.gameVersion ?? null,
      synonyms: input.synonyms ?? [],
      tags: input.tags ?? [],
    };
    const importHash = hashOf(incoming);

    let id: string;
    let outcome: WriteOutcome;
    let changed: string[];
    if (!existing) {
      const created = await tx.knowledgeEntry.create({
        data: {
          slug: input.slug,
          kind: input.kind,
          data: input.data ?? {},
          category: input.category,
          nameEn: input.nameEn.trim(),
          summary: (input.summary ?? '').trim(),
          synonyms: input.synonyms ?? [],
          tags: input.tags ?? [],
          reliability: input.reliability ?? 'TO_CONFIRM',
          difficulty: input.difficulty ?? null,
          nameFr: cleanFr.length > 0 ? cleanFr : null,
          body: input.body ?? null,
          gameVersion: input.gameVersion ?? null,
          verifiedAt: input.verifiedAt ?? null,
          status: input.status ?? 'DRAFT',
          publishedAt: input.status === 'PUBLISHED' ? now : null,
          origin: mode,
          importHash: mode === 'IMPORT' ? importHash : null,
          outdatedNote: input.outdatedNote ?? null,
          nameSearch: '',
          searchText: '',
        },
      });
      id = created.id;
      outcome = 'created';
      changed = [...IMPORTABLE_FIELDS];
    } else {
      id = existing.id;
      const locked = new Set(existing.lockedFields);
      const current = existing as unknown as Record<string, unknown>;
      // Correction manuelle : seuls les champs fournis sont écrits (un champ absent est conservé, jamais remis à zéro).
      const provided = (f: Importable) => (input as unknown as Record<string, unknown>)[f] !== undefined;
      const writable = mode === 'IMPORT' ? IMPORTABLE_FIELDS.filter((f) => !locked.has(f)) : IMPORTABLE_FIELDS.filter(provided);
      const patch: Record<string, unknown> = {};
      for (const f of writable) if (stable(current[f]) !== stable(incoming[f])) patch[f] = incoming[f];
      changed = Object.keys(patch);
      const skipped = mode === 'IMPORT' ? IMPORTABLE_FIELDS.filter((f) => locked.has(f) && stable(current[f]) !== stable(incoming[f])) : [];
      if (mode === 'IMPORT' && changed.length === 0) {
        if (skipped.length > 0) return { outcome: 'protected' as const, id };
        if (existing.importHash !== importHash) await tx.knowledgeEntry.update({ where: { id }, data: { importHash } });
        return { outcome: 'unchanged' as const, id };
      }
      if (mode === 'MANUAL') {
        const wantStatus = input.status && input.status !== existing.status ? input.status : null;
        if (changed.length === 0 && !wantStatus && input.verifiedAt === undefined && input.outdatedNote === undefined)
          return { outcome: 'unchanged' as const, id };
        if (existing.origin === 'IMPORT') patch.lockedFields = [...new Set([...existing.lockedFields, ...changed])];
        if (wantStatus) {
          patch.status = wantStatus;
          if (wantStatus === 'PUBLISHED' && !existing.publishedAt) patch.publishedAt = now;
        }
        if (input.verifiedAt !== undefined) patch.verifiedAt = input.verifiedAt;
        if (input.outdatedNote !== undefined) patch.outdatedNote = input.outdatedNote;
      } else {
        patch.importHash = importHash;
      }
      outcome = 'updated';
      await tx.knowledgeEntry.update({
        where: { id },
        data: { ...(patch as Prisma.KnowledgeEntryUpdateInput), version: { increment: 1 } },
      });
    }

    const row = await tx.knowledgeEntry.findUniqueOrThrow({ where: { id } });
    const synonyms = row.synonyms;
    const chunks = buildChunks(row);
    await tx.knowledgeEntry.update({
      where: { id },
      data: {
        nameSearch: buildNameSearch(row.nameEn, row.nameFr, synonyms),
        searchText: buildSearchText([
          row.nameEn,
          row.nameFr,
          synonyms,
          row.tags,
          row.summary,
          row.category,
          row.kind,
          factsLine(row.data),
          row.body?.slice(0, 8000),
        ]),
      },
    });
    await tx.knowledgeChunk.deleteMany({ where: { entryId: id } });
    if (chunks.length)
      await tx.knowledgeChunk.createMany({
        data: chunks.map((c, ord) => ({
          entryId: id,
          ord,
          heading: c.heading,
          text: c.text,
          searchText: buildSearchText([c.heading, c.text]),
        })),
      });
    if (input.sources) {
      await tx.knowledgeSource.deleteMany({ where: { entryId: id } });
      if (input.sources.length)
        await tx.knowledgeSource.createMany({
          data: input.sources.map((s) => ({
            entryId: id,
            publisher: s.publisher,
            title: s.title ?? '',
            url: s.url ?? null,
            language: s.language ?? 'en',
            retrievedAt: s.retrievedAt,
            note: s.note ?? null,
          })),
        });
    }
    if (input.relations) {
      await tx.knowledgeRelation.deleteMany({ where: { fromId: id } });
      const targets = await tx.knowledgeEntry.findMany({
        where: { slug: { in: input.relations.map((r) => r.toSlug) } },
        select: { id: true, slug: true },
      });
      const bySlug = new Map(targets.map((t) => [t.slug, t.id]));
      const rows = input.relations.flatMap((r) =>
        bySlug.has(r.toSlug) && bySlug.get(r.toSlug) !== id ? [{ fromId: id, toId: bySlug.get(r.toSlug)!, type: r.type }] : [],
      );
      if (rows.length) await tx.knowledgeRelation.createMany({ data: rows, skipDuplicates: true });
    }
    const after = await tx.knowledgeEntry.findUniqueOrThrow({ where: { id } });
    await tx.knowledgeRevision.create({
      data: { entryId: id, version: after.version, origin: mode, changedFields: changed, snapshot: revisionSnapshot(after) },
    });
    if (mode === 'MANUAL') {
      await writeAudit(tx, {
        category: 'SYSTEM',
        action: outcome === 'created' ? 'wiki.entry_created' : 'wiki.entry_updated',
        actorDiscordId: actor?.discordId ?? null,
        actorName: actor?.name ?? null,
        targetType: 'KnowledgeEntry',
        targetId: id,
        details: { slug: after.slug, fields: changed, status: after.status },
      });
    }
    return { outcome, id };
  });
}

function revisionSnapshot(e: Awaited<ReturnType<Db['knowledgeEntry']['findUniqueOrThrow']>>): Prisma.InputJsonValue {
  return {
    slug: e.slug,
    kind: e.kind,
    category: e.category,
    nameEn: e.nameEn,
    nameFr: e.nameFr,
    summary: e.summary,
    body: e.body,
    data: e.data,
    difficulty: e.difficulty,
    status: e.status,
    reliability: e.reliability,
    gameVersion: e.gameVersion,
    synonyms: e.synonyms,
    tags: e.tags,
  };
}

// ------------------------------------------------------------------------------------------------------------ recherche
/** Raretés lisibles dans le résumé d'une fiche (« rareté épique ») ; liste fermée, jamais déduite. */
export const KNOWLEDGE_RARITIES = ['commun', 'peu commun', 'rare', 'épique', 'légendaire', 'mythique'] as const;
export type KnowledgeRarity = (typeof KNOWLEDGE_RARITIES)[number];

export interface SearchFilters {
  kinds?: KnowledgeKind[];
  /** Filtre sur la rareté écrite dans le résumé (liste fermée `KNOWLEDGE_RARITIES`) ; valeur inconnue = ignorée. */
  rarity?: string;
  category?: string;
  difficulty?: Difficulty;
  reliability?: Reliability;
  limit?: number;
  /** Décalage de pagination (inventaire de l'encyclopédie) ; 0 par défaut. */
  offset?: number;
}
export interface SearchHit {
  id: string;
  slug: string;
  kind: string;
  category: string;
  nameEn: string;
  nameFr: string | null;
  summary: string;
  reliability: string;
  difficulty: string | null;
  score: number;
}

/**
 * Recherche dans les fiches PUBLIÉES : nom exact/préfixe d'abord, puis proximité orthographique (pg_trgm, tolère les fautes de frappe),
 * puis texte intégral avec synonymes français/anglais. Tout est paramétré ; la requête est réduite à [a-z0-9 ] avant usage.
 */
export async function searchKnowledge(db: Db, rawQuery: string, f: SearchFilters = {}): Promise<SearchHit[]> {
  const { name, words, expanded } = queryTerms(rawQuery);
  const limit = Math.min(Math.max(f.limit ?? 20, 1), 200);
  const offset = Math.min(Math.max(Math.trunc(f.offset ?? 0), 0), 5000);
  const kinds = f.kinds?.length ? f.kinds : null;
  const rarityLike = (KNOWLEDGE_RARITIES as readonly string[]).includes(f.rarity ?? '') ? `%rareté ${f.rarity}%` : null;
  if (!name) {
    return db.$queryRaw<SearchHit[]>(Prisma.sql`
      SELECT id, slug, kind, category, "nameEn", "nameFr", summary, reliability, difficulty, 0::float AS score
      FROM "KnowledgeEntry"
      WHERE status = 'PUBLISHED' AND (${kinds}::text[] IS NULL OR kind = ANY(${kinds}::text[]))
        AND (${f.category ?? null}::text IS NULL OR category = ${f.category ?? null})
        AND (${f.difficulty ?? null}::text IS NULL OR difficulty = ${f.difficulty ?? null})
        AND (${f.reliability ?? null}::text IS NULL OR reliability = ${f.reliability ?? null})
        AND (${rarityLike}::text IS NULL OR summary ILIKE ${rarityLike})
      ORDER BY "nameEn", slug LIMIT ${limit} OFFSET ${offset}`);
  }
  const tsq = expanded.map((w) => `${w}:*`).join(' | ') || `${name.replace(/ /g, '')}:*`;
  void words;
  return db.$queryRaw<SearchHit[]>(Prisma.sql`
    WITH q AS (SELECT ${name}::text AS name, to_tsquery('simple', ${tsq}) AS tsq)
    SELECT e.id, e.slug, e.kind, e.category, e."nameEn", e."nameFr", e.summary, e.reliability, e.difficulty,
      (CASE WHEN e."nameSearch" = q.name THEN 3 WHEN e."nameSearch" LIKE q.name || '%' THEN 2 WHEN e."nameSearch" LIKE '%' || q.name || '%' THEN 1 ELSE 0 END
        + greatest(similarity(e."nameSearch", q.name), word_similarity(q.name, e."nameSearch")) * 2
        + ts_rank(to_tsvector('simple', e."searchText"), q.tsq))::float AS score
    FROM "KnowledgeEntry" e, q
    WHERE e.status = 'PUBLISHED'
      AND (${kinds}::text[] IS NULL OR e.kind = ANY(${kinds}::text[]))
      AND (${f.category ?? null}::text IS NULL OR e.category = ${f.category ?? null})
      AND (${f.difficulty ?? null}::text IS NULL OR e.difficulty = ${f.difficulty ?? null})
      AND (${f.reliability ?? null}::text IS NULL OR e.reliability = ${f.reliability ?? null})
      AND (${rarityLike}::text IS NULL OR e.summary ILIKE ${rarityLike})
      AND (e."nameSearch" LIKE '%' || q.name || '%'
        OR word_similarity(q.name, e."nameSearch") > 0.55
        OR similarity(e."nameSearch", q.name) > 0.3
        OR to_tsvector('simple', e."searchText") @@ q.tsq)
    ORDER BY score DESC, e."nameEn" ASC, e.slug ASC
    LIMIT ${limit} OFFSET ${offset}`);
}

export interface PassageHit {
  entryId: string;
  slug: string;
  nameEn: string;
  nameFr: string | null;
  heading: string;
  text: string;
  reliability: string;
  score: number;
}
/** Passages les plus pertinents, avec la fiche d'origine : entrée du futur assistant (réponses citées, sans rien inventer). */
export async function searchPassages(db: Db, rawQuery: string, limit = 8, kinds?: KnowledgeKind[]): Promise<PassageHit[]> {
  const { expanded } = queryTerms(rawQuery);
  if (expanded.length === 0) return [];
  const tsq = expanded.map((w) => `${w}:*`).join(' | ');
  return db.$queryRaw<PassageHit[]>(Prisma.sql`
    SELECT c."entryId" AS "entryId", e.slug, e."nameEn", e."nameFr", c.heading, c.text, e.reliability,
      ts_rank(to_tsvector('simple', c."searchText"), q.tsq)::float AS score
    FROM "KnowledgeChunk" c JOIN "KnowledgeEntry" e ON e.id = c."entryId", (SELECT to_tsquery('simple', ${tsq}) AS tsq) q
    WHERE e.status = 'PUBLISHED' AND to_tsvector('simple', c."searchText") @@ q.tsq
      AND (${kinds?.length ? kinds : null}::text[] IS NULL OR e.kind = ANY(${kinds?.length ? kinds : null}::text[]))
    ORDER BY score DESC, e.slug ASC LIMIT ${Math.min(Math.max(limit, 1), 20)}`);
}

export async function getEntryBySlug(db: Db, slug: string, opts: { includeUnpublished?: boolean } = {}) {
  if (!SLUG_RE.test(slug)) return null;
  const e = await db.knowledgeEntry.findUnique({
    where: { slug },
    include: {
      sources: { orderBy: { retrievedAt: 'desc' } },
      relationsFrom: { include: { to: { select: { slug: true, nameEn: true, nameFr: true, kind: true, status: true } } } },
      relationsTo: { include: { from: { select: { slug: true, nameEn: true, nameFr: true, kind: true, status: true } } } },
    },
  });
  if (!e) return null;
  if (e.status !== 'PUBLISHED' && !opts.includeUnpublished) return null;
  return e;
}

export interface EntryExploration {
  /** Autres fiches publiées du même type et de la même catégorie (alternatives à regarder). */
  alternatives: { slug: string; name: string; kind: string; summary: string }[];
  /** Modules de l'Académie qui citent cette fiche en lecture associée. */
  modules: { slug: string; title: string; minutes: number }[];
}

/**
 * Pistes d'exploration autour d'une fiche (lecture seule, fiches PUBLIÉES et modules PUBLIÉS) : alternatives du même type/catégorie
 * et modules qui la citent. Ne déduit rien : uniquement des liens qui existent déjà dans les données.
 */
export async function entryExploration(db: Db, entry: { slug: string; kind: string; category: string }): Promise<EntryExploration> {
  const [alt, mods] = await Promise.all([
    db.knowledgeEntry.findMany({
      where: { status: 'PUBLISHED', kind: entry.kind as KnowledgeKind, category: entry.category, slug: { not: entry.slug } },
      select: { slug: true, nameEn: true, nameFr: true, kind: true, summary: true },
      orderBy: { nameEn: 'asc' },
      take: 6,
    }),
    db.academyModule.findMany({
      where: { status: 'PUBLISHED', readingSlugs: { has: entry.slug } },
      select: { slug: true, title: true, minutes: true },
      orderBy: { position: 'asc' },
      take: 4,
    }),
  ]);
  return {
    alternatives: alt.map((a) => ({ slug: a.slug, name: a.nameFr ?? a.nameEn, kind: a.kind, summary: a.summary })),
    modules: mods,
  };
}

/** Compte par type et par catégorie (fiches publiées) : alimente l'accueil et les filtres. */
export async function knowledgeFacets(db: Db) {
  const rows = await db.knowledgeEntry.groupBy({ by: ['kind', 'category'], where: { status: 'PUBLISHED' }, _count: { _all: true } });
  return rows.map((r) => ({ kind: r.kind, category: r.category, count: r._count._all }));
}

export interface Discovery {
  slug: string;
  kind: KnowledgeKind;
  title: string;
  summary: string;
}

const DISCOVERY_KINDS: readonly KnowledgeKind[] = ['WEAPON', 'HEIST', 'GUIDE', 'VEHICLE', 'MECHANIC', 'KEY'];

async function pickOne(db: Db, kind: KnowledgeKind, seed: number): Promise<Discovery | null> {
  const where = { status: 'PUBLISHED', kind };
  const count = await db.knowledgeEntry.count({ where });
  if (count === 0) return null;
  const e = await db.knowledgeEntry.findFirst({
    where,
    orderBy: { slug: 'asc' },
    skip: seed % count,
    select: { slug: true, kind: true, nameFr: true, nameEn: true, summary: true },
  });
  return e ? { slug: e.slug, kind: e.kind as KnowledgeKind, title: e.nameFr ?? e.nameEn, summary: e.summary } : null;
}

/**
 * Conseil du jour et fiches à découvrir : choix déterministe d'après la date (le même jour, tout le monde voit la même sélection),
 * dans les seules fiches PUBLIÉES. Aucune donnée de membre, aucun tirage aléatoire ni statistique inventée.
 */
export async function dailyDiscoveries(db: Db, now: Date, picks = 3): Promise<{ tip: Discovery | null; picks: Discovery[] }> {
  const seed = Math.floor(now.getTime() / 86_400_000);
  const tip = await pickOne(db, 'TIP', seed);
  const found: Discovery[] = [];
  for (let i = 0; i < DISCOVERY_KINDS.length && found.length < picks; i++) {
    const d = await pickOne(db, DISCOVERY_KINDS[(seed + i) % DISCOVERY_KINDS.length]!, seed + i);
    if (d) found.push(d);
  }
  return { tip, picks: found };
}
