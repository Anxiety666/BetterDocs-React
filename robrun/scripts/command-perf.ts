/**
 * `npm run command:perf` — mesure les vues du COMMAND CENTER avec 45, 100 et 250 membres FICTIFS (phase 13.4).
 * Vrai cœur, base obligatoirement « test » (elle est vidée), aucun réseau. Mesures indicatives de CETTE machine (pas celles de Railway).
 *   TEST_DATABASE_URL=postgresql://…/robrun_perf_test npx tsx scripts/command-perf.ts [--rapport=docs/PERFORMANCE-COMMAND-13-4.md]
 */
import { writeFileSync } from 'node:fs';
import { createPrisma } from '@robrun/db';
import {
  addAvailability,
  askClan,
  calendarItems,
  commandOverview,
  createMission,
  createOperation,
  listMissions,
  listSquads,
  myPreparation,
  respondToEvent,
  saveSquad,
  setGear,
  setRoster,
  teamAvailability,
  teamReadiness,
  type PermissionKey,
} from '@robrun/core';

const url = process.env.TEST_DATABASE_URL ?? '';
if (!/test/i.test(url)) {
  console.error('TEST_DATABASE_URL (nom contenant « test ») est obligatoire : la base est vidée.');
  process.exit(1);
}
const db = createPrisma(url, { silent: true });
const DAY = 86_400_000;
const NOW = new Date();
const GUILD = '111111111111111111';
const LEAD: ReadonlySet<PermissionKey> = new Set<PermissionKey>([
  'events.view',
  'events.respond',
  'events.create',
  'events.update',
  'events.manage',
  'members.view',
]);
const SIZES = [45, 100, 250];

async function timed<T>(fn: () => Promise<T>): Promise<number> {
  const t0 = performance.now();
  await fn();
  return Math.round(performance.now() - t0);
}
async function median(fn: () => Promise<unknown>, n = 5): Promise<number> {
  const xs: number[] = [];
  for (let i = 0; i < n; i++) xs.push(await timed(fn));
  xs.sort((a, b) => a - b);
  return xs[Math.floor(xs.length / 2)]!;
}

async function populate(n: number) {
  await db.$executeRawUnsafe('TRUNCATE TABLE "User","ClanEvent","GameAsset","CommandSettings","AuditLog" RESTART IDENTITY CASCADE');
  await db.user.createMany({
    data: Array.from({ length: n }, (_, i) => ({
      discordId: `8${String(i + 1).padStart(17, '0')}`,
      username: `membre${i + 1}`,
      globalName: `Membre ${i + 1}`,
      inGuild: true,
    })),
  });
  await db.commandSettings.upsert({
    where: { id: 'command' },
    create: { id: 'command', maxOpenSignups: 30 },
    update: { maxOpenSignups: 30 },
  });
  const users = await db.user.findMany({ orderBy: { discordId: 'asc' } });
  const who = (u: (typeof users)[number]) => ({ userId: u.id, discordId: u.discordId, username: u.username, permissions: LEAD });
  const lead = who(users[0]!);
  const actor = { discordId: lead.discordId, username: lead.username };
  const assets = ['fusil', 'pistolet', 'gilet', 'trousse'];
  for (const slug of assets)
    await db.gameAsset.create({ data: { slug: `perf-${slug}`, source: 'demo', nameEn: slug, nameFr: slug, category: 'weapon' } });
  const gear = await db.gameAsset.findMany({ select: { id: true } });
  for (const [i, u] of users.entries()) {
    await addAvailability(db, who(u), { kind: 'WEEKLY', weekday: 1 + (i % 7), startMinute: 20 * 60, endMinute: 23 * 60 });
    await db.memberPreference.upsert({ where: { userId: u.id }, create: { userId: u.id, listed: true }, update: { listed: true } });
    if (i % 2 === 0) await setGear(db, who(u), [{ assetId: gear[i % gear.length]!.id, quantity: 1 }]);
  }
  const squadIds: string[] = [];
  for (let s = 0; s < Math.max(3, Math.floor(n / 15)); s++) {
    const members = users.slice(s * 12, s * 12 + 12).map((u, k) => ({ userId: u.id, function: k === 0 ? 'Chef' : '' }));
    if (!members.length) break;
    const r = await saveSquad(db, lead, null, {
      name: `Escouade ${s + 1}`,
      kind: 'PERMANENT',
      leaderUserId: members[0]!.userId,
      memberUserIds: members,
    });
    if (r.ok) squadIds.push(r.id);
  }
  const ids: string[] = [];
  for (let k = 0; k < 30; k++) {
    const r = await createOperation(
      db,
      actor,
      {
        title: `Opération ${k + 1}`,
        description: '',
        objective: '',
        startsAt: new Date(NOW.getTime() + (k + 1) * DAY * 0.5),
        durationMinutes: 120,
        capacity: Math.max(8, Math.floor(n / 4)),
        roleIds: [],
        reminderOffsets: [],
      },
      {
        kind: 'transport',
        difficulty: 'STANDARD',
        objectives: [{ label: 'Objectif', isMain: true }],
        checklist: [{ scope: 'PERSONAL', label: 'Prêt' }],
        loadout: [{ assetId: gear[0]!.id, label: 'Fusil', quantity: 1, perMember: true, alternative: null }],
        squadIds: squadIds.slice(0, 2),
      },
      'REGISTRATION',
      NOW,
      { perms: LEAD, guildId: GUILD, discordChannelId: null },
    );
    if (!r.ok) throw new Error(`création opération : ${JSON.stringify(r)}`);
    ids.push(r.eventId);
  }
  for (const id of ids)
    for (const u of users.slice(0, Math.min(n, Math.max(8, Math.floor(n / 4)))))
      await respondToEvent(db, { discordId: u.discordId, username: u.username, roleIds: [], permissions: LEAD }, id, 'PRESENT', NOW, GUILD);
  await setRoster(
    db,
    actor,
    LEAD,
    ids[0]!,
    users.slice(0, 8).map((u) => ({ userId: u.id, slot: 'PRIMARY' as const })),
  );
  for (let m = 0; m < Math.min(60, n); m++)
    await createMission(
      db,
      lead,
      { title: `Mission ${m + 1}`, priority: 'NORMAL', assigneeUserId: users[m]!.id, eventId: ids[m % ids.length]! },
      NOW,
    );
  return { users, ids, lead, viewer: { discordId: lead.discordId, userId: lead.userId, roleIds: [] as string[], permissions: LEAD } };
}

async function main() {
  const rows: string[] = [];
  for (const n of SIZES) {
    const { ids, lead, viewer } = await populate(n);
    const from = new Date(NOW.getTime() - 7 * DAY);
    const to = new Date(NOW.getTime() + 30 * DAY);
    const m = {
      overview: await median(() => commandOverview(db, viewer, NOW)),
      calendar: await median(() => calendarItems(db, viewer, from, to)),
      readiness: await median(() => teamReadiness(db, viewer, ids[0]!)),
      prepa: await median(() => myPreparation(db, viewer, NOW)),
      dispo: await median(() => teamAvailability(db, lead)),
      squads: await median(() => listSquads(db, lead, NOW)),
      missions: await median(() => listMissions(db, lead, NOW)),
      companion: await median(() => askClan(db, { ...viewer, username: lead.username }, 'Qu’est-ce qu’on fait ce soir ?', NOW)),
    };
    console.log(n, JSON.stringify(m));
    rows.push(
      `| ${n} | ${m.overview} | ${m.calendar} | ${m.readiness} | ${m.prepa} | ${m.dispo} | ${m.squads} | ${m.missions} | ${m.companion} |`,
    );
  }
  const table = [
    '| Membres | Centre | Calendrier (37 j) | Synthèse responsable | Ma préparation | Disponibilités | Escouades | Missions | Assistant |',
    '|---|---|---|---|---|---|---|---|---|',
    ...rows,
  ].join('\n');
  const arg = process.argv.find((a) => a.startsWith('--rapport='))?.slice(10);
  if (arg)
    writeFileSync(
      arg,
      `# Performance du COMMAND CENTER (phase 13.4)\n\nMesures en millisecondes (médiane de 5 appels, cœur sans HTTP) avec 30 opérations ouvertes, escouades, missions et équipement déclaré, sur la machine de travail : **indicatives**, jamais celles de Railway.\n\n${table}\n`,
    );
  console.log(table);
  await db.$disconnect();
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
