import type { PrismaClient } from '@robrun/db';
import { loadSteamNews, type FetchLike, type IntelDeps } from '../intel';
import { fold } from './normalize';
import { searchKnowledge, searchPassages, type SearchHit } from './service';
import type { KnowledgeKind } from './constants';

/**
 * Services partagés site / bot pour les futures commandes Discord (/guide /item /cle /arme /question…). Aucune commande n'est
 * enregistrée ici : ce sont des fonctions pures de lecture sur les fiches PUBLIÉES. Connaissances du jeu uniquement : jamais de
 * donnée de clan ou de membre, aucun appel à un service d'IA externe, aucune invention (pas de fiche = pas de réponse).
 */
export interface CitedAnswer {
  found: boolean;
  /** Passages triés par pertinence, chacun rattaché à sa fiche et à son niveau de fiabilité. */
  passages: { slug: string; title: string; heading: string; excerpt: string; reliability: string; outdated: boolean }[];
}

export async function answerFromKnowledge(prisma: PrismaClient, question: string, limit = 4): Promise<CitedAnswer> {
  const hits = await searchPassages(prisma, question.slice(0, 200), Math.min(Math.max(limit, 1), 8));
  const notes = await prisma.knowledgeEntry.findMany({
    where: { id: { in: hits.map((h) => h.entryId) } },
    select: { id: true, outdatedNote: true },
  });
  const flagged = new Set(notes.filter((n) => n.outdatedNote).map((n) => n.id));
  return {
    found: hits.length > 0,
    passages: hits.map((h) => ({
      slug: h.slug,
      title: h.nameFr ?? h.nameEn,
      heading: h.heading,
      excerpt: h.text.slice(0, 500),
      reliability: h.reliability,
      outdated: flagged.has(h.entryId) || h.reliability === 'OUTDATED',
    })),
  };
}

/** Recherche limitée à un type de fiche (ex. clés, armes, guides) : base des commandes /cle, /arme, /guide… */
export const lookupKind = (prisma: PrismaClient, kind: KnowledgeKind, query: string, limit = 5): Promise<SearchHit[]> =>
  searchKnowledge(prisma, query, { kinds: [kind], limit });

const STOP = new Set(['avec', 'dans', 'pour', 'sont', 'plus', 'cette', 'update', 'patch', 'game', 'rob', 'run', 'notes', 'version']);
const words = (s: string) =>
  fold(s)
    .split(' ')
    .filter((w) => w.length >= 5 && !STOP.has(w));

export interface UpdateScan {
  checkedNews: number;
  flagged: number;
}

/**
 * Détecte les mises à jour officielles récentes (flux Steam du cache partagé : aucune requête massive) et signale les fiches PUBLIÉES
 * dont les mots-clés apparaissent dans leur annonce. On ne fait que signaler (« à revérifier ») : la fiabilité n'est pas modifiée,
 * une note existante (corrigée à la main ou venant d'un import) n'est jamais écrasée.
 */
export async function flagEntriesAffectedByUpdates(deps: IntelDeps, f?: FetchLike): Promise<UpdateScan> {
  const news = await loadSteamNews(deps, f);
  const updates = (news.data ?? []).filter((n) => n.isUpdate && n.at > deps.now().getTime() - 30 * 86_400_000);
  if (updates.length === 0) return { checkedNews: news.data?.length ?? 0, flagged: 0 };
  const entries = await deps.prisma.knowledgeEntry.findMany({
    where: { status: 'PUBLISHED', outdatedNote: null },
    select: { id: true, nameEn: true, nameFr: true, tags: true, synonyms: true, verifiedAt: true },
  });
  let flagged = 0;
  for (const u of updates) {
    const hay = new Set(words(`${u.title} ${u.summary}`));
    for (const e of entries) {
      if (e.verifiedAt && e.verifiedAt.getTime() >= u.at) continue;
      const keys = [...words(`${e.nameEn} ${e.nameFr ?? ''}`), ...e.tags.flatMap(words), ...e.synonyms.flatMap(words)];
      if (!keys.some((k) => hay.has(k))) continue;
      const r = await deps.prisma.knowledgeEntry.updateMany({
        where: { id: e.id, outdatedNote: null },
        data: {
          outdatedNote: `Une annonce officielle du ${new Date(u.at).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })} (« ${u.title.slice(0, 80)} ») peut concerner cette fiche : à revérifier.`,
        },
      });
      flagged += r.count;
    }
  }
  return { checkedNews: news.data?.length ?? 0, flagged };
}
