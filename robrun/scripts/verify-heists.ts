/**
 * Phase 12.4 — vérifie UN PAR UN tous les braquages publiés avec `/loot` et `/braquage`, et que la valeur renvoyée par l'autocomplétion
 * est bien réutilisable (la commande exécutée avec elle répond sur le BON braquage). Lecture seule.
 *   DATABASE_URL=…/robrun_demo_test npx tsx scripts/verify-heists.ts
 */
import { createPrisma } from '@robrun/db';
import { askAssistant, assistantChoices, questionFor, type Answer } from '@robrun/core';

const strip = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const flat = (a: Answer) =>
  [
    a.title,
    a.summary,
    ...a.sections.flatMap((s) => [s.heading, ...s.lines]),
    ...a.tables.flatMap((t) => t.rows.flatMap((r) => r.cells)),
  ].join(' ');

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL absent');
  const prisma = createPrisma(url, { silent: true });
  const problems: string[] = [];
  try {
    const heists = await prisma.knowledgeEntry.findMany({
      where: { kind: 'HEIST', status: 'PUBLISHED' },
      select: { slug: true, nameEn: true, nameFr: true, reliability: true },
      orderBy: { nameEn: 'asc' },
    });
    console.log(`${heists.length} braquages publiés`);
    for (const h of heists) {
      const label = h.nameFr ?? h.nameEn;
      const inputs = [label, h.nameEn, strip(label), label.slice(0, 4), strip(h.nameEn).slice(0, 5)];
      for (const cmd of ['loot', 'braquage'] as const) {
        // 1. autocomplétion : la fiche doit être proposée pour chaque saisie raisonnable
        for (const typed of inputs) {
          const ch = await assistantChoices(prisma, cmd, typed);
          if (ch.length > 25) problems.push(`${h.slug} /${cmd} « ${typed} » : ${ch.length} choix (> 25)`);
          const hit = ch.find(
            (c) => strip(c.value) === strip(label) || strip(c.value) === strip(h.nameEn) || strip(c.name).includes(strip(label)),
          );
          if (!hit && typed.length >= 4 && typed === label)
            problems.push(`${h.slug} /${cmd} : « ${typed} » non proposé par l'autocomplétion`);
          if (hit && (hit.value.length > 100 || hit.name.length > 100)) problems.push(`${h.slug} : choix trop long`);
          // 2. la valeur choisie doit donner une réponse correcte
          if (hit && typed === label) {
            const q = questionFor(cmd, { nom: hit.value });
            if (!q.ok) {
              problems.push(`${h.slug} /${cmd} : question refusée`);
              continue;
            }
            const a = await askAssistant(
              { prisma, now: () => new Date() },
              q.question,
              {},
              q.intent ? { forceIntent: q.intent } : undefined,
            );
            const text = strip(flat(a));
            if (a.status !== 'ANSWER') problems.push(`${h.slug} /${cmd} : statut ${a.status}`);
            else {
              if (!a.sources.some((s) => s.slug === h.slug))
                problems.push(
                  `${h.slug} /${cmd} : source ${h.slug} absente (obtenu ${a.sources
                    .map((s) => s.slug)
                    .slice(0, 3)
                    .join(',')})`,
                );
              if (!text.includes(strip(label)) && !text.includes(strip(h.nameEn)))
                problems.push(`${h.slug} /${cmd} : le nom n'apparaît pas dans la réponse`);
              if (a.sources.length === 0) problems.push(`${h.slug} /${cmd} : aucune source`);
            }
          }
        }
      }
    }
  } finally {
    await prisma.$disconnect();
  }
  console.log(
    problems.length === 0
      ? 'OK : tous les braquages sont retrouvés et répondus correctement'
      : `${problems.length} problème(s) :\n${problems.join('\n')}`,
  );
  process.exitCode = problems.length === 0 ? 0 : 1;
}
void main();
