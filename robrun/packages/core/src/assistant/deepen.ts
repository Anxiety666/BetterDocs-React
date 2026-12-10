import type { PrismaClient } from '@robrun/db';
import { RELIABILITY_LABELS_FR } from '../knowledge/constants';
import type { Answer } from './types';

export interface DeepDive {
  slug: string;
  title: string;
  reliabilityLabel: string;
  verifiedAt: string | null;
  excerpt: string;
}

/** « Approfondir » : pour chaque fiche citée, début du texte de la fiche (jamais de contenu nouveau : on montre ce que dit la source). */
export async function deepenAnswer(prisma: PrismaClient, answer: Answer, max = 4): Promise<DeepDive[]> {
  const slugs = answer.sources.map((s) => s.slug).slice(0, max);
  if (slugs.length === 0) return [];
  const rows = await prisma.knowledgeEntry.findMany({
    where: { status: 'PUBLISHED', slug: { in: slugs } },
    select: { slug: true, nameEn: true, nameFr: true, summary: true, body: true, reliability: true, verifiedAt: true },
  });
  const by = new Map(rows.map((r) => [r.slug, r]));
  return slugs.flatMap((slug) => {
    const r = by.get(slug);
    if (!r) return [];
    const paras = (r.body ?? '')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
      .slice(0, 6)
      .join('\n');
    return [
      {
        slug,
        title: r.nameFr ?? r.nameEn,
        reliabilityLabel: (RELIABILITY_LABELS_FR as Record<string, string | undefined>)[r.reliability] ?? r.reliability,
        verifiedAt: r.verifiedAt ? r.verifiedAt.toISOString() : null,
        excerpt: (paras || r.summary).slice(0, 900),
      },
    ];
  });
}
