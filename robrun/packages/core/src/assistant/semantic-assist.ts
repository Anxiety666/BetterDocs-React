/**
 * Second avis sémantique du moteur à règles (phase 13.2). Le moteur à règles reste LE producteur de toute réponse (garde-fous, calculs, sources) :
 * la recherche sémantique ne fait que retrouver QUELLE fiche la question vise, puis la question est reformulée avec le nom de cette fiche et
 * rejouée dans le moteur à règles. Elle n'intervient jamais sur un refus de garde (hors périmètre, données en direct, codes, triche).
 *  - « sauvetage » : le moteur à règles ne trouve rien (« Pas de réponse fiable ») et une fiche est clairement proche ;
 *  - « remplacement » : le moteur répond avec des sources visiblement étrangères à la question et une autre fiche est très proche.
 * Seuils calibrés sur les jeux de développement déjà consommés (scripts/semantic-calibrate.ts), jamais sur le jeu indépendant n° 10.
 */
import type { PrismaClient } from '@robrun/db';
import { semanticRank, type TextEncoder } from '../knowledge/embeddings';
import type { Answer, AssistantContext } from './types';

export interface SemanticThresholds {
  /** Similarité minimale du meilleur résultat pour sauver une question sans réponse. */
  rescueMin: number;
  /** Similarité minimale du meilleur résultat pour remplacer une réponse jugée étrangère. */
  replaceMin: number;
  /** En deçà, les sources de la réponse à règles sont jugées étrangères à la question. */
  unrelatedMax: number;
  /** Écart minimal entre le meilleur et le deuxième résultat (évite de trancher entre deux fiches voisines) pour un remplacement. */
  margin: number;
  /** Score z du meilleur résultat parmi les 30 premiers (les cosinus e5 sont compressés : l'écart à la moyenne discrimine mieux que la valeur). */
  rescueZ: number;
  replaceZ: number;
}
export const DEFAULT_SEMANTIC_THRESHOLDS: SemanticThresholds = {
  rescueMin: 0.83,
  replaceMin: 0.83,
  unrelatedMax: 0.8,
  margin: 0.005,
  rescueZ: 3.5,
  replaceZ: 3.5,
};

/** Score z du meilleur résultat par rapport à la distribution des résultats classés. */
export function topZScore(sims: readonly number[]): number {
  if (sims.length < 5) return 0;
  const m = sims.reduce((a, b) => a + b, 0) / sims.length;
  const sd = Math.sqrt(sims.reduce((a, b) => a + (b - m) ** 2, 0) / sims.length) || 1;
  return ((sims[0] ?? 0) - m) / sd;
}
const REPLACEABLE = new Set<string>([
  'GENERAL',
  'GUIDE',
  'TIP',
  'BEGINNER',
  'POLICE',
  'PRISON',
  'BASE',
  'RESEARCH',
  'ITEM_INFO',
  'KEY_INFO',
  'LOOT',
  'MAP',
]);
const WORDS = (q: string) => q.trim().split(/\s+/).filter(Boolean).length;

export interface SemanticDeps {
  prisma: PrismaClient;
  semantic?: TextEncoder | null;
  semanticThresholds?: Partial<SemanticThresholds>;
}

export async function withSemanticAssist(
  deps: SemanticDeps,
  question: string,
  ctx: AssistantContext,
  original: Answer,
  rerun: (rewritten: string) => Promise<Answer>,
): Promise<Answer> {
  const encoder = deps.semantic;
  if (!encoder || original.semantic) return original;
  const rescue = original.status === 'NO_ANSWER' && !original.knownGap && original.title === 'Pas de réponse fiable';
  // Remplacement : réponse sans tableau ni calcul (les réponses calculées sont déterministes et gardées), dont les sources semblent étrangères.
  const maybeWrong =
    original.status === 'ANSWER' && original.sources.length > 0 && original.tables.length === 0 && REPLACEABLE.has(original.intent);
  if (!rescue && !maybeWrong) return original;
  const t = { ...DEFAULT_SEMANTIC_THRESHOLDS, ...deps.semanticThresholds };
  try {
    // Question de suivi très courte : on ajoute le sujet du tour précédent pour que le sens ne soit pas perdu.
    let query = question;
    if (WORDS(question) <= 4 && ctx.slugs?.length) {
      const anchor = await deps.prisma.knowledgeEntry.findFirst({
        where: { slug: { in: ctx.slugs }, status: 'PUBLISHED' },
        select: { nameFr: true, nameEn: true },
      });
      if (anchor) query = `${anchor.nameFr ?? anchor.nameEn}. ${question}`;
    }
    const ranked = await semanticRank(deps.prisma, encoder, query, 30);
    const top = ranked[0];
    if (!top || top.similarity < (rescue ? t.rescueMin : t.replaceMin)) return original;
    if (topZScore(ranked.map((r) => r.similarity)) < (rescue ? t.rescueZ : t.replaceZ)) return original;
    if (ranked[1] && top.similarity - ranked[1].similarity < t.margin && !rescue) return original;
    const entries = await deps.prisma.knowledgeEntry.findMany({
      where: { id: { in: ranked.slice(0, 3).map((r) => r.entryId) }, status: 'PUBLISHED' },
      select: { id: true, slug: true, nameFr: true, nameEn: true },
    });
    const byId = new Map(entries.map((e) => [e.id, e]));
    if (maybeWrong) {
      const own = new Set(original.sources.map((s) => s.slug));
      // Les sources absentes du top 30 sont jugées étrangères (similarité 0).
      const ownIds = await deps.prisma.knowledgeEntry.findMany({ where: { slug: { in: [...own] } }, select: { id: true } });
      const ownSet = new Set(ownIds.map((e) => e.id));
      const ownBest = Math.max(0, ...ranked.filter((r) => ownSet.has(r.entryId)).map((r) => r.similarity));
      const topSlug = byId.get(top.entryId)?.slug;
      if (!topSlug || own.has(topSlug) || ownBest >= t.unrelatedMax) return original;
    }
    for (const cand of ranked.slice(0, 2)) {
      if (cand.similarity < (rescue ? t.rescueMin : t.replaceMin)) break;
      const e = byId.get(cand.entryId);
      if (!e) continue;
      const matched = e.nameFr ?? e.nameEn;
      const a = await rerun(matched);
      if (a.status !== 'ANSWER' || !a.sources.some((s) => s.slug === e.slug)) continue;
      return {
        ...a,
        confidence: a.confidence === 'HIGH' ? 'MEDIUM' : a.confidence,
        assumptions: [
          `Votre question a été rapprochée de « ${matched} » par recherche sémantique (modèle d’embeddings local, pas un modèle de langage) : vérifiez que c’est bien le sujet visé.`,
          ...a.assumptions,
        ],
        semantic: { similarity: Math.round(cand.similarity * 1000) / 1000, matched, mode: rescue ? 'rescue' : 'replace' },
      };
    }
    if (rescue) {
      // Repli : la question vise clairement une fiche mais le moteur ne sait pas la formuler → réponse directe tirée du résumé de la fiche.
      const e = await deps.prisma.knowledgeEntry.findFirst({
        where: { id: top.entryId, status: 'PUBLISHED' },
        select: { slug: true, kind: true, nameFr: true, nameEn: true, summary: true, reliability: true, outdatedNote: true },
      });
      if (e?.summary.trim()) {
        const matched = e.nameFr ?? e.nameEn;
        return {
          ...original,
          status: 'ANSWER',
          title: matched,
          summary: e.summary,
          sections: [{ heading: 'Ce que dit la fiche', lines: [e.summary] }],
          sources: [
            {
              slug: e.slug,
              title: matched,
              kind: e.kind,
              reliability: e.reliability,
              reliabilityLabel: e.reliability,
              outdated: e.reliability === 'OUTDATED' || !!e.outdatedNote,
            },
          ],
          assumptions: [
            `Question rapprochée de « ${matched} » par recherche sémantique (modèle d’embeddings local, pas un modèle de langage) : réponse limitée au résumé de la fiche.`,
          ],
          confidence: 'LOW',
          semantic: { similarity: Math.round(top.similarity * 1000) / 1000, matched, mode: 'rescue' },
        };
      }
    }
    return original;
  } catch {
    return original;
  }
}
