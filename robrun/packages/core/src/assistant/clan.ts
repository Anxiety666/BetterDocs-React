import type { PrismaClient } from '@robrun/db';
import { askClan } from '../command/companion';
import type { PlanViewer } from '../command/plan';
import { ENGINE_ID, type Answer, type AssistantContext } from './types';

/**
 * Pont entre l'assistant et le compagnon du QG : une question sur le clan ou sur soi (« Quand est ma prochaine opération ? ») reçoit une
 * réponse DÉTERMINISTE composée par les services du clan, avec les droits du demandeur recalculés par l'appelant. Retourne `null` quand la
 * question n'est pas du ressort du clan (le moteur documentaire public prend alors la main). Ces réponses ne sont ni enregistrées dans
 * l'historique ni transmises à un modèle de langage ou à un cache : elles contiennent des données du clan.
 */
export async function clanAnswer(
  prisma: PrismaClient,
  viewer: PlanViewer & { username: string },
  question: string,
  now: Date,
  ctx: AssistantContext = {},
): Promise<Answer | null> {
  const r = await askClan(prisma, viewer, question, now);
  if (r.status === 'NONE') return null;
  const base = {
    engine: ENGINE_ID as typeof ENGINE_ID,
    intent: 'GENERAL' as const,
    sections: [],
    tables: [],
    sources: [],
    assumptions: [],
    warnings: [],
    followUps: [],
    confidence: 'HIGH' as const,
    context: ctx,
    route: 'deterministic' as const,
    tool: 'clan',
  };
  if (r.status === 'CLARIFY')
    return {
      ...base,
      status: 'CLARIFY',
      title: 'Précision demandée',
      summary: r.question,
      clarify: { question: r.question, choices: r.choices },
      route: 'clarify',
    };
  if (r.status === 'DENIED') return { ...base, status: 'ANSWER', title: 'Accès limité', summary: r.message, confidence: 'HIGH' };
  return {
    ...base,
    status: 'ANSWER',
    title: r.title,
    summary: r.summary,
    sections: r.lines.length ? [{ heading: 'Détail', lines: r.lines }] : [],
    links: r.links,
    interpretedAs: r.interpretedAs,
  };
}
