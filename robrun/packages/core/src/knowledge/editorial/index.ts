import type { PrismaClient } from '@robrun/db';
import type { Prisma } from '@robrun/db';
import { writeEntry, type EntryInput, type WriteOutcome } from '../service';
import { GUIDES_DEBUT } from './guides-debut';
import { GUIDES_CRIME } from './guides-crime';
import { GUIDES_ECONOMIE } from './guides-economie';
import { GUIDES_AVANCE } from './guides-avance';
import { MECHANICS } from './mechanics';
import { TIPS } from './tips';
import { GUIDE_STRATEGIES, TIPS_VILLE } from './tips-ville';
import { GLOSSARY } from './glossary';
import { RECHERCHE_12_4 } from './recherche-12-4';
import { RECHERCHE_12_6 } from './recherche-12-6';
import { RESEARCH_DATE, resolveSource } from './sources';
import type { Ed } from './types';

export const EDITORIAL_ENTRIES: Ed[] = [
  ...GUIDES_DEBUT,
  ...GUIDES_CRIME,
  ...GUIDES_ECONOMIE,
  ...GUIDES_AVANCE,
  ...MECHANICS,
  ...TIPS,
  ...TIPS_VILLE,
  GUIDE_STRATEGIES,
  ...GLOSSARY,
  ...RECHERCHE_12_4,
  ...RECHERCHE_12_6,
];

/** Convertit une fiche rédigée en entrée d'import (publiée, vérifiée à la date de recherche). */
export function toEntryInput(e: Ed): EntryInput {
  return {
    slug: e.slug,
    kind: e.kind,
    category: e.category,
    nameEn: e.nameEn,
    nameFr: e.nameFr,
    summary: e.summary,
    body: e.body ?? null,
    data: (e.data ?? {}) as Prisma.InputJsonValue,
    difficulty: e.difficulty ?? null,
    reliability: e.reliability,
    gameVersion: e.gameVersion,
    verifiedAt: new Date(RESEARCH_DATE),
    synonyms: e.synonyms ?? [],
    tags: e.tags ?? [],
    outdatedNote: e.outdatedNote ?? null,
    status: 'PUBLISHED',
    sources: e.src.map((s) => resolveSource(s)),
    relations: (e.rel ?? []).map((toSlug) => ({ toSlug, type: 'RELATED' as const })),
  };
}

export interface EditorialImportResult {
  created: number;
  updated: number;
  unchanged: number;
  protected: number;
  byKind: Record<string, number>;
}

/** Importe les fiches rédigées : idempotent, préserve les corrections manuelles ; relations en seconde passe (cibles inconnues ignorées). */
export async function importEditorial(prisma: PrismaClient, now: () => Date = () => new Date()): Promise<EditorialImportResult> {
  const res: EditorialImportResult = { created: 0, updated: 0, unchanged: 0, protected: 0, byKind: {} };
  const run = await prisma.knowledgeImportRun.create({ data: { source: 'editorial', startedAt: now(), status: 'RUNNING' } });
  const inputs = EDITORIAL_ENTRIES.map(toEntryInput);
  const count = (o: WriteOutcome) => {
    if (o === 'created') res.created++;
    else if (o === 'updated') res.updated++;
    else if (o === 'protected') res.protected++;
    else res.unchanged++;
  };
  let status: 'OK' | 'FAILED' = 'OK';
  try {
    for (const i of inputs) {
      const r = await writeEntry(prisma, { ...i, relations: undefined }, 'IMPORT', undefined, now());
      count(r.outcome);
      res.byKind[i.kind] = (res.byKind[i.kind] ?? 0) + 1;
    }
    for (const i of inputs) {
      if (!i.relations?.length) continue;
      const from = await prisma.knowledgeEntry.findUnique({ where: { slug: i.slug }, select: { id: true } });
      if (!from) continue;
      const targets = await prisma.knowledgeEntry.findMany({
        where: { slug: { in: i.relations.map((r) => r.toSlug) } },
        select: { id: true, slug: true },
      });
      const m = new Map(targets.map((t) => [t.slug, t.id]));
      await prisma.knowledgeRelation.deleteMany({ where: { fromId: from.id, type: 'RELATED' } });
      const rows = i.relations.flatMap((r) => (m.has(r.toSlug) ? [{ fromId: from.id, toId: m.get(r.toSlug)!, type: r.type }] : []));
      if (rows.length) await prisma.knowledgeRelation.createMany({ data: rows, skipDuplicates: true });
    }
  } catch {
    status = 'FAILED';
  }
  await prisma.knowledgeImportRun.update({
    where: { id: run.id },
    data: {
      finishedAt: now(),
      status,
      created: res.created,
      updated: res.updated,
      unchanged: res.unchanged,
      protectedCount: res.protected,
      errorCode: status === 'FAILED' ? 'import_error' : null,
    },
  });
  if (status === 'FAILED') throw new Error('editorial_import_failed');
  return res;
}
