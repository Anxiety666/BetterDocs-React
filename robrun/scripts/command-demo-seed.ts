/**
 * `npm run command:demo` — jeu de démonstration FICTIF du COMMAND CENTER (phase 13.4).
 * Écrit, par les VRAIS services du cœur, des membres, escouades, disponibilités déclarées, opérations (dont une ce soir, un brouillon, une
 * série), missions, équipement déclaré incomplet et un départ collectif en préparation. Jamais de donnée réelle : la base doit contenir
 * « test » dans son nom ; les opérations sont créées sans salon Discord (rien n'est publié).
 *   DEMO_DATABASE_URL=postgresql://…/robrun_shots_test COMMAND_DEMO_NOW=2026-12-14T12:00:00Z npx tsx scripts/command-demo-seed.ts
 */
import { createPrisma } from '@robrun/db';
import {
  addAvailability,
  createMission,
  createOperation,
  planDeparture,
  respondToEvent,
  saveSquad,
  savePreference,
  savePlan,
  setGear,
  setLifecycle,
  setRoster,
  type PermissionKey,
} from '@robrun/core';

const url = process.env.DEMO_DATABASE_URL ?? '';
if (!/test/i.test(url)) {
  console.error('DEMO_DATABASE_URL (nom contenant « test ») est obligatoire.');
  process.exit(1);
}
const db = createPrisma(url, { silent: true });
const NOW = new Date(process.env.COMMAND_DEMO_NOW ?? Date.now());
const DAY = 86_400_000;
const GUILD = process.env.DISCORD_GUILD_ID ?? '111111111111111111';
const OWNER = { discordId: '900000000000000001', username: 'Le Patron (démonstration)' };
const LEAD: ReadonlySet<PermissionKey> = new Set<PermissionKey>([
  'events.view',
  'events.respond',
  'events.create',
  'events.update',
  'events.manage',
  'departures.plan',
]);
const MEMBER: ReadonlySet<PermissionKey> = new Set<PermissionKey>(['events.view', 'events.respond']);

/** Heure de Paris approximative → instant UTC (la démonstration n'a pas besoin de la précision DST). */
const at = (daysFromNow: number, hour: number, minute = 0) => {
  const d = new Date(NOW.getTime() + daysFromNow * DAY);
  d.setUTCHours(hour - 1, minute, 0, 0);
  return d;
};

const NAMES = [
  'Léa Vasseur',
  'Tom Girard',
  'Inès Marchand',
  'Hugo Delmas',
  'Camille Roux',
  'Yanis Benali',
  'Nora Lefèvre',
  'Paul Garnier',
  'Maëlle Fontaine',
  'Sacha Perrin',
  'Éloïse Cordier',
  'Théo Blanchard',
  'Zoé Navarro',
  'Malik Aubry',
];

async function main() {
  const owner = await db.user.upsert({
    where: { discordId: OWNER.discordId },
    create: { discordId: OWNER.discordId, username: OWNER.username, inGuild: true },
    update: { inGuild: true },
  });
  const people: { id: string; discordId: string; name: string }[] = [];
  for (const [i, name] of NAMES.entries()) {
    const discordId = `84000000000000${String(i + 1).padStart(3, '0')}`;
    const u = await db.user.upsert({
      where: { discordId },
      create: { discordId, username: name.toLowerCase().replace(/[^a-z]+/g, '_'), globalName: name, inGuild: true },
      update: { globalName: name, inGuild: true },
    });
    people.push({ id: u.id, discordId, name });
  }
  const who = (p: { id: string; discordId: string; name: string }, perms = MEMBER) => ({
    userId: p.id,
    discordId: p.discordId,
    username: p.name,
    permissions: perms,
  });
  const lead = { userId: owner.id, discordId: owner.discordId, username: owner.username, permissions: LEAD };
  const actor = { discordId: owner.discordId, username: owner.username };

  // Le journal des missions est en ajout seul (la base refuse tout effacement) : on repart d'une base de démonstration neuve.
  if ((await db.squad.count()) > 0) {
    console.error('Jeu déjà présent : recréez la base de démonstration (shots-up.sh) avant de relancer.');
    process.exit(1);
  }

  // ---- disponibilités DÉCLARÉES (jamais déduites) : soirées en semaine, week-end plus large
  for (const [i, p] of people.entries()) {
    const evening = { kind: 'WEEKLY' as const, startMinute: 20 * 60, endMinute: 23 * 60 };
    for (const weekday of i % 2 === 0 ? [2, 4, 6] : [3, 5, 7]) await addAvailability(db, who(p), { ...evening, weekday });
    if (i % 3 === 0) await addAvailability(db, who(p), { kind: 'WEEKLY', weekday: 6, startMinute: 14 * 60, endMinute: 18 * 60 });
    await savePreference(db, who(p), {
      activityKinds: i % 2 ? ['heist', 'training'] : ['gathering', 'transport'],
      specialties: i % 4 === 0 ? ['conduite'] : i % 4 === 1 ? ['tireur'] : [],
      listed: i % 3 !== 2,
    });
  }
  await addAvailability(db, who(people[5]!), { kind: 'UNAVAILABLE', startsAt: at(0, 0), endsAt: at(3, 0), note: 'Déplacement' });

  // ---- équipement déclaré (volontairement incomplet) : on prend quelques objets réels du catalogue central
  if ((await db.gameAsset.count()) === 0)
    for (const [slug, category, nameFr] of [
      ['demo-fusil-assaut', 'weapon', 'Fusil d’assaut (démo)'],
      ['demo-pistolet', 'weapon', 'Pistolet (démo)'],
      ['demo-gilet', 'armor', 'Gilet pare-balles (démo)'],
      ['demo-trousse', 'consumable', 'Trousse de soins (démo)'],
    ] as const)
      await db.gameAsset.create({ data: { slug, source: 'demo', nameEn: nameFr, nameFr, category } });
  const assets = await db.gameAsset.findMany({
    orderBy: [{ category: 'asc' }, { slug: 'asc' }],
    take: 400,
    select: { id: true, category: true, nameFr: true, nameEn: true },
  });
  const pick = (cat: RegExp, n: number) => assets.filter((a) => cat.test(a.category)).slice(0, n);
  const weapons = pick(/weapon|arme/i, 3);
  const others = assets.filter((a) => !weapons.includes(a)).slice(0, 3);
  const loadoutAssets = [...weapons.slice(0, 2), ...others.slice(0, 1)];
  for (const [i, p] of people.entries())
    if (loadoutAssets.length && i % 3 !== 2)
      await setGear(
        db,
        who(p),
        loadoutAssets.slice(0, i % 3 === 0 ? 3 : 1).map((a) => ({ assetId: a.id, quantity: 1 })),
      );

  // ---- escouades
  const sq = async (name: string, objective: string, leader: number, members: number[]) => {
    const r = await saveSquad(db, lead, null, {
      name,
      kind: 'PERMANENT',
      objective,
      specialties: [],
      leaderUserId: people[leader]!.id,
      memberUserIds: members.map((m, i) => ({ userId: people[m]!.id, function: i === 0 ? 'Chef de bord' : '' })),
    });
    if (!r.ok) throw new Error(`escouade ${name}: ${JSON.stringify(r)}`);
    return r.id;
  };
  const sqConvoi = await sq('Convoi', 'Transport et escorte', 0, [0, 1, 2, 3]);
  const sqInfiltration = await sq('Infiltration', 'Entrée discrète, repérage', 4, [4, 5, 6]);
  const sqSoutien = await sq('Soutien', 'Logistique et ravitaillement', 7, [7, 8, 9, 10]);

  // ---- opérations
  const ctx = { perms: LEAD, guildId: GUILD, discordChannelId: null };
  const ev = (title: string, startsAt: Date, capacity: number | null, durationMinutes = 120) => ({
    title,
    description: '',
    objective: '',
    startsAt,
    durationMinutes,
    capacity,
    roleIds: [] as string[],
    reminderOffsets: [] as number[],
  });
  const loadout = loadoutAssets.map((a, i) => ({
    assetId: a.id,
    label: (a.nameFr ?? a.nameEn).slice(0, 100),
    quantity: 1,
    perMember: i < 2,
    alternative: null,
  }));
  const mk = async (
    title: string,
    startsAt: Date,
    capacity: number | null,
    state: 'DRAFT' | 'PLANNED' | 'REGISTRATION',
    plan: Parameters<typeof createOperation>[3],
  ) => {
    const r = await createOperation(db, actor, ev(title, startsAt, capacity), plan, state, NOW, ctx);
    if (!r.ok) throw new Error(`${title}: ${JSON.stringify(r)}`);
    return r.eventId;
  };

  const tonight = await mk('Convoi blindé du soir', at(0, 21), 8, 'REGISTRATION', {
    kind: 'transport',
    difficulty: 'HARD',
    minParticipants: 5,
    leaderDiscordId: people[0]!.discordId,
    prerequisites: 'Véhicule de transport prêt, radio vérifiée.',
    briefing:
      'Rendez-vous 20 h 45 au point de départ. Deux véhicules : le premier escorte, le second transporte. Pas de tir avant le signal du chef. Retour groupé.',
    objectives: [
      { label: 'Livrer le convoi sans perte', isMain: true },
      { label: 'Ramener tout le monde vivant', isMain: false },
    ],
    checklist: [
      { scope: 'TEAM', label: 'Itinéraire validé' },
      { scope: 'TEAM', label: 'Radio testée' },
      { scope: 'PERSONAL', label: 'Véhicule révisé' },
      { scope: 'PERSONAL', label: 'Équipement vérifié' },
    ],
    loadout,
    squadIds: [sqConvoi, sqSoutien],
  });
  const tomorrow = await mk('Récolte de ressources', at(1, 20, 30), 6, 'PLANNED', {
    kind: 'gathering',
    difficulty: 'EASY',
    objectives: [{ label: 'Rapporter les matériaux de base', isMain: true }],
    checklist: [{ scope: 'PERSONAL', label: 'Sacs vidés' }],
    squadIds: [sqSoutien],
  });
  const training = await mk('Entraînement au tir', at(3, 21), null, 'REGISTRATION', {
    kind: 'training',
    difficulty: 'EASY',
    objectives: [{ label: 'Atelier précision', isMain: true }],
    squadIds: [],
  });
  const infiltration = await mk('Infiltration de l’entrepôt', at(5, 22), 6, 'REGISTRATION', {
    kind: 'heist',
    difficulty: 'EXTREME',
    minParticipants: 4,
    leaderDiscordId: people[4]!.discordId,
    briefing: 'Repérage de nuit puis entrée par la façade nord. Cible et horaires à confirmer à la dernière minute.',
    objectives: [{ label: 'Repérer les accès', isMain: true }],
    squadIds: [sqInfiltration],
  });
  await mk('Raid de nuit (brouillon)', at(9, 22), 8, 'DRAFT', { kind: 'heist', objectives: [{ label: 'À définir', isMain: true }] });

  // ---- inscriptions, remplaçants, équipe
  const answer = async (idx: number, id: string, r: 'PRESENT' | 'MAYBE' | 'ABSENT') => {
    const p = people[idx]!;
    await respondToEvent(db, { discordId: p.discordId, username: p.name, roleIds: [], permissions: MEMBER }, id, r, NOW, GUILD);
  };
  for (const i of [0, 1, 2, 3, 7, 8, 9]) await answer(i, tonight, 'PRESENT');
  for (const i of [10, 11]) await answer(i, tonight, 'MAYBE');
  await answer(12, tonight, 'ABSENT');
  for (const i of [4, 5, 6, 13]) await answer(i, infiltration, 'PRESENT');
  await answer(1, infiltration, 'MAYBE');
  for (const i of [2, 3, 8, 9, 10]) await answer(i, training, 'PRESENT');
  for (const i of [7, 8]) await answer(i, tomorrow, 'PRESENT');

  const roster = [0, 1, 2, 3, 7, 8].map((i) => ({ userId: people[i]!.id, slot: 'PRIMARY' as const }));
  await setRoster(db, actor, LEAD, tonight, [...roster, { userId: people[9]!.id, slot: 'SUBSTITUTE' as const }]);

  // quelques cases personnelles cochées (préparation partielle)
  const items = await db.operationChecklistItem.findMany({ where: { eventId: tonight, scope: 'PERSONAL' }, orderBy: { position: 'asc' } });
  for (const i of [0, 1, 7])
    if (items[0]) await db.operationChecklistTick.create({ data: { itemId: items[0].id, userId: people[i]!.id } }).catch(() => undefined);

  // ---- missions (un propriétaire manquant, une en retard, une bloquée)
  const mission = (title: string, assignee: number | null, priority: string, dueDays: number | null, eventId: string | null = null) =>
    createMission(
      db,
      lead,
      {
        title,
        priority,
        dueAt: dueDays === null ? null : new Date(NOW.getTime() + dueDays * DAY),
        assigneeUserId: assignee === null ? null : people[assignee]!.id,
        eventId,
      },
      NOW,
    );
  await mission('Réparer le camion de transport', 1, 'HIGH', 0, tonight);
  await mission('Préparer les caisses de ravitaillement', 8, 'NORMAL', 1);
  await mission('Cartographier les accès nord', 5, 'HIGH', 3, infiltration);
  await mission('Recruter deux remplaçants', null, 'NORMAL', 2, tonight);
  await mission('Inventaire des munitions du clan', 9, 'LOW', -2);
  await mission('Mettre à jour le planning du Wipe', null, 'HIGH', 4);

  // ---- départ collectif en préparation (jamais de Wipe réel)
  const dep = await planDeparture(
    db,
    actor,
    {
      startsAt: at(6, 20),
      serverName: 'EU-Démo-3',
      region: 'EU',
      message: 'Départ groupé : on se retrouve 30 minutes avant.',
      mentionRoleId: null,
    },
    NOW,
    { perms: LEAD, guildId: GUILD, discordChannelId: null },
  );
  if (dep.ok) {
    const departureEventId = dep.departure.eventId;
    await savePlan(
      db,
      actor,
      LEAD,
      departureEventId,
      {
        kind: 'wipe_prep',
        objectives: [{ label: 'Installer la base avancée en moins de 2 heures', isMain: true }],
        checklist: [
          { scope: 'TEAM', label: 'Zone de départ choisie' },
          { scope: 'TEAM', label: 'Matériaux de base répartis' },
          { scope: 'PERSONAL', label: 'Sac préparé' },
        ],
        squadIds: [sqSoutien, sqConvoi],
      },
      null,
    );
    for (const i of [0, 1, 2, 3, 4, 7, 8]) await answer(i, departureEventId, 'PRESENT');
    await setLifecycle(db, actor, LEAD, departureEventId, 'REGISTRATION', NOW);
  } else console.warn('départ collectif non planifié :', JSON.stringify(dep));

  console.log(
    `Démonstration COMMAND CENTER écrite : ${people.length} membres, 3 escouades, 6 opérations (dont ce soir), missions, départ collectif.`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => void db.$disconnect());
