/**
 * `npm run identity:perf` — mesure les lectures de l'identité (phase 13.5) avec 45, 100 et 250 membres FICTIFS.
 * Vrai cœur, base obligatoirement « test » (elle est vidée), aucun réseau. Mesures indicatives de CETTE machine (pas celles de Railway).
 *   TEST_DATABASE_URL=postgresql://…/robrun_test npx tsx scripts/identity-perf.ts [--rapport=docs/PERFORMANCE-IDENTITE-13-5.md]
 */
import { writeFileSync } from 'node:fs';
import { createPrisma } from '@robrun/db';
import { identity as idy } from '@robrun/core';

const url = process.env.TEST_DATABASE_URL ?? '';
if (!/test/i.test(url)) {
  console.error('TEST_DATABASE_URL (nom contenant « test ») est obligatoire : la base est vidée.');
  process.exit(1);
}
const db = createPrisma(url, { silent: true });
const NOW = new Date('2026-12-14T12:00:00Z');
const SIZES = [45, 100, 250];
const FRAMES = ['frame:recrue', 'frame:acier', 'frame:veteran', 'frame:couronne'];

async function time<T>(f: () => Promise<T>, runs = 5): Promise<number> {
  const t: number[] = [];
  for (let i = 0; i < runs; i++) {
    const s = performance.now();
    await f();
    t.push(performance.now() - s);
  }
  return [...t].sort((a, b) => a - b)[Math.floor(t.length / 2)]!;
}

async function main(): Promise<void> {
  const rows: string[] = [];
  for (const n of SIZES) {
    await db.$executeRawUnsafe(
      'TRUNCATE TABLE "XpEvent","TrophyAward","ProgressionProfile","ProgressionSettings","IdentityProfile","AuditLog","User" RESTART IDENTITY CASCADE',
    );
    await db.progressionSettings.create({
      data: { id: 1, enabled: true, rankingsEnabled: true, countingFrom: new Date('2026-01-01T00:00:00Z') },
    });
    await db.user.createMany({
      data: Array.from({ length: n }, (_, i) => ({
        discordId: `8${String(i + 1).padStart(17, '0')}`,
        username: `membre${i + 1}`,
        inGuild: true,
      })),
    });
    const users = await db.user.findMany({ select: { id: true }, orderBy: { id: 'asc' } });
    await db.progressionProfile.createMany({ data: users.map((u) => ({ userId: u.id, visibility: 'CLAN' as const })) });
    await db.xpEvent.createMany({
      data: users.map((u, i) => ({
        userId: u.id,
        ruleKey: 'academy.module',
        sourceRef: `p${i}`,
        points: 200 + i * 40,
        kind: 'AWARD' as const,
        occurredAt: NOW,
      })),
    });
    await db.identityProfile.createMany({
      data: users.map((u, i) => ({
        userId: u.id,
        frameKey: FRAMES[i % 2] ? shortOf(FRAMES[i % 2]!) : null,
        bio: `Devise ${i}`,
        version: 1,
      })),
    });
    const ids = users.map((u) => u.id);
    const viewer = { userId: ids[0]!, canFinance: false };
    const collection = await time(() => idy.getCollection(db, viewer, NOW));
    const page25 = await time(() => idy.miniCardsFor(db, viewer, ids.slice(0, 25)));
    const all = await time(() => idy.miniCardsFor(db, viewer, ids));
    const admin = await time(() => idy.getAdminOverview(db, new Set<string>(), { canFinance: true, canManage: true }));
    rows.push(`| ${n} | ${collection.toFixed(0)} | ${page25.toFixed(0)} | ${all.toFixed(0)} | ${admin.toFixed(0)} |`);
    console.log(
      `${n} membres : collection ${collection.toFixed(0)} ms · annuaire (25) ${page25.toFixed(0)} ms · tous ${all.toFixed(0)} ms · admin ${admin.toFixed(0)} ms`,
    );
  }
  const md = [
    '# Performance de l’identité — 13.5',
    '',
    'Mesures médianes sur 5 exécutions, **cette machine** (indicatif, pas Railway), base de test, membres fictifs.',
    '',
    '| Membres | Collection d’un membre (ms) | Annuaire, 25 cartes (ms) | Toutes les cartes (ms) | Vue admin (ms) |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
  const arg = process.argv.find((a) => a.startsWith('--rapport='));
  if (arg) writeFileSync(arg.slice('--rapport='.length), md);
  await db.$disconnect();
}
const shortOf = (id: string): string => id.slice(id.indexOf(':') + 1);
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
