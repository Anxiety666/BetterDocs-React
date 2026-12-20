import { beforeEach, describe, expect, it } from 'vitest';
import {
  addAvailability,
  addMissionComment,
  bestSlots,
  createEvent,
  createMission,
  getPlanView,
  listMissions,
  listSquads,
  myAvailability,
  respondToEvent,
  saveDebrief,
  savePlan,
  saveSquad,
  setGear,
  setLifecycle,
  setRoster,
  teamAvailability,
  tickChecklist,
  updateMission,
  type PermissionKey,
} from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';
import { GUILD_ID } from '../../../test-support/fake-discord';

const prisma = testPrisma();
const P = (...p: PermissionKey[]) => new Set<PermissionKey>(p);
const MEMBER = P('events.view', 'events.respond');
const LEAD = P('events.view', 'events.respond', 'events.create', 'events.update');
const LEAD_FIN = P('events.view', 'events.respond', 'events.create', 'events.update', 'contributions.view');
const NOW = new Date();
const day = 86_400_000;

async function mkUser(n: number) {
  return prisma.user.create({ data: { discordId: `83000000000000${String(n).padStart(4, '0')}`, username: `m${n}`, inGuild: true } });
}
const who = (u: { id: string; discordId: string; username: string }, permissions: Set<PermissionKey>) => ({
  userId: u.id,
  discordId: u.discordId,
  username: u.username,
  permissions,
});
const actorOf = (u: { discordId: string; username: string }) => ({ discordId: u.discordId, username: u.username });
const pv = (u: { id: string; discordId: string }, permissions: Set<PermissionKey>) => ({
  userId: u.id,
  discordId: u.discordId,
  roleIds: [],
  permissions,
});

async function mkEvent(lead: { discordId: string; username: string }, startsInDays = 2, capacity: number | null = null) {
  const r = await createEvent(
    prisma,
    actorOf(lead),
    {
      title: 'Braquage',
      description: '',
      objective: '',
      startsAt: new Date(NOW.getTime() + startsInDays * day),
      durationMinutes: 90,
      capacity,
      roleIds: [],
      reminderOffsets: [],
    },
    NOW,
    { perms: LEAD, guildId: GUILD_ID },
  );
  if (!r.ok) throw new Error('event');
  return r.event.id;
}

beforeEach(async () => {
  await resetDb();
});

describe('plan d’opération', () => {
  it('cycle de vie : transitions autorisées seulement, DONE exige le début', async () => {
    const lead = await mkUser(1);
    const id = await mkEvent(lead);
    expect((await savePlan(prisma, actorOf(lead), LEAD, id, { kind: 'heist' }, null)).ok).toBe(true);
    // une opération déjà ouverte aux réponses le reste quand on lui ajoute un plan (jamais fermée en silence)
    expect((await prisma.operationPlan.findUniqueOrThrow({ where: { eventId: id } })).lifecycle).toBe('REGISTRATION');
    await prisma.operationPlan.update({ where: { eventId: id }, data: { lifecycle: 'PLANNED' } });
    expect((await setLifecycle(prisma, actorOf(lead), LEAD, id, 'REGISTRATION', NOW)).ok).toBe(true);
    const bad = await setLifecycle(prisma, actorOf(lead), LEAD, id, 'DONE', NOW);
    expect(bad).toMatchObject({ ok: false, code: 'bad_state' });
    expect(await setLifecycle(prisma, actorOf(lead), LEAD, id, 'CANCELLED', NOW)).toMatchObject({ ok: false });
    expect((await setLifecycle(prisma, actorOf(lead), LEAD, id, 'READY', NOW)).ok).toBe(true);
    expect(await setLifecycle(prisma, actorOf(lead), LEAD, id, 'IN_PROGRESS', NOW)).toMatchObject({ ok: false, code: 'not_started' });
  });

  it('un membre sans droit de gestion ne modifie pas le plan (404, jamais 403)', async () => {
    const lead = await mkUser(1);
    const m = await mkUser(2);
    const id = await mkEvent(lead);
    expect(await savePlan(prisma, actorOf(m), MEMBER, id, { kind: 'heist' }, null)).toMatchObject({ ok: false, code: 'not_found' });
  });

  it('concurrence optimiste sur la version du plan', async () => {
    const lead = await mkUser(1);
    const id = await mkEvent(lead);
    const a = await savePlan(prisma, actorOf(lead), LEAD, id, { briefing: 'v1' }, null);
    if (!a.ok) throw new Error('a');
    expect((await savePlan(prisma, actorOf(lead), LEAD, id, { briefing: 'v2' }, a.version)).ok).toBe(true);
    expect(await savePlan(prisma, actorOf(lead), LEAD, id, { briefing: 'v3' }, a.version)).toMatchObject({ ok: false, code: 'conflict' });
  });

  it('inscription ≠ participation validée ≠ présence réelle ; aucune expérience pour une simple inscription', async () => {
    const lead = await mkUser(1);
    const m1 = await mkUser(2);
    const m2 = await mkUser(3);
    const id = await mkEvent(lead, 2, 1);
    await savePlan(prisma, actorOf(lead), LEAD, id, { kind: 'heist', minParticipants: 1 }, null);
    await respondToEvent(prisma, { ...actorOf(m1), roleIds: [], permissions: MEMBER }, id, 'PRESENT', NOW, GUILD_ID);
    // m2 n'est pas inscrit : ne peut pas être retenu.
    const refused = await setRoster(prisma, actorOf(lead), LEAD, id, [{ userId: m2.id, slot: 'PRIMARY' }]);
    expect(refused).toMatchObject({ ok: false, code: 'invalid' });
    expect((await setRoster(prisma, actorOf(lead), LEAD, id, [{ userId: m1.id, slot: 'PRIMARY' }])).ok).toBe(true);
    const view = await getPlanView(prisma, pv(lead, LEAD), id);
    expect(view?.roster).toHaveLength(1);
    expect(view?.roster[0]?.attended).toBeNull(); // pas de présence tant qu'elle n'est pas marquée
    expect(await prisma.xpEvent.count()).toBe(0);
  });

  it('cases personnelles : chacun la sienne ; cases d’équipe : responsables seulement', async () => {
    const lead = await mkUser(1);
    const m = await mkUser(2);
    const id = await mkEvent(lead);
    await savePlan(
      prisma,
      actorOf(lead),
      LEAD,
      id,
      {
        checklist: [
          { scope: 'PERSONAL', label: 'Équipement vérifié' },
          { scope: 'TEAM', label: 'Cible choisie' },
        ],
      },
      null,
    );
    const items = await prisma.operationChecklistItem.findMany({ where: { eventId: id } });
    const personal = items.find((i) => i.scope === 'PERSONAL')!;
    const team = items.find((i) => i.scope === 'TEAM')!;
    expect((await tickChecklist(prisma, pv(m, MEMBER), id, personal.id, true, NOW)).ok).toBe(true);
    expect(await tickChecklist(prisma, pv(m, MEMBER), id, team.id, true, NOW)).toMatchObject({ ok: false, code: 'not_found' });
    expect((await getPlanView(prisma, pv(lead, LEAD), id))?.checklist.find((c) => c.id === personal.id)?.done).toBe(false); // celle de m, pas celle du chef
    expect((await getPlanView(prisma, pv(m, MEMBER), id))?.checklist.find((c) => c.id === personal.id)?.done).toBe(true);
  });

  it('équipement : besoin par membre, équipement déclaré, objet inconnu refusé', async () => {
    const lead = await mkUser(1);
    const m = await mkUser(2);
    const id = await mkEvent(lead);
    const asset = await prisma.gameAsset.create({
      data: { slug: 'objet-a', nameEn: 'Item A', category: 'weapon', source: 'test' } as never,
    });
    await savePlan(
      prisma,
      actorOf(lead),
      LEAD,
      id,
      { loadout: [{ assetId: asset.id, label: 'Objet A', quantity: 2, perMember: true }] },
      null,
    );
    expect(
      await savePlan(prisma, actorOf(lead), LEAD, id, { loadout: [{ assetId: 'inconnu', label: 'x', quantity: 1, perMember: true }] }, 1),
    ).toMatchObject({ ok: false, code: 'invalid' });
    await respondToEvent(prisma, { ...actorOf(m), roleIds: [], permissions: MEMBER }, id, 'PRESENT', NOW, GUILD_ID);
    await setRoster(prisma, actorOf(lead), LEAD, id, [{ userId: m.id, slot: 'PRIMARY' }]);
    expect((await setGear(prisma, who(m, MEMBER), [{ assetId: asset.id, quantity: 1 }])).ok).toBe(true);
    const view = await getPlanView(prisma, pv(lead, LEAD), id);
    expect(view?.needs[0]).toMatchObject({ needed: 2, available: 1, missing: 1 });
    expect(await setGear(prisma, who(m, MEMBER), [{ assetId: 'inconnu', quantity: 1 }])).toMatchObject({ ok: false });
  });

  it('débriefing : note financière réservée à contributions.view, après le début', async () => {
    const lead = await mkUser(1);
    const id = await mkEvent(lead, -0.01); // vient de commencer
    await prisma.clanEvent.update({ where: { id }, data: { endsAt: new Date(NOW.getTime() + day) } });
    await savePlan(prisma, actorOf(lead), LEAD, id, { kind: 'heist' }, null);
    expect((await saveDebrief(prisma, actorOf(lead), LEAD, id, { lessons: 'Mieux se coordonner', financialNote: 'secret' }, NOW)).ok).toBe(
      true,
    );
    const plain = await getPlanView(prisma, pv(lead, LEAD), id);
    expect(plain?.debrief?.financialNote).toBeNull();
    expect((await prisma.operationDebrief.findUnique({ where: { eventId: id } }))?.financialNote).toBe('');
    expect((await saveDebrief(prisma, actorOf(lead), LEAD_FIN, id, { financialNote: 'résultat' }, NOW)).ok).toBe(true);
    expect((await getPlanView(prisma, pv(lead, LEAD_FIN), id))?.debrief?.financialNote).toBe('résultat');
    const future = await mkEvent(lead, 3);
    await savePlan(prisma, actorOf(lead), LEAD, future, { kind: 'heist' }, null);
    expect(await saveDebrief(prisma, actorOf(lead), LEAD, future, { lessons: 'x' }, NOW)).toMatchObject({ ok: false, code: 'not_started' });
  });

  it('budget estimé : écriture ET lecture réservées à contributions.view', async () => {
    const lead = await mkUser(1);
    const id = await mkEvent(lead);
    // Sans le droit financier, renseigner le budget est refusé (le reste du plan reste modifiable).
    expect(await savePlan(prisma, actorOf(lead), LEAD, id, { budgetEstimate: '125000' }, null)).toMatchObject({
      ok: false,
      code: 'forbidden',
    });
    expect((await savePlan(prisma, actorOf(lead), LEAD, id, { difficulty: 'HARD' }, null)).ok).toBe(true);
    const v = (await prisma.operationPlan.findUniqueOrThrow({ where: { eventId: id } })).version;
    expect((await savePlan(prisma, actorOf(lead), LEAD_FIN, id, { budgetEstimate: '125000' }, v)).ok).toBe(true);
    expect((await getPlanView(prisma, pv(lead, LEAD), id))?.budgetEstimate).toBeNull();
    expect((await getPlanView(prisma, pv(lead, LEAD_FIN), id))?.budgetEstimate).toBe('125000');
  });
});

describe('disponibilités (déclaratives, privées)', () => {
  it('seulement pour soi, bornes validées', async () => {
    const m = await mkUser(2);
    expect((await addAvailability(prisma, who(m, MEMBER), { kind: 'WEEKLY', weekday: 5, startMinute: 1140, endMinute: 1320 })).ok).toBe(
      true,
    );
    expect(await addAvailability(prisma, who(m, MEMBER), { kind: 'WEEKLY', weekday: 9, startMinute: 0, endMinute: 60 })).toMatchObject({
      ok: false,
    });
    expect(
      await addAvailability(prisma, who(m, P('events.view')), { kind: 'WEEKLY', weekday: 1, startMinute: 0, endMinute: 60 }),
    ).toMatchObject({ ok: false, code: 'forbidden' });
    expect((await myAvailability(prisma, who(m, MEMBER))).slots).toHaveLength(1);
  });

  it('les responsables ne voient les noms que des membres qui acceptent d’être listés', async () => {
    const lead = await mkUser(1);
    const a = await mkUser(2);
    const b = await mkUser(3);
    for (const u of [a, b])
      await addAvailability(prisma, who(u, MEMBER), { kind: 'WEEKLY', weekday: 5, startMinute: 1140, endMinute: 1320 });
    await prisma.memberPreference.create({ data: { userId: a.id, listed: true } });
    const r = await teamAvailability(prisma, who(lead, LEAD));
    if (!r.ok) throw new Error('r');
    expect(r.data.declaredCount).toBe(2);
    expect(r.data.best[0]?.count).toBe(2);
    expect(r.data.best[0]?.names).toEqual(['m2']);
    expect(await teamAvailability(prisma, who(a, MEMBER))).toMatchObject({ ok: false, code: 'forbidden' });
  });

  it('meilleurs créneaux : fenêtre commune la plus fréquentée', () => {
    const s = bestSlots([
      { userId: 'a', weekday: 5, startMinute: 1140, endMinute: 1320 },
      { userId: 'b', weekday: 5, startMinute: 1200, endMinute: 1380 },
    ]);
    expect(s[0]).toMatchObject({ weekday: 5, startMinute: 1200, endMinute: 1320, count: 2 });
  });
});

describe('escouades : organisation sans pouvoir', () => {
  it('ne change ni permissions ni rôles Discord', async () => {
    const lead = await mkUser(1);
    const m = await mkUser(2);
    const before = await prisma.rolePermission.count();
    const roleIdsBefore = (await prisma.user.findUnique({ where: { id: m.id } }))!.roleIds;
    const r = await saveSquad(prisma, who(lead, LEAD), null, {
      name: 'Faucons',
      kind: 'PERMANENT',
      leaderUserId: m.id,
      memberUserIds: [{ userId: m.id, function: 'Chef de convoi' }],
    });
    expect(r.ok).toBe(true);
    expect(await prisma.rolePermission.count()).toBe(before);
    expect((await prisma.user.findUnique({ where: { id: m.id } }))!.roleIds).toEqual(roleIdsBefore);
    expect((await listSquads(prisma, who(m, MEMBER), NOW))[0]?.members[0]?.function).toBe('Chef de convoi');
    expect(await saveSquad(prisma, who(m, MEMBER), null, { name: 'Pirates', kind: 'TEMPORARY' })).toMatchObject({
      ok: false,
      code: 'forbidden',
    });
  });
  it('le chef doit être membre de l’escouade', async () => {
    const lead = await mkUser(1);
    const m = await mkUser(2);
    expect(
      await saveSquad(prisma, who(lead, LEAD), null, { name: 'Faucons', kind: 'TEMPORARY', leaderUserId: m.id, memberUserIds: [] }),
    ).toMatchObject({ ok: false, code: 'invalid' });
  });
  it('bannière d’escouade : clé du catalogue seulement, inchangée si absente, retour au défaut avec null', async () => {
    const lead = await mkUser(1);
    const m = await mkUser(2);
    const base = { name: 'Faucons', kind: 'PERMANENT' as const, leaderUserId: m.id, memberUserIds: [{ userId: m.id }] };
    expect(await saveSquad(prisma, who(lead, LEAD), null, { ...base, bannerKey: 'escouade-pirate' })).toMatchObject({
      ok: false,
      code: 'invalid',
    });
    expect(await saveSquad(prisma, who(lead, LEAD), null, { ...base, bannerKey: '../../etc/passwd' })).toMatchObject({ ok: false });
    const c = await saveSquad(prisma, who(lead, LEAD), null, { ...base, bannerKey: 'escouade-azur' });
    expect(c.ok).toBe(true);
    expect((await listSquads(prisma, who(m, MEMBER), NOW))[0]?.bannerKey).toBe('escouade-azur');
    const id = (await prisma.squad.findFirstOrThrow()).id;
    // clé absente = inchangée
    expect((await saveSquad(prisma, who(lead, LEAD), id, { ...base, name: 'Faucons 2' })).ok).toBe(true);
    expect((await listSquads(prisma, who(m, MEMBER), NOW))[0]?.bannerKey).toBe('escouade-azur');
    // null = bannière par défaut
    expect((await saveSquad(prisma, who(lead, LEAD), id, { ...base, bannerKey: null })).ok).toBe(true);
    expect((await listSquads(prisma, who(m, MEMBER), NOW))[0]?.bannerKey).toBeNull();
    // un membre sans droit d'écriture ne peut pas la changer
    expect(await saveSquad(prisma, who(m, MEMBER), id, { ...base, bannerKey: 'escouade-ambre' })).toMatchObject({
      ok: false,
      code: 'forbidden',
    });
  });
});

describe('missions', () => {
  it('historique, concurrence optimiste, droits de l’assigné, aucune XP', async () => {
    const lead = await mkUser(1);
    const m = await mkUser(2);
    const other = await mkUser(3);
    const c = await createMission(prisma, who(lead, LEAD), { title: 'Réunir le carburant', assigneeUserId: m.id, priority: 'HIGH' }, NOW);
    if (!c.ok) throw new Error('c');
    const list = await listMissions(prisma, who(lead, LEAD), NOW);
    expect(list[0]).toMatchObject({ status: 'ASSIGNED', version: 1 });
    // l'assigné change le statut, pas la priorité
    expect((await updateMission(prisma, who(m, MEMBER), c.id, 1, { status: 'IN_PROGRESS' }, NOW)).ok).toBe(true);
    expect(await updateMission(prisma, who(m, MEMBER), c.id, 2, { priority: 'LOW' }, NOW)).toMatchObject({ ok: false, code: 'forbidden' });
    // ancienne version = conflit
    expect(await updateMission(prisma, who(lead, LEAD), c.id, 1, { title: 'Autre' }, NOW)).toMatchObject({ ok: false, code: 'conflict' });
    // un tiers ne la voit pas
    expect(await updateMission(prisma, who(other, MEMBER), c.id, 2, { status: 'DONE' }, NOW)).toMatchObject({
      ok: false,
      code: 'not_found',
    });
    expect(await listMissions(prisma, who(other, MEMBER), NOW)).toHaveLength(0);
    // bloquée : raison obligatoire
    expect(await updateMission(prisma, who(m, MEMBER), c.id, 2, { status: 'BLOCKED' }, NOW)).toMatchObject({ ok: false, code: 'invalid' });
    expect((await updateMission(prisma, who(m, MEMBER), c.id, 2, { status: 'DONE' }, NOW)).ok).toBe(true);
    expect((await addMissionComment(prisma, who(m, MEMBER), c.id, 'Fait', NOW)).ok).toBe(true);
    const history = await prisma.missionHistory.findMany({ where: { missionId: c.id }, orderBy: { at: 'asc' } });
    expect(history.map((h) => h.action)).toEqual(['created', 'status:ASSIGNED->IN_PROGRESS', 'status:IN_PROGRESS->DONE']);
    expect(await prisma.xpEvent.count()).toBe(0);
  });
  it('l’historique est en ajout seul (base)', async () => {
    const lead = await mkUser(1);
    const c = await createMission(prisma, who(lead, LEAD), { title: 'Mission test' }, NOW);
    if (!c.ok) throw new Error('c');
    await expect(prisma.missionHistory.updateMany({ where: { missionId: c.id }, data: { action: 'x' } })).rejects.toThrow();
    await expect(prisma.missionHistory.deleteMany({ where: { missionId: c.id } })).rejects.toThrow();
  });
});
