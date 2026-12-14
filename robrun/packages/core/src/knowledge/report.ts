import type { PrismaClient } from '@robrun/db';
import { knowledgeDiagnostic, type KnowledgeDiagnostic } from './bootstrap';
import { KNOWLEDGE_KINDS } from './constants';
import { searchPassages } from './service';
import { LIVE_SOURCE } from '../live/service';

/**
 * Rapport de santé des connaissances (phase 12.8) : LECTURE SEULE, aucune donnée de membre, de finance ni de clan.
 * Il répond à « pourquoi l’assistant ne trouve-t-il pas ? » : fiches, index, catégories, sources, importations et erreurs,
 * données de jeu manquantes, état de l’assistant, de LIVE et de l’Académie, puis un verdict lisible.
 */
export interface KnowledgeReport {
  generatedAt: string;
  knowledge: KnowledgeDiagnostic;
  /** Fiches publiées par type puis catégorie (les 30 premières). */
  categories: { kind: string; category: string; count: number }[];
  /** Types attendus sans aucune fiche publiée. */
  missingKinds: string[];
  reliability: Record<string, number>;
  sources: { publisher: string; count: number }[];
  /** Fiches publiées sans aucune source, sans résumé ou sans passage indexé. */
  gaps: { withoutSource: number; withoutSummary: number; withoutChunk: number };
  imports: { source: string; startedAt: string; status: string; created: number; updated: number; errorCode: string | null }[];
  importFailures30d: number;
  assistant: {
    siteEnabled: boolean;
    discordEnabled: boolean;
    questions30d: number;
    byStatus: Record<string, number>;
    unansweredRate: number | null;
  };
  live: { runs: number; lastRunAt: string | null; lastStatus: string | null; pending: number; reverify: number };
  academy: { published: number; drafts: number; byTrack: Record<string, number>; pendingContributions: number };
  /** Causes probables, de la plus grave à la moins grave. Vide = rien d’anormal détecté. */
  verdict: string[];
}

const DAY = 86_400_000;

export async function knowledgeReport(prisma: PrismaClient, now: Date = new Date()): Promise<KnowledgeReport> {
  const knowledge = await knowledgeDiagnostic(prisma);
  const since = new Date(now.getTime() - 30 * DAY);
  const [cats, rel, srcs, noSource, noSummary, noChunk, runs, failed, settings, logs, liveRuns, livePending, academy, drafts, contribs] =
    await Promise.all([
      prisma.knowledgeEntry.groupBy({ by: ['kind', 'category'], where: { status: 'PUBLISHED' }, _count: { _all: true } }),
      prisma.knowledgeEntry.groupBy({ by: ['reliability'], where: { status: 'PUBLISHED' }, _count: { _all: true } }),
      prisma.knowledgeSource.groupBy({ by: ['publisher'], where: { entry: { status: 'PUBLISHED' } }, _count: { _all: true } }),
      prisma.knowledgeEntry.count({ where: { status: 'PUBLISHED', sources: { none: {} } } }),
      prisma.knowledgeEntry.count({ where: { status: 'PUBLISHED', summary: '' } }),
      prisma.knowledgeEntry.count({ where: { status: 'PUBLISHED', chunks: { none: {} } } }),
      prisma.knowledgeImportRun.findMany({ orderBy: { startedAt: 'desc' }, take: 10 }),
      prisma.knowledgeImportRun.count({ where: { startedAt: { gte: since }, status: { not: 'OK' } } }),
      prisma.assistantSettings.findUnique({ where: { id: 'default' } }),
      prisma.assistantQuestionLog.groupBy({ by: ['status'], where: { createdAt: { gte: since } }, _count: { _all: true } }),
      prisma.knowledgeImportRun.findFirst({ where: { source: LIVE_SOURCE }, orderBy: { startedAt: 'desc' } }),
      prisma.knowledgeChange.count({ where: { state: 'PENDING' } }),
      prisma.academyModule.groupBy({ by: ['trackId'], where: { status: 'PUBLISHED' }, _count: { _all: true } }),
      prisma.academyModule.count({ where: { status: { not: 'PUBLISHED' } } }),
      prisma.academyContribution.count({ where: { status: 'PENDING' } }),
    ]);
  const liveRunCount = await prisma.knowledgeImportRun.count({ where: { source: LIVE_SOURCE } });

  const categories = cats
    .map((c) => ({ kind: c.kind, category: c.category, count: c._count._all }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 30);
  const present = new Set(cats.map((c) => c.kind));
  const missingKinds = KNOWLEDGE_KINDS.filter((k) => !present.has(k));
  const reliability: Record<string, number> = {};
  for (const r of rel) reliability[r.reliability] = r._count._all;
  const byStatus: Record<string, number> = {};
  let questions = 0;
  for (const l of logs) {
    byStatus[l.status] = l._count._all;
    questions += l._count._all;
  }
  // Le journal ne garde QUE les réponses non fiables : le taux n’est donc pas calculable sans le total des réponses.
  const unanswered = (byStatus.NO_ANSWER ?? 0) + (byStatus.CLARIFY ?? 0);
  const byTrack: Record<string, number> = {};
  for (const a of academy) byTrack[a.trackId] = a._count._all;
  const reverify = await prisma.knowledgeEntry.count({
    where: { status: 'PUBLISHED', OR: [{ outdatedNote: { not: null } }, { reliability: { in: ['TO_CONFIRM', 'OUTDATED'] } }] },
  });

  const verdict: string[] = [...knowledge.messages];
  if (knowledge.published > 0 && missingKinds.length > 0)
    verdict.push(
      `Types de fiches sans aucune fiche publiée : ${missingKinds.join(', ')}. Les questions qui les concernent n’auront pas de réponse.`,
    );
  if (noChunk > 0) verdict.push(`${noChunk} fiche(s) publiée(s) sans passage indexé : introuvables par la recherche (relancer l’import).`);
  if (noSource > 0) verdict.push(`${noSource} fiche(s) publiée(s) sans source : l’assistant ne peut pas les citer.`);
  if (failed > 0) verdict.push(`${failed} importation(s) en échec sur 30 jours : voir le journal des importations ci-dessous.`);
  if (settings && !settings.siteEnabled) verdict.push('ZOBIUM INTELLIGENCE est désactivée sur le site (réglage administrateur).');
  if (settings && !settings.discordEnabled) verdict.push('ZOBIUM INTELLIGENCE est désactivée sur Discord (réglage administrateur).');
  if (Object.values(byTrack).reduce((a, b) => a + b, 0) === 0)
    verdict.push('Aucun module de l’Académie publié : les parcours sont vides (ouvrir /academie initialise le contenu livré).');
  if (verdict.length === 0)
    verdict.push(
      'Rien d’anormal détecté : si une question reste sans réponse, la fiche correspondante est absente ou la formulation trop éloignée.',
    );

  return {
    generatedAt: now.toISOString(),
    knowledge,
    categories,
    missingKinds,
    reliability,
    sources: srcs.map((s) => ({ publisher: s.publisher, count: s._count._all })).sort((a, b) => b.count - a.count),
    gaps: { withoutSource: noSource, withoutSummary: noSummary, withoutChunk: noChunk },
    imports: runs.map((r) => ({
      source: r.source,
      startedAt: r.startedAt.toISOString(),
      status: r.status,
      created: r.created,
      updated: r.updated,
      errorCode: r.errorCode,
    })),
    importFailures30d: failed,
    assistant: {
      siteEnabled: settings?.siteEnabled ?? true,
      discordEnabled: settings?.discordEnabled ?? true,
      questions30d: questions,
      byStatus,
      unansweredRate: questions > 0 ? Math.round((unanswered / questions) * 100) : null,
    },
    live: {
      runs: liveRunCount,
      lastRunAt: liveRuns?.startedAt.toISOString() ?? null,
      lastStatus: liveRuns?.status ?? null,
      pending: livePending,
      reverify,
    },
    academy: { published: Object.values(byTrack).reduce((a, b) => a + b, 0), drafts, byTrack, pendingContributions: contribs },
    verdict,
  };
}

/** Explique, sans rien écrire, pourquoi une question trouve ou non des passages : fiches candidates et leur pertinence. */
export async function explainSearch(
  prisma: PrismaClient,
  question: string,
): Promise<{ hits: { slug: string; heading: string; score: number | null }[]; reason: string }> {
  const q = question.trim().slice(0, 200);
  if (q.length < 2) return { hits: [], reason: 'Question trop courte.' };
  const found = await searchPassages(prisma, q, 8);
  if (found.length === 0)
    return {
      hits: [],
      reason:
        'Aucun passage ne correspond aux mots de la question : soit la fiche n’existe pas (voir « types manquants »), soit les mots employés sont trop éloignés du vocabulaire des fiches (ajouter un synonyme à la fiche).',
    };
  return {
    hits: found.map((h) => ({
      slug: h.slug,
      heading: h.heading,
      score: typeof h.score === 'number' ? Math.round(h.score * 100) / 100 : null,
    })),
    reason: `${found.length} passage(s) candidat(s). Si la réponse reste « pas fiable », le moteur a jugé la correspondance insuffisante plutôt que d’inventer.`,
  };
}
