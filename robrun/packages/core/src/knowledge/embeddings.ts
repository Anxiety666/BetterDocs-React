/**
 * Recherche sémantique hybride (phase 13.2, jalon 1). Les vecteurs sont calculés HORS production (`npm run wiki:embed`) et stockés dans
 * PostgreSQL ; la similarité est calculée ici (quelques milliers de passages : aucune extension pgvector nécessaire).
 * Le texte encodé est uniquement celui des fiches PUBLIÉES (connaissances du jeu) : jamais de donnée de membre ni de clan.
 * Sans encodeur de requête disponible, `hybridSearch` renvoie la recherche lexicale inchangée (repli sûr).
 */
import { createHash } from 'node:crypto';
import type { PrismaClient } from '@robrun/db';
import { searchKnowledge, type SearchFilters, type SearchHit } from './service';

/** Encodeur de texte → vecteur. `kind` distingue requête et passage (les modèles e5 préfixent « query: » / « passage: »). */
export interface TextEncoder {
  readonly model: string;
  readonly dim: number;
  encode(texts: readonly string[], kind: 'query' | 'passage'): Promise<number[][]>;
}

export function cosine(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb);
}

/** Fusion par rang réciproque : score = Σ 1 / (k + rang). Stable, sans calibrage entre échelles de score différentes. */
export function reciprocalRankFusion(lists: readonly (readonly string[])[], k = 60): { id: string; score: number }[] {
  const score = new Map<string, number>();
  for (const list of lists) list.forEach((id, i) => score.set(id, (score.get(id) ?? 0) + 1 / (k + i + 1)));
  return [...score].map(([id, s]) => ({ id, score: s })).sort((x, y) => y.score - x.score || x.id.localeCompare(y.id));
}

export function contentHashOf(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 32);
}

/** Texte encodé d'un passage : nom + titre du passage + corps (borné). Aucune donnée privée n'existe dans ces tables. */
export function passageText(nameEn: string, nameFr: string | null, heading: string, text: string): string {
  return [nameFr ? `${nameEn} (${nameFr})` : nameEn, heading, text].filter(Boolean).join('\n').slice(0, 1500);
}

export interface EmbedSyncReport {
  model: string;
  passages: number;
  encoded: number;
  unchanged: number;
  removed: number;
}

/** Recalcul incrémental : seuls les passages publiés nouveaux ou modifiés sont encodés ; les vecteurs orphelins sont retirés. */
export async function syncEmbeddings(db: PrismaClient, encoder: TextEncoder, opts: { batchSize?: number } = {}): Promise<EmbedSyncReport> {
  const batch = Math.min(Math.max(opts.batchSize ?? 16, 1), 64);
  const rows = await db.$queryRaw<{ entryId: string; ord: number; nameEn: string; nameFr: string | null; heading: string; text: string }[]>`
    SELECT e.id AS "entryId", c.ord, e."nameEn", e."nameFr", c.heading, c.text
    FROM "KnowledgeChunk" c JOIN "KnowledgeEntry" e ON e.id = c."entryId" WHERE e.status = 'PUBLISHED'`;
  const existing = await db.knowledgeEmbedding.findMany({
    where: { model: encoder.model },
    select: { entryId: true, ord: true, contentHash: true },
  });
  const known = new Map(existing.map((e) => [`${e.entryId}:${e.ord}`, e.contentHash]));
  const wanted = new Set<string>();
  const todo: { entryId: string; ord: number; text: string; hash: string }[] = [];
  for (const r of rows) {
    const text = passageText(r.nameEn, r.nameFr, r.heading, r.text);
    const key = `${r.entryId}:${r.ord}`;
    wanted.add(key);
    const hash = contentHashOf(text);
    if (known.get(key) !== hash) todo.push({ entryId: r.entryId, ord: r.ord, text, hash });
  }
  for (let i = 0; i < todo.length; i += batch) {
    const part = todo.slice(i, i + batch);
    const vectors = await encoder.encode(
      part.map((p) => p.text),
      'passage',
    );
    for (const [j, p] of part.entries()) {
      const vector = vectors[j];
      if (vector?.length !== encoder.dim) throw new Error(`Dimension inattendue (${vector?.length ?? 0} au lieu de ${encoder.dim}).`);
      await db.knowledgeEmbedding.upsert({
        where: { entryId_ord_model: { entryId: p.entryId, ord: p.ord, model: encoder.model } },
        create: { entryId: p.entryId, ord: p.ord, model: encoder.model, dim: encoder.dim, contentHash: p.hash, vector },
        update: { dim: encoder.dim, contentHash: p.hash, vector, updatedAt: new Date() },
      });
    }
  }
  const stale = existing.filter((e) => !wanted.has(`${e.entryId}:${e.ord}`));
  for (const s of stale) {
    await db.knowledgeEmbedding.delete({ where: { entryId_ord_model: { entryId: s.entryId, ord: s.ord, model: encoder.model } } });
  }
  return { model: encoder.model, passages: rows.length, encoded: todo.length, unchanged: rows.length - todo.length, removed: stale.length };
}

/** Meilleure similarité par fiche PUBLIÉE (les fiches archivées ou brouillons ne sont jamais renvoyées). */
export async function semanticRank(
  db: PrismaClient,
  encoder: TextEncoder,
  query: string,
  limit = 20,
): Promise<{ entryId: string; similarity: number }[]> {
  const [q] = await encoder.encode([query], 'query');
  if (q?.length !== encoder.dim) return [];
  const rows = await db.$queryRaw<{ entryId: string; vector: number[] }[]>`
    SELECT m."entryId", m.vector FROM "KnowledgeEmbedding" m JOIN "KnowledgeEntry" e ON e.id = m."entryId"
    WHERE m.model = ${encoder.model} AND e.status = 'PUBLISHED'`;
  const best = new Map<string, number>();
  for (const r of rows) {
    const s = cosine(q, r.vector);
    if (s > (best.get(r.entryId) ?? -1)) best.set(r.entryId, s);
  }
  return [...best]
    .map(([entryId, similarity]) => ({ entryId, similarity }))
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, limit);
}

export interface HybridOptions extends SearchFilters {
  /** Similarité cosinus minimale pour qu'un résultat purement sémantique soit retenu (évite le bruit). */
  minSimilarity?: number;
}

/**
 * Recherche hybride : lexicale (existante) + sémantique, fusion RRF. Les résultats uniquement sémantiques sont retenus seulement
 * au-dessus de `minSimilarity` ; les filtres (type, catégorie…) s'appliquent aux deux. Sans encodeur ou en cas d'échec : lexical seul.
 */
export async function hybridSearch(
  db: PrismaClient,
  query: string,
  encoder: TextEncoder | null,
  opts: HybridOptions = {},
): Promise<SearchHit[]> {
  const limit = Math.min(Math.max(opts.limit ?? 10, 1), 50);
  const lexical = await searchKnowledge(db, query, { ...opts, limit: Math.max(limit, 20) });
  if (!encoder) return lexical.slice(0, limit);
  let semantic: { entryId: string; similarity: number }[];
  try {
    semantic = await semanticRank(db, encoder, query, 30);
  } catch {
    return lexical.slice(0, limit);
  }
  const min = opts.minSimilarity ?? 0.8;
  const strong = semantic.filter((s) => s.similarity >= min);
  const byId = new Map(lexical.map((h) => [h.id, h]));
  const missing = strong.map((s) => s.entryId).filter((id) => !byId.has(id));
  if (missing.length > 0) {
    const kinds = opts.kinds?.length ? opts.kinds : null;
    const extra = await db.$queryRaw<SearchHit[]>`
      SELECT id, slug, kind, category, "nameEn", "nameFr", summary, reliability, difficulty, 0::float AS score
      FROM "KnowledgeEntry"
      WHERE status = 'PUBLISHED' AND id = ANY(${missing}::text[]) AND (${kinds}::text[] IS NULL OR kind = ANY(${kinds}::text[]))
        AND (${opts.category ?? null}::text IS NULL OR category = ${opts.category ?? null})
        AND (${opts.difficulty ?? null}::text IS NULL OR difficulty = ${opts.difficulty ?? null})
        AND (${opts.reliability ?? null}::text IS NULL OR reliability = ${opts.reliability ?? null})`;
    for (const h of extra) byId.set(h.id, h);
  }
  const fused = reciprocalRankFusion([lexical.map((h) => h.id), strong.map((s) => s.entryId).filter((id) => byId.has(id))]);
  return fused.slice(0, limit).flatMap((f) => {
    const h = byId.get(f.id);
    return h ? [{ ...h, score: f.score }] : [];
  });
}
