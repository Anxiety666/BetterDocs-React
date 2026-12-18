/**
 * `npm run progression:simuler` — équilibrage de la progression (phase 13.3).
 * Fait tourner le VRAI moteur (règles, plafonds, rendement décroissant, trophées, défis) sur des profils de joueurs synthétiques,
 * jour après jour, sur 7, 30, 90 et 365 jours. Base obligatoirement « test » (elle est vidée). Aucune donnée réelle, aucun réseau.
 *   TEST_DATABASE_URL=postgresql://…/robrun_test npx tsx scripts/progression-simulate.ts [--rapport=docs/EQUILIBRAGE-PROGRESSION-13-3.md]
 */
import { writeFileSync } from 'node:fs';
import { createPrisma } from '@robrun/db';
import { MODULES, ensureAcademy, levelOf, progression as pg, recordContribution, reconcileUser, xpForLevel, MAX_LEVEL } from '@robrun/core';

const url = process.env.TEST_DATABASE_URL ?? '';
if (!/test/i.test(url)) {
  console.error('TEST_DATABASE_URL (nom contenant « test ») est obligatoire : la base est vidée.');
  process.exit(1);
}
const db = createPrisma(url, { silent: true });
const DAY = 86_400_000;
const START = new Date('2026-01-05T00:00:00Z'); // un lundi
const HORIZONS = [7, 30, 90, 180, 365, 548, 730] as const;

interface Profile {
  name: string;
  /** Opérations par semaine (jour de la semaine = lundi + 2k). */
  ops: number;
  /** Modules d'Académie terminés par semaine (jusqu'à épuisement du catalogue). */
  modules: number;
  quizPerfect: boolean;
  /** Contributions validées par semaine (nombre ; jamais de montant : il n'influence rien). */
  contribs: number;
  /** Semaines d'activité sur 4 (régularité). */
  activeWeeksOf4: number;
}
const PROFILES: Profile[] = [
  { name: 'Occasionnel', ops: 0.5, modules: 0.5, quizPerfect: false, contribs: 0.5, activeWeeksOf4: 2 },
  { name: 'Régulier', ops: 1, modules: 1, quizPerfect: false, contribs: 2, activeWeeksOf4: 4 },
  { name: 'Très actif', ops: 3, modules: 3, quizPerfect: true, contribs: 5, activeWeeksOf4: 4 },
  { name: 'Spécialiste opérations', ops: 4, modules: 0, quizPerfect: false, contribs: 1, activeWeeksOf4: 4 },
  { name: 'Spécialiste contributions', ops: 0, modules: 0.25, quizPerfect: false, contribs: 20, activeWeeksOf4: 4 },
  { name: 'Spécialiste Académie', ops: 0, modules: 6, quizPerfect: true, contribs: 0, activeWeeksOf4: 4 },
  {
    name: 'Maximum théorique (4 opérations/sem., Académie complète, 20 contributions/sem.)',
    ops: 4,
    modules: 6,
    quizPerfect: true,
    contribs: 20,
    activeWeeksOf4: 4,
  },
  { name: 'Polyvalent', ops: 2, modules: 2, quizPerfect: true, contribs: 3, activeWeeksOf4: 4 },
];

async function reset(): Promise<void> {
  await db
    .$executeRawUnsafe(
      'TRUNCATE TABLE "Contribution","ContributionRevision","ClanEventParticipation","ClanEvent","AcademyProgress","AcademyModule","XpEvent","TrophyAward","ChallengeCompletion","Challenge","CollectiveGoal","ProgressionProfile","ProgressionSettings","ProgressionNotice","AuditLog","User" RESTART IDENTITY CASCADE',
    )
    .catch((e: unknown) => {
      console.error(String(e).slice(0, 600));
      // Les journaux en ajout seul refusent TRUNCATE sur certaines bases.
      throw new Error('Impossible de vider la base de simulation (utilisez la base de test du dépôt).');
    });
}

let uid = 0;
async function mkUser(label: string) {
  uid++;
  return db.user.create({ data: { discordId: `${uid}${'7'.repeat(16)}`.slice(0, 18), username: label, inGuild: true } });
}

interface Row {
  profile: string;
  day: number;
  xp: number;
  level: number;
  trophies: number;
  fromContribs: number;
}

async function simulate(p: Profile, fillers: { discordId: string }[]): Promise<Row[]> {
  const user = await mkUser(p.name);
  const rows: Row[] = [];
  const mods = await db.academyModule.findMany({
    where: { status: 'PUBLISHED' },
    orderBy: [{ trackId: 'asc' }, { position: 'asc' }],
    select: { slug: true },
  });
  let modDone = 0;
  let modAcc = 0;
  let opAcc = 0;
  let cAcc = 0;
  const last = Math.max(...HORIZONS);
  for (let day = 1; day <= last; day++) {
    const at = new Date(START.getTime() + (day - 1) * DAY + 12 * 3600_000);
    const week = Math.floor((day - 1) / 7);
    const active = week % 4 < p.activeWeeksOf4;
    const dow = (day - 1) % 7;
    if (active) {
      // Opérations : réparties sur les jours pairs de la semaine.
      if (dow % 2 === 0 && dow < 7) {
        opAcc += p.ops / 4;
        while (opAcc >= 1) {
          opAcc -= 1;
          const ev = await db.clanEvent.create({
            data: {
              title: `Op ${day}`,
              startsAt: new Date(Date.now() + 3 * 3600_000),
              endsAt: new Date(Date.now() + 5 * 3600_000),
              organizerId: '999999999999999999',
              organizerName: 'o',
              createdById: '999999999999999999',
              createdBy: 'o',
            },
          });
          await db.clanEventParticipation.createMany({
            data: [user, ...fillers].map((m) => ({
              eventId: ev.id,
              memberDiscordId: m.discordId,
              response: 'PRESENT' as const,
              attendance: 'ATTENDED' as const,
            })),
          });
          // L'opération est datée dans la période simulée APRÈS les réponses (la base interdit de répondre à une opération commencée).
          await db.clanEvent.update({ where: { id: ev.id }, data: { startsAt: at, endsAt: new Date(at.getTime() + 2 * 3600_000) } });
        }
      }
      if (dow === 1 || dow === 4) {
        modAcc += p.modules / 2;
        while (modAcc >= 1 && modDone < mods.length) {
          modAcc -= 1;
          await db.academyProgress.create({
            data: { userId: user.id, moduleSlug: mods[modDone]!.slug, completedAt: at, bestScore: p.quizPerfect ? 5 : 4, bestMax: 5 },
          });
          modDone++;
        }
      }
      cAcc += p.contribs / 7;
      while (cAcc >= 1) {
        cAcc -= 1;
        const r = await recordContribution(db, {
          actor: { discordId: '999999999999999999', username: 'sim' },
          memberDiscordId: user.discordId,
          kind: 'CONTRIBUTION',
          input: { amount: '1000', contributedAt: at, comment: null },
          idempotencyKey: `sim-${user.id}-${day}-${Math.random().toString(36).slice(2, 10)}`.slice(0, 60).padEnd(20, '0'),
          now: new Date(START.getTime() + last * DAY + DAY),
        });
        if (!r.ok) throw new Error(JSON.stringify(r));
      }
    }
    const checkpoint = ([...HORIZONS, 274] as number[]).includes(day);
    if (day % 7 === 0 || checkpoint) {
      const now = new Date(at.getTime() + 8 * 3600_000);
      await reconcileUser(db, user.id, { now, silent: true });
      if (checkpoint) {
        const xp = (await db.xpEvent.aggregate({ where: { userId: user.id }, _sum: { points: true } }))._sum.points ?? 0;
        const c =
          (await db.xpEvent.aggregate({ where: { userId: user.id, ruleKey: 'contribution.validated' }, _sum: { points: true } }))._sum
            .points ?? 0;
        rows.push({
          profile: p.name,
          day,
          xp,
          level: levelOf(xp),
          trophies: await db.trophyAward.count({ where: { userId: user.id, revokedAt: null } }),
          fromContribs: c,
        });
      }
    }
  }
  return rows;
}

async function main(): Promise<void> {
  await reset();
  await ensureAcademy(db);
  await db.progressionSettings.create({ data: { id: 1, enabled: true, countingFrom: START } });
  await pg.ensureSystemChallenges(db);
  // Les défis hebdomadaires sont évalués à chaque synchronisation (au moins hebdomadaire dans la simulation).
  const fillers = [await mkUser('f1'), await mkUser('f2'), await mkUser('f3')];
  const all: Row[] = [];
  for (const p of PROFILES) all.push(...(await simulate(p, fillers)));

  const head = `| Profil | ${HORIZONS.map((h) => `${h} j`).join(' | ')} |\n|---|${HORIZONS.map(() => '---').join('|')}|`;
  const cell = (r: Row | undefined): string => (r ? `niv. ${r.level} (${r.xp} pts, ${r.trophies} 🏆)`.replace(' 🏆', ' trophées') : '—');
  const lines = PROFILES.map(
    (p) => `| ${p.name} | ${HORIZONS.map((h) => cell(all.find((r) => r.profile === p.name && r.day === h))).join(' | ')} |`,
  );
  const target = xpForLevel(MAX_LEVEL);
  const years = PROFILES.map((p) => {
    const at = (d: number) => all.find((x) => x.profile === p.name && x.day === d)!.xp;
    const last = HORIZONS[HORIZONS.length - 1]!;
    const prev = HORIZONS[HORIZONS.length - 2]!;
    const perYear = ((at(last) - at(prev)) / (last - prev)) * 365;
    let months: string;
    const hit = HORIZONS.find((h) => at(h) >= target);
    if (hit !== undefined) {
      const before = HORIZONS[HORIZONS.indexOf(hit) - 1];
      const x0 = before === undefined ? 0 : at(before);
      const d0 = before ?? 0;
      months = `≈ ${(((d0 + ((target - x0) / (at(hit) - x0)) * (hit - d0)) / 365) * 12).toFixed(1)} mois`;
    } else if (perYear > 50) months = `≈ ${(((last + ((target - at(last)) / perYear) * 365) / 365) * 12).toFixed(0)} mois (extrapolé)`;
    else months = 'jamais (Académie épuisée, activité nulle)';
    return `| ${p.name} | ${Math.round(perYear)} | ${months} |`;
  });
  const share = PROFILES.map((p) => {
    const r = all.find((x) => x.profile === p.name && x.day === 365)!;
    return `| ${p.name} | ${r.fromContribs} | ${r.xp ? Math.round((r.fromContribs / r.xp) * 100) : 0} % |`;
  });
  const maxLvl = `Niveau ${MAX_LEVEL} = ${xpForLevel(MAX_LEVEL)} points d’expérience.`;
  const md = [
    '# Équilibrage de la progression — simulation (phases 13.3 et 13.3.1)',
    '',
    'Généré par `scripts/progression-simulate.ts` : le **vrai moteur** tourne sur des profils synthétiques (aucune donnée réelle).',
    `Catalogue d’Académie : ${MODULES.length} modules. ${maxLvl}`,
    '',
    '## Niveau atteint',
    head,
    ...lines,
    '',
    '## Rythme de croisière et durée estimée jusqu’au niveau 100',
    '| Profil | Points par an (dernier semestre extrapolé) | Niveau 100 |',
    '|---|---|---|',
    ...years,
    '',
    '## Part de l’expérience venant des contributions (365 jours)',
    '| Profil | Points issus des contributions | Part du total |',
    '|---|---|---|',
    ...share,
    '',
    'Les montants sont identiques (1000) pour tous : le moteur ne lit **jamais** un montant, seulement le nombre de contributions (plafond hebdomadaire et rendement décroissant).',
  ].join('\n');
  console.log(md);
  const jsonArg = process.argv.find((a) => a.startsWith('--json='));
  if (jsonArg) writeFileSync(jsonArg.slice('--json='.length), JSON.stringify(all));
  const arg = process.argv.find((a) => a.startsWith('--rapport='));
  if (arg) writeFileSync(arg.slice('--rapport='.length), md + '\n');
  await reset();
  await db.$disconnect();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
