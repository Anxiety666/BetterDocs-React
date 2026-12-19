/**
 * `npm run progression:demo` — jeu de démonstration FICTIF de la progression (phase 13.3.1).
 * Rejoue, avec le VRAI moteur, l'activité de quelques membres fictifs de la base de DÉMONSTRATION (jamais de données réelles) :
 * recrue, régulier, vétéran, haut niveau, spécialiste Académie, vitrine complète ; plus objectifs collectifs, défi avancé et saison fictive.
 * Dates absolues (déterministe pour l'activité) ; la base doit contenir « test » dans son nom ; les tables de progression sont vidées.
 *   DEMO_DATABASE_URL=postgresql://…/robrun_shots_test npx tsx scripts/progression-demo-seed.ts
 */
import { createPrisma } from '@robrun/db';
import { ensureAcademy, identity as idy, progression as pg, recordContribution, reconcileUser } from '@robrun/core';

const url = process.env.DEMO_DATABASE_URL ?? '';
if (!/test/i.test(url)) {
  console.error('DEMO_DATABASE_URL (nom contenant « test ») est obligatoire.');
  process.exit(1);
}
const db = createPrisma(url, { silent: true });
const DAY = 86_400_000;
const START = new Date('2026-01-05T00:00:00Z');
const END = new Date('2026-12-14T12:00:00Z');
const ACTOR = { discordId: '900000000000000001', name: 'Le Patron (démonstration)' };

interface Persona {
  user: string;
  label: string;
  from: number;
  days: number;
  ops: number;
  modules: number;
  perfect: boolean;
  contribs: number;
  title?: string;
  showcase?: number;
  bonus?: number;
}
const PERSONAS: Persona[] = [
  { user: '830000000000000001', label: 'Nouvelle recrue', from: 335, days: 9, ops: 0, modules: 2, perfect: false, contribs: 1 },
  { user: '820000000000000005', label: 'Membre régulier', from: 215, days: 120, ops: 1, modules: 1, perfect: false, contribs: 2 },
  { user: '820000000000000007', label: 'Vétéran', from: 0, days: 340, ops: 1.5, modules: 1, perfect: false, contribs: 2, showcase: 3 },
  {
    user: '820000000000000006',
    label: 'Haut niveau',
    from: 0,
    days: 340,
    ops: 4,
    modules: 6,
    perfect: true,
    contribs: 6,
    title: 'auto',
    showcase: 6,
  },
  {
    user: '820000000000000009',
    label: 'Spécialiste Académie',
    from: 60,
    days: 275,
    ops: 0,
    modules: 6,
    perfect: true,
    contribs: 0,
    showcase: 2,
  },
  {
    user: '820000000000000002',
    label: 'Vitrine complète',
    from: 20,
    days: 315,
    ops: 2,
    modules: 2,
    perfect: true,
    contribs: 3,
    title: 'auto',
    showcase: 6,
  },
];

async function reset(): Promise<void> {
  await db.$executeRawUnsafe(
    'TRUNCATE TABLE "XpEvent","TrophyAward","ChallengeCompletion","Challenge","CollectiveGoal","Season","ProgressionProfile","ProgressionSettings","ProgressionNotice" RESTART IDENTITY CASCADE',
  );
}

async function main(): Promise<void> {
  await reset();
  await ensureAcademy(db);
  await db.progressionSettings.create({ data: { id: 1, enabled: true, rankingsEnabled: true, seasonsEnabled: true, countingFrom: START } });
  await pg.ensureSystemChallenges(db);
  const fillers = await db.user.findMany({
    where: { discordId: { in: ['830000000000000002', '830000000000000003', '830000000000000004'] } },
    select: { discordId: true },
  });
  const mods = await db.academyModule.findMany({
    where: { status: 'PUBLISHED' },
    orderBy: [{ trackId: 'asc' }, { position: 'asc' }],
    select: { slug: true },
  });
  for (const p of PERSONAS) {
    const user = await db.user.findUnique({ where: { discordId: p.user } });
    if (!user) throw new Error(`Membre de démonstration absent : ${p.user}`);
    await db.academyProgress.deleteMany({ where: { userId: user.id } });
    let done = 0;
    let opAcc = 0;
    let modAcc = 0;
    let cAcc = 0;
    for (let d = 0; d < p.days; d++) {
      const day = p.from + d;
      const at = new Date(START.getTime() + day * DAY + 12 * 3600_000);
      if (at > END) break;
      const week = Math.floor(day / 7);
      if (week % 5 === 4) continue; // une semaine de pause sur cinq : trophées de régularité réalistes
      const dow = day % 7;
      if (dow % 2 === 0) {
        opAcc += p.ops / 4;
        while (opAcc >= 1) {
          opAcc -= 1;
          const ev = await db.clanEvent.create({
            data: {
              title: `Opération de démonstration ${day}`,
              startsAt: new Date(Date.now() + 3 * 3600_000),
              endsAt: new Date(Date.now() + 5 * 3600_000),
              organizerId: ACTOR.discordId,
              organizerName: 'Démonstration',
              createdById: ACTOR.discordId,
              createdBy: 'Démonstration',
            },
          });
          await db.clanEventParticipation.createMany({
            data: [{ discordId: user.discordId }, ...fillers].map((m) => ({
              eventId: ev.id,
              memberDiscordId: m.discordId,
              response: 'PRESENT' as const,
              attendance: 'ATTENDED' as const,
            })),
          });
          await db.clanEvent.update({ where: { id: ev.id }, data: { startsAt: at, endsAt: new Date(at.getTime() + 2 * 3600_000) } });
        }
      }
      if (dow === 1 || dow === 4) {
        modAcc += p.modules / 2;
        while (modAcc >= 1 && done < mods.length) {
          modAcc -= 1;
          await db.academyProgress.create({
            data: { userId: user.id, moduleSlug: mods[done]!.slug, completedAt: at, bestScore: p.perfect ? 5 : 4, bestMax: 5 },
          });
          done++;
        }
      }
      cAcc += p.contribs / 7;
      while (cAcc >= 1) {
        cAcc -= 1;
        const r = await recordContribution(db, {
          actor: { discordId: ACTOR.discordId, username: 'demo' },
          memberDiscordId: user.discordId,
          kind: 'CONTRIBUTION',
          input: { amount: '1000', contributedAt: at, comment: null },
          idempotencyKey: `demo-${user.id}-${day}-${Math.random().toString(36).slice(2, 8)}`.padEnd(20, '0').slice(0, 60),
          now: END,
        });
        if (!r.ok) throw new Error(JSON.stringify(r));
      }
      if (day % 7 === 0) await reconcileUser(db, user.id, { now: new Date(at.getTime() + 8 * 3600_000), silent: true });
    }
    await reconcileUser(db, user.id, { now: END, silent: true, force: true });
    console.log(p.label, '→ expérience', (await db.xpEvent.aggregate({ where: { userId: user.id }, _sum: { points: true } }))._sum.points);
  }
  // Visibilité, titre et vitrine (choix des membres fictifs).
  for (const p of PERSONAS) {
    const user = await db.user.findUniqueOrThrow({ where: { discordId: p.user } });
    const owned = await db.trophyAward.findMany({ where: { userId: user.id, revokedAt: null }, orderBy: { awardedAt: 'desc' } });
    const viewer = { userId: user.id, discordId: user.discordId, canFinance: true };
    await pg.setVisibility(db, user.id, 'CLAN');
    if (p.showcase)
      await pg.setShowcase(
        db,
        viewer,
        owned.slice(0, p.showcase).map((o) => o.trophyKey),
      );
    if (p.title) {
      const titles = (await pg.getTitles(db, viewer, END)).filter((t) => t.unlocked);
      const best = titles[titles.length - 1];
      if (best) await pg.equipTitle(db, viewer, best.key, END);
    }
  }
  // Objectifs collectifs, défi avancé, saison fictive.
  await pg.saveGoal(
    db,
    null,
    {
      title: 'Cent présences avant la fin du mois',
      description: 'Objectif fictif de démonstration : toutes les présences à des opérations comptent.',
      metric: 'clan_events_attended',
      target: 400,
      stages: [
        { at: 100, label: 'Premier palier' },
        { at: 250, label: 'À mi-chemin' },
      ],
      rewardXp: 60,
      startsAt: new Date('2026-11-15T00:00:00Z'),
      endsAt: new Date('2027-01-31T00:00:00Z'),
      active: true,
    },
    ACTOR,
  );
  await pg.saveGoal(
    db,
    null,
    {
      title: 'Formation collective',
      description: 'Objectif fictif : les modules d’Académie terminés par tout le clan.',
      metric: 'clan_academy_modules',
      target: 150,
      stages: [{ at: 50, label: 'Cinquante modules' }],
      rewardXp: 40,
      startsAt: new Date('2026-10-01T00:00:00Z'),
      endsAt: null,
      active: true,
    },
    ACTOR,
  );
  await pg.saveChallenge(
    db,
    null,
    {
      title: 'Semaine de l’expédition',
      description: 'Défi fictif de démonstration : trois présences à des opérations dans la semaine.',
      period: 'WEEKLY',
      metric: 'events_attended',
      target: 3,
      rewardXp: 80,
      active: true,
    },
    ACTOR,
  );
  await pg.createSeason(db, { name: 'Saison fictive d’automne', startsAt: new Date('2026-10-01T00:00:00Z') }, ACTOR, END);
  // Dernière synchronisation globale (états des défis, objectifs et saison).
  await pg.syncGlobal(db, END, { budgetMs: 120_000 });
  // EL ZOBIUM IDENTITY (13.5) : chaque membre fictif équipe ses meilleurs éléments DÉBLOQUÉS (mêmes règles serveur que le site).
  await db.identityProfile.deleteMany({});
  const BANNERS = [
    'banner:aube-legendaire',
    'banner:table-de-guerre',
    'banner:bibliotheque',
    'banner:salle-des-veilles',
    'banner:amphitheatre',
    'banner:quartier-general',
  ];
  const ACCENTS = ['accent:or-ancien', 'accent:azur', 'accent:sauge', 'accent:camelia', 'accent:orchidee', 'accent:braise'];
  let n = 0;
  for (const persona of PERSONAS) {
    const u = await db.user.findUnique({ where: { discordId: persona.user }, select: { id: true } });
    if (!u) continue;
    const viewer = { userId: u.id, canFinance: false };
    const col = await idy.getCollection(db, viewer, END);
    if (!col?.enabled) continue;
    const order = ['LEGENDARY', 'EPIC', 'RARE', 'UNCOMMON', 'COMMON'];
    const best = (kind: string) =>
      col.items
        .filter((i) => i.kind === kind && !i.locked && i.equippable)
        .sort((a, b) => order.indexOf(a.rarity) - order.indexOf(b.rarity))[0]?.id;
    const pick = (list: string[]) => col.items.find((i) => list[n % list.length] === i.id && !i.locked)?.id ?? null;
    await idy.saveIdentity(
      db,
      viewer,
      {
        expectedVersion: 0,
        frame: best('frame') ?? null,
        banner: pick(BANNERS),
        accent: pick(ACCENTS),
        bio: `${persona.label} — carte de démonstration fictive.`,
      },
      END,
    );
    n++;
  }
  console.log(`Identités fictives équipées : ${n}.`);
  console.log('Jeu de démonstration prêt.');
  await db.$disconnect();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
