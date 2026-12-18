/**
 * `npm run progression:perf` — mesure la synchronisation globale de la progression avec 45, 100 et 250 membres FICTIFS (phase 13.3.1).
 * Vrai moteur, base obligatoirement « test » (elle est vidée), aucun réseau. Mesures indicatives de CETTE machine (pas celles de Railway).
 *   TEST_DATABASE_URL=postgresql://…/robrun_test npx tsx scripts/progression-perf.ts [--rapport=docs/PERFORMANCE-PROGRESSION-13-3-1.md]
 */
import { writeFileSync } from 'node:fs';
import { createPrisma } from '@robrun/db';
import { ensureAcademy, progression as pg, recordContribution } from '@robrun/core';

const url = process.env.TEST_DATABASE_URL ?? '';
if (!/test/i.test(url)) {
  console.error('TEST_DATABASE_URL (nom contenant « test ») est obligatoire : la base est vidée.');
  process.exit(1);
}
const db = createPrisma(url, { silent: true });
const DAY = 86_400_000;
const NOW = new Date('2026-12-14T12:00:00Z');
const START = new Date('2026-06-01T00:00:00Z');
const SIZES = [45, 100, 250];

async function reset(): Promise<void> {
  await db.$executeRawUnsafe(
    'TRUNCATE TABLE "Contribution","ContributionRevision","ClanEventParticipation","ClanEvent","AcademyProgress","AcademyModule","XpEvent","TrophyAward","ChallengeCompletion","Challenge","CollectiveGoal","Season","ProgressionProfile","ProgressionSettings","ProgressionNotice","AuditLog","User" RESTART IDENTITY CASCADE',
  );
}

async function populate(n: number): Promise<void> {
  await reset();
  await ensureAcademy(db);
  await db.progressionSettings.create({ data: { id: 1, enabled: true, rankingsEnabled: true, seasonsEnabled: true, countingFrom: START } });
  await pg.ensureSystemChallenges(db);
  await db.user.createMany({
    data: Array.from({ length: n }, (_, i) => ({
      discordId: `8${String(i + 1).padStart(17, '0')}`,
      username: `membre${i + 1}`,
      inGuild: true,
    })),
  });
  const users = await db.user.findMany({ select: { id: true, discordId: true }, orderBy: { id: 'asc' } });
  const mods = await db.academyModule.findMany({ where: { status: 'PUBLISHED' }, select: { slug: true }, take: 3 });
  for (let e = 0; e < 8; e++) {
    const at = new Date(NOW.getTime() - (e + 2) * 7 * DAY);
    const ev = await db.clanEvent.create({
      data: {
        title: `Opération ${e}`,
        startsAt: new Date(Date.now() + 3 * 3600_000),
        endsAt: new Date(Date.now() + 5 * 3600_000),
        organizerId: '900000000000000001',
        organizerName: 'o',
        createdById: '900000000000000001',
        createdBy: 'o',
      },
    });
    await db.clanEventParticipation.createMany({
      data: users
        .filter((_, i) => (i + e) % 3 !== 0)
        .map((u) => ({ eventId: ev.id, memberDiscordId: u.discordId, response: 'PRESENT' as const, attendance: 'ATTENDED' as const })),
    });
    await db.clanEvent.update({ where: { id: ev.id }, data: { startsAt: at, endsAt: new Date(at.getTime() + 2 * 3600_000) } });
  }
  await db.academyProgress.createMany({
    data: users.flatMap((u, i) =>
      mods
        .slice(0, 1 + (i % 3))
        .map((m) => ({ userId: u.id, moduleSlug: m.slug, completedAt: new Date(NOW.getTime() - 20 * DAY), bestScore: 5, bestMax: 5 })),
    ),
  });
  for (const [i, u] of users.entries()) {
    for (let k = 0; k < 3; k++) {
      const r = await recordContribution(db, {
        actor: { discordId: '900000000000000001', username: 'perf' },
        memberDiscordId: u.discordId,
        kind: 'CONTRIBUTION',
        input: { amount: '1000', contributedAt: new Date(NOW.getTime() - (k * 3 + (i % 5) + 1) * DAY), comment: null },
        idempotencyKey: `perf-${i}-${k}-${Math.random().toString(36).slice(2, 10)}`.padEnd(20, '0'),
        now: NOW,
      });
      if (!r.ok) throw new Error(JSON.stringify(r));
    }
  }
}

const ms = (t: number) => `${Math.round(t)} ms`;
async function timed<T>(f: () => Promise<T>): Promise<[T, number]> {
  const t = performance.now();
  const r = await f();
  return [r, performance.now() - t];
}

async function main(): Promise<void> {
  const rows: string[] = [];
  for (const n of SIZES) {
    await populate(n);
    const first = await db.user.findFirstOrThrow({ orderBy: { id: 'asc' } });
    const passes: number[] = [];
    let synced = 0;
    let guard = 0;
    while (synced < n && guard++ < 10) {
      const [r, t] = await timed(() => pg.syncGlobal(db, NOW, { force: true, budgetMs: 60_000 }));
      passes.push(t);
      synced += r.users;
    }
    const [, warm] = await timed(() => pg.syncGlobal(db, NOW, { force: true, budgetMs: 60_000 }));
    const [, board] = await timed(() => pg.getLeaderboard(db, { userId: first.id, canFinance: false }, 'xp', NOW));
    const [, overview] = await timed(() => pg.getOverview(db, { userId: first.id, canFinance: false }, NOW));
    const [, clan] = await timed(() => pg.getClanOverview(db, { canFinance: false }, NOW));
    const xp = await db.xpEvent.count();
    rows.push(
      `| ${n} | ${passes.length} (${passes.map(ms).join(' + ')}) | ${ms(passes.reduce((a, b) => a + b, 0) / Math.max(1, n))} / membre | ${ms(warm)} | ${ms(board)} | ${ms(overview)} | ${ms(clan)} | ${xp} |`,
    );
    console.log(n, rows.at(-1));
  }
  const head =
    '| Membres | Synchronisation à froid (passes de 150 membres au plus) | Coût moyen | Passe suivante (rien à faire) | Classement | Vue d’ensemble d’un membre | Vue du clan | Événements d’XP |\n| ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |';
  const doc = `# Performance de la synchronisation de progression — phase 13.3.1

Mesures **indicatives de la machine de travail** (PostgreSQL local, vrai moteur, membres FICTIFS : 3 contributions, 5 à 6 présences, 1 à 3 modules d’Académie chacun) ; elles ne représentent pas Railway. Régénération : \`npm run progression:perf\` (base « test »).

${head}
${rows.join('\n')}

Lecture : la synchronisation globale traite 150 membres au plus par passage (les plus anciennement synchronisés d’abord) et s’arrête après son budget de temps (20 s par défaut, 8 s depuis le site) ; le reste est repris au passage suivant, toutes les 5 minutes au plus. Un passage où rien n’a changé coûte encore ≈ 24 à 27 ms par membre (relecture et comparaison de l’état désiré), soit ≈ 3,6 s pour une passe de 150 membres ; à froid, 250 membres demandent deux passages de 8 à 10 s, donc ≈ 10 minutes de rattrapage au rythme d’un passage toutes les 5 minutes au plus. Au-delà de quelques centaines de membres, un service de synchronisation dédié serait à étudier (non fait : aucun coût supplémentaire). Les lectures (classement, vue d’ensemble, vue du clan) ne synchronisent jamais tout le clan.
`;
  const arg = process.argv.find((a) => a.startsWith('--rapport='));
  if (arg) writeFileSync(arg.slice('--rapport='.length), doc);
  else console.log(doc);
  await db.$disconnect();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
