/**
 * « Pour aller plus loin » (phase 13.2) : relie une réponse sourcée aux autres univers — modules ZOBIUM ACADEMY qui citent les fiches,
 * modifications ZOBIUM LIVE VALIDÉES de ces fiches, outil ZOBIUM STRATEGY adapté. Lecture seule, fiches/modules PUBLIÉS uniquement,
 * aucune donnée de membre, aucun calcul : on ne fait que citer des liens qui existent déjà. Ajoute une section ; ne modifie jamais le fond.
 */
import type { PrismaClient } from '@robrun/db';
import type { Answer, Intent } from './types';

const STRATEGY_TOOL: Partial<Record<Intent, { label: string; path: string }>> = {
  WEAPON_BUDGET: { label: 'Équipement', path: '/strategie?onglet=equipement' },
  COMPARE: { label: 'Comparateur d’armes', path: '/strategie?onglet=armes' },
  PROFIT: { label: 'Rentabilité', path: '/strategie?onglet=rentabilite' },
  HEIST_ADVICE: { label: 'Planificateur de braquage', path: '/strategie?onglet=braquage' },
  VEHICLE: { label: 'Comparateur de véhicules', path: '/strategie?onglet=vehicules' },
  BEGINNER: { label: 'Progression', path: '/strategie?onglet=progression' },
};

export async function withRelatedResources(prisma: PrismaClient, a: Answer): Promise<Answer> {
  if (a.status !== 'ANSWER' || a.sources.length === 0) return a;
  try {
    const slugs = a.sources.map((s) => s.slug).slice(0, 6);
    const [modules, changes] = await Promise.all([
      prisma.academyModule.findMany({
        where: { status: 'PUBLISHED', readingSlugs: { hasSome: slugs } },
        select: { slug: true, title: true, minutes: true },
        orderBy: { position: 'asc' },
        take: 2,
      }),
      prisma.knowledgeChange.findMany({
        where: { state: 'VALIDATED', change: { in: ['NEW', 'UPDATED'] }, slug: { in: slugs } },
        orderBy: [{ reviewedAt: 'desc' }, { detectedAt: 'desc' }],
        select: { slug: true },
        take: 1,
      }),
    ]);
    const lines: string[] = [];
    for (const m of modules) lines.push(`Académie : « ${m.title} » (${m.minutes} min) — /academie/${m.slug}`);
    if (changes.length > 0) {
      const t = a.sources.find((s) => s.slug === changes[0]?.slug)?.title ?? 'une fiche citée';
      lines.push(`LIVE : « ${t} » a été mise à jour récemment (modification validée) — /live`);
    }
    const tool = STRATEGY_TOOL[a.intent];
    if (tool) lines.push(`STRATEGY : outil « ${tool.label} » pour tester vos propres hypothèses — ${tool.path}`);
    if (lines.length === 0) return a;
    return { ...a, sections: [...a.sections, { heading: 'Pour aller plus loin', lines }] };
  } catch {
    return a;
  }
}
