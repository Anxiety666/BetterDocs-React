import { Prisma, type PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { resetVocabularyCache } from '../assistant/typos';
import { importEditorial } from './editorial';
import { importMetaForge } from './import';
import { searchPassages } from './service';

/**
 * Initialisation AUTOMATIQUE de l'encyclopédie (phase 12.3, correctif de production) et diagnostic.
 * - `ensureKnowledge` : idempotent et non destructif (aucune suppression, corrections manuelles préservées), sans SQL manuel ; appelé par le
 *   bot au démarrage puis périodiquement, et par le site quand la base est vide. Une panne de MetaForge n'empêche jamais le contenu rédigé.
 * - `knowledgeDiagnostic` : lecture seule (nombre de fiches publiées, de passages indexés, dernier import, état de la recherche).
 */
export type KnowledgeState = 'EMPTY' | 'NO_INDEX' | 'NO_GAME_DATA' | 'OK' | 'SEARCH_ERROR';

export interface KnowledgeDiagnostic {
  state: KnowledgeState;
  published: number;
  drafts: number;
  chunks: number;
  relations: number;
  byKind: Record<string, number>;
  /** Dernier import enregistré au journal (automatique ou manuel). */
  lastImportAt: string | null;
  lastImportMetaforge: string | null;
  lastMetaforgeOkAt: string | null;
  search: { ok: boolean; hits: number; trigramExtension: boolean | null; error?: string };
  messages: string[];
}

/** Au moins ce nombre d'objets : seuil au-dessous duquel les données de jeu (armes, prix, braquages) sont considérées comme absentes. */
const GAME_DATA_MIN_ITEMS = 50;

export async function knowledgeDiagnostic(prisma: PrismaClient): Promise<KnowledgeDiagnostic> {
  const [kinds, drafts, chunks, relations, lastRun, lastOk] = await Promise.all([
    prisma.knowledgeEntry.groupBy({ by: ['kind'], where: { status: 'PUBLISHED' }, _count: { _all: true } }),
    prisma.knowledgeEntry.count({ where: { status: { not: 'PUBLISHED' } } }),
    prisma.knowledgeChunk.count({ where: { entry: { status: 'PUBLISHED' } } }),
    prisma.knowledgeRelation.count(),
    prisma.auditLog.findFirst({
      where: { action: 'wiki.import_run' },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true, details: true },
    }),
    prisma.auditLog.findFirst({
      where: { action: 'wiki.import_run', details: { path: ['metaforge'], equals: 'OK' } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    }),
  ]);
  const byKind: Record<string, number> = {};
  let published = 0;
  for (const k of kinds) {
    byKind[k.kind] = k._count._all;
    published += k._count._all;
  }
  let search: KnowledgeDiagnostic['search'];
  try {
    const ext = await prisma.$queryRaw<{ n: number }[]>(Prisma.sql`SELECT count(*)::int AS n FROM pg_extension WHERE extname = 'pg_trgm'`);
    const hits = await searchPassages(prisma, 'police', 3);
    search = { ok: published === 0 || hits.length > 0, hits: hits.length, trigramExtension: (ext[0]?.n ?? 0) > 0 };
  } catch (e) {
    search = { ok: false, hits: 0, trigramExtension: null, error: e instanceof Error ? e.message.slice(0, 160) : 'erreur' };
  }
  const details = (lastRun?.details ?? null) as { metaforge?: unknown } | null;
  const items = byKind.ITEM ?? 0;
  const messages: string[] = [];
  let state: KnowledgeState = 'OK';
  if (published === 0) {
    state = 'EMPTY';
    messages.push(
      'Aucune fiche publiée : l’encyclopédie n’a pas été initialisée sur cette base. L’initialisation automatique s’en charge ; sinon, lancez « Importer ».',
    );
  } else if (chunks === 0) {
    state = 'NO_INDEX';
    messages.push('Des fiches sont publiées mais aucun passage n’est indexé : la recherche ne trouvera rien. Relancez l’import.');
  } else if (!search.ok) {
    state = 'SEARCH_ERROR';
    messages.push(
      search.error
        ? `La recherche plein texte échoue (${search.error}). Vérifiez les droits du rôle PostgreSQL et l’extension pg_trgm.`
        : 'La recherche plein texte ne renvoie aucun passage alors que des fiches existent : réindexation nécessaire (relancez l’import).',
    );
  } else if (items < GAME_DATA_MIN_ITEMS) {
    state = 'NO_GAME_DATA';
    messages.push(
      'Les données de jeu (objets, armes, prix, braquages) manquent : seul le contenu rédigé est présent. L’import MetaForge n’a pas abouti (réseau ?) ; il est retenté automatiquement.',
    );
  }
  if (search.trigramExtension === false) messages.push('L’extension pg_trgm est absente : la tolérance aux fautes de frappe est dégradée.');
  return {
    state,
    published,
    drafts,
    chunks,
    relations,
    byKind,
    lastImportAt: lastRun?.createdAt.toISOString() ?? null,
    lastImportMetaforge: typeof details?.metaforge === 'string' ? details.metaforge : null,
    lastMetaforgeOkAt: lastOk?.createdAt.toISOString() ?? null,
    search,
    messages,
  };
}

export interface EnsureResult {
  ran: boolean;
  metaforge: 'OK' | 'FAILED' | 'SKIPPED';
  editorial: { created: number; updated: number };
  state: KnowledgeState;
}

const flight = globalThis as unknown as { __robrunKnowledgeInFlight?: Promise<EnsureResult> | null };

/**
 * Initialise / met à jour l'encyclopédie. `metaForge` : `auto` (au premier import, si les données de jeu manquent ou si le dernier import réussi
 * date de plus de 24 h), `force` ou `never`. Ne lève jamais : toute panne est rapportée dans le résultat. Un seul appel à la fois par processus.
 */
export function ensureKnowledge(
  deps: { prisma: PrismaClient; now?: () => Date },
  opts: { metaForge?: 'auto' | 'force' | 'never'; actorName?: string } = {},
): Promise<EnsureResult> {
  if (flight.__robrunKnowledgeInFlight) return flight.__robrunKnowledgeInFlight;
  const run = (async (): Promise<EnsureResult> => {
    const now = deps.now ?? (() => new Date());
    const mode = opts.metaForge ?? 'auto';
    let metaforge: EnsureResult['metaforge'] = 'SKIPPED';
    let created = 0;
    let updated = 0;
    try {
      const before = await knowledgeDiagnostic(deps.prisma);
      const stale = !before.lastMetaforgeOkAt || now().getTime() - Date.parse(before.lastMetaforgeOkAt) > 24 * 3_600_000;
      const wantMeta = mode === 'force' || (mode === 'auto' && (before.state === 'NO_GAME_DATA' || before.state === 'EMPTY' || stale));
      // Contenu rédigé D'ABORD (rapide, hors ligne : les guides répondent dès les premières secondes), puis MetaForge, puis une seconde passe
      // du contenu rédigé pour résoudre les relations vers les fiches MetaForge nouvellement importées.
      const e = await importEditorial(deps.prisma, now);
      if (wantMeta) metaforge = (await importMetaForge({ prisma: deps.prisma, now }).catch(() => ({ status: 'FAILED' as const }))).status;
      if (metaforge === 'OK') {
        const e2 = await importEditorial(deps.prisma, now);
        e.created += e2.created;
        e.updated += e2.updated;
      }
      resetVocabularyCache();
      created = e.created;
      updated = e.updated;
      if (wantMeta || created + updated > 0) {
        await deps.prisma.$transaction((tx) =>
          writeAudit(tx, {
            category: 'SYSTEM',
            action: 'wiki.import_run',
            actorName: opts.actorName ?? 'initialisation automatique',
            targetType: 'KnowledgeImportRun',
            details: { editorial: created + updated, metaforge, auto: true },
          }),
        );
      }
      return { ran: true, metaforge, editorial: { created, updated }, state: (await knowledgeDiagnostic(deps.prisma)).state };
    } catch {
      return { ran: false, metaforge, editorial: { created, updated }, state: 'SEARCH_ERROR' };
    }
  })();
  flight.__robrunKnowledgeInFlight = run.finally(() => {
    flight.__robrunKnowledgeInFlight = null;
  });
  return flight.__robrunKnowledgeInFlight;
}

let emptyCache: { at: number; value: 'EMPTY' | 'NO_INDEX' | 'PARTIAL' | 'READY' } | null = null;
export const resetKnowledgeReadyCache = (): void => {
  emptyCache = null;
};

/** Contrôle léger (mis en cache 30 s) utilisé par l'assistant : la base de connaissances est-elle vide ou sans index ? */
export async function knowledgeReadiness(
  prisma: PrismaClient,
  nowMs: number = Date.now(),
): Promise<'EMPTY' | 'NO_INDEX' | 'PARTIAL' | 'READY'> {
  if (emptyCache && nowMs - emptyCache.at < 30_000 && emptyCache.value !== 'EMPTY' && emptyCache.value !== 'NO_INDEX') return 'READY';
  if (emptyCache && nowMs - emptyCache.at < 5_000) return emptyCache.value;
  const published = await prisma.knowledgeEntry.count({ where: { status: 'PUBLISHED' } });
  let value: 'EMPTY' | 'NO_INDEX' | 'PARTIAL' | 'READY' = 'READY';
  if (published === 0) value = 'EMPTY';
  else if ((await prisma.knowledgeChunk.count({ take: 1 })) === 0) value = 'NO_INDEX';
  else if ((await prisma.knowledgeEntry.count({ where: { status: 'PUBLISHED', kind: 'WEAPON' } })) === 0) value = 'PARTIAL';
  emptyCache = { at: nowMs, value };
  return value;
}
