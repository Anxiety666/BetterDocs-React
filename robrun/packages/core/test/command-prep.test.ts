import { beforeEach, describe, expect, it } from 'vitest';
import {
  createEvent,
  myPreparation,
  personalReadiness,
  respondToEvent,
  savePlan,
  setGear,
  setRoster,
  teamReadiness,
  tickChecklist,
  type PermissionKey,
} from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';
import { GUILD_ID } from '../../../test-support/fake-discord';

const prisma = testPrisma();
const P = (...p: PermissionKey[]) => new Set<PermissionKey>(p);
const MEMBER = P('events.view', 'events.respond');
const LEAD = P('events.view', 'events.respond', 'events.create', 'events.update');
const NOW = new Date();
const day = 86_400_000;

async function mkUser(n: number) {
  return prisma.user.create({ data: { discordId: `84000000000000${String(n).padStart(4, '0')}`, username: `p${n}`, inGuild: true } });
}
const actorOf = (u: { discordId: string; username: string }) => ({ discordId: u.discordId, username: u.username });
const pv = (u: { id: string; discordId: string }, permissions: Set<PermissionKey>) => ({
  userId: u.id,
  discordId: u.discordId,
  roleIds: [],
  permissions,
});
const who = (u: { id: string; discordId: string; username: string }, permissions: Set<PermissionKey>) => ({
  userId: u.id,
  discordId: u.discordId,
  username: u.username,
  permissions,
});

async function mkEvent(lead: { discordId: string; username: string }, startsInDays: number, title = 'Convoi') {
  const r = await createEvent(
    prisma,
    { discordId: lead.discordId, username: lead.username },
    {
      title,
      description: '',
      objective: '',
      startsAt: new Date(NOW.getTime() + startsInDays * day),
      durationMinutes: 90,
      capacity: null,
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

describe('personalReadiness', () => {
  it('moyenne des cases personnelles et de l’équipement déclaré ; null si rien de mesurable', () => {
    expect(personalReadiness([], [])).toEqual({ score: null, state: 'unknown' });
    expect(personalReadiness([{ done: true }, { done: false }], [{ needed: 2, declared: 2 }])).toMatchObject({
      score: 75,
      state: 'partial',
    });
    expect(personalReadiness([{ done: true }], [{ needed: 1, declared: 9 }])).toMatchObject({ score: 100, state: 'ready' });
  });
});

describe('Ma préparation', () => {
  it('montre la prochaine opération du membre, son équipement manquant, ses cases et son responsable', async () => {
    const lead = await mkUser(1);
    const me = await mkUser(2);
    const asset = await prisma.gameAsset.create({
      data: { slug: 'prep-rifle', nameEn: 'Rifle', nameFr: 'Fusil', category: 'weapon', variantRank: 0 } as never,
    });
    const id = await mkEvent(lead, 2);
    const saved = await savePlan(
      prisma,
      actorOf(lead),
      LEAD,
      id,
      {
        kind: 'heist',
        briefing: 'Rendez-vous au point de départ',
        objectives: [{ label: 'Vider le coffre', isMain: true }],
        checklist: [{ scope: 'PERSONAL', label: 'Vérifier mon sac' }],
        loadout: [{ assetId: asset.id, label: 'Fusil', quantity: 2, perMember: true }],
      },
      null,
    );
    expect(saved.ok).toBe(true);
    await respondToEvent(
      prisma,
      { discordId: me.discordId, username: me.username, roleIds: [], permissions: MEMBER },
      id,
      'PRESENT',
      NOW,
      GUILD_ID,
    );

    const before = await myPreparation(prisma, pv(me, MEMBER), NOW);
    expect(before?.next).toMatchObject({ eventId: id, registered: true, myResponse: 'PRESENT', mainObjective: 'Vider le coffre' });
    expect(before?.next?.needs[0]).toMatchObject({ needed: 2, declared: 0, missing: 2 });
    expect(before?.next?.leaderName).toBe('p1');
    expect(before?.next?.readiness.score).toBe(0);

    await setGear(prisma, who(me, MEMBER), [{ assetId: asset.id, quantity: 2 }]);
    const item = before!.next!.personalChecklist[0]!;
    await tickChecklist(prisma, pv(me, MEMBER), id, item.id, true, NOW);
    const after = await myPreparation(prisma, pv(me, MEMBER), NOW);
    expect(after?.next?.needs[0]).toMatchObject({ missing: 0, declared: 2 });
    expect(after?.next?.readiness).toMatchObject({ score: 100, state: 'ready' });
    expect(after?.gear).toEqual([{ assetId: asset.id, label: 'Fusil', quantity: 2 }]);
  });

  it('refuse sans events.view et ne montre jamais un brouillon ni une opération annulée à un membre', async () => {
    const lead = await mkUser(1);
    const me = await mkUser(2);
    expect(await myPreparation(prisma, pv(me, P()), NOW)).toBeNull();
    const id = await mkEvent(lead, 1, 'Secret');
    await savePlan(prisma, actorOf(lead), LEAD, id, { kind: 'other' }, null);
    await prisma.operationPlan.update({ where: { eventId: id }, data: { lifecycle: 'DRAFT' } });
    expect((await myPreparation(prisma, pv(me, MEMBER), NOW))?.next).toBeNull();
    expect((await myPreparation(prisma, pv(lead, LEAD), NOW))?.next).toBeNull(); // un brouillon n'est « à préparer » pour personne
    await prisma.operationPlan.update({ where: { eventId: id }, data: { lifecycle: 'PLANNED' } });
    expect((await myPreparation(prisma, pv(lead, LEAD), NOW))?.next?.eventId).toBe(id);
    await prisma.operationPlan.update({ where: { eventId: id }, data: { lifecycle: 'CANCELLED' } });
    expect((await myPreparation(prisma, pv(lead, LEAD), NOW))?.next).toBeNull();
  });
});

describe('Synthèse collective du responsable', () => {
  it('liste les besoins non couverts, incertains, conflits et missions sans responsable ; 404 pour un simple membre', async () => {
    const lead = await mkUser(1);
    const a = await mkUser(2);
    const b = await mkUser(3);
    const asset = await prisma.gameAsset.create({
      data: { slug: 'prep-kit', nameEn: 'Kit', nameFr: 'Kit', category: 'tool', variantRank: 0 } as never,
    });
    const id = await mkEvent(lead, 3, 'Opération A');
    const other = await mkEvent(lead, 3, 'Opération B');
    await savePlan(
      prisma,
      actorOf(lead),
      LEAD,
      id,
      {
        kind: 'heist',
        minParticipants: 3,
        objectives: [{ label: 'But', isMain: true }],
        loadout: [{ assetId: asset.id, label: 'Kit', quantity: 1, perMember: true }],
      },
      null,
    );
    const act = (u: { discordId: string; username: string }) => ({
      discordId: u.discordId,
      username: u.username,
      roleIds: [],
      permissions: MEMBER,
    });
    await respondToEvent(prisma, act(a), id, 'PRESENT', NOW, GUILD_ID);
    await respondToEvent(prisma, act(b), id, 'MAYBE', NOW, GUILD_ID);
    await respondToEvent(prisma, act(a), other, 'PRESENT', NOW, GUILD_ID);
    await setRoster(prisma, actorOf(lead), LEAD, id, [{ userId: a.id, slot: 'PRIMARY' }]);
    await prisma.mission.create({ data: { title: 'Repérer', eventId: id, createdBy: lead.discordId } });

    const t = await teamReadiness(prisma, pv(lead, LEAD), id);
    expect(t).not.toBeNull();
    const codes = t!.issues.map((i) => i.code);
    expect(codes).toEqual(
      expect.arrayContaining(['no_leader', 'under_staffed', 'uncertain', 'needs_missing', 'not_ready', 'no_owner_mission', 'conflict']),
    );
    expect(t!.conflicts[0]).toMatchObject({ otherEventId: other });
    expect(t!.uncoveredNeeds[0]).toMatchObject({ label: 'Kit', missing: 1 });
    expect(t!.issues.every((i) => i.action.href.startsWith('/'))).toBe(true);
    expect(JSON.stringify(t)).not.toMatch(/budget|financ/i);
    expect(await teamReadiness(prisma, pv(a, MEMBER), id)).toBeNull();
  });
});

describe('revue de sécurité 13.4 : correctifs', () => {
  it('une opération non ouverte (brouillon, planifiée) refuse les réponses ; ouverte, elles passent', async () => {
    const lead = await mkUser(901);
    const m = await mkUser(902);
    const id = await mkEvent(lead, 2);
    await savePlan(prisma, actorOf(lead), LEAD, id, { kind: 'transport' }, null);
    await prisma.operationPlan.update({ where: { eventId: id }, data: { lifecycle: 'PLANNED' } });
    const ask = () => respondToEvent(prisma, { ...actorOf(m), roleIds: [], permissions: MEMBER }, id, 'PRESENT', NOW, GUILD_ID);
    expect(await ask()).toMatchObject({ ok: false, code: 'not_open' });
    await prisma.operationPlan.update({ where: { eventId: id }, data: { lifecycle: 'REGISTRATION' } });
    expect((await ask()).ok).toBe(true);
  });
  it('hors gestionnaires, la quantité d’équipement déclarée par un titulaire n’est jamais révélée', async () => {
    const lead = await mkUser(911);
    const m = await mkUser(912);
    const asset = await prisma.gameAsset.create({
      data: { slug: 'rev-fusil', source: 'demo', nameEn: 'Fusil', nameFr: 'Fusil', category: 'weapon' },
    });
    const id = await mkEvent(lead, 2);
    await savePlan(
      prisma,
      actorOf(lead),
      LEAD,
      id,
      { kind: 'transport', loadout: [{ assetId: asset.id, label: 'Fusil', quantity: 3, perMember: false, alternative: null }] },
      null,
    );
    await respondToEvent(prisma, { ...actorOf(m), roleIds: [], permissions: MEMBER }, id, 'PRESENT', NOW, GUILD_ID);
    await setRoster(prisma, actorOf(lead), LEAD, id, [{ userId: m.id, slot: 'PRIMARY' }]);
    await setGear(prisma, who(m, MEMBER), [{ assetId: asset.id, quantity: 2 }]);
    const { getPlanView } = await import('../src');
    const mine = await getPlanView(prisma, pv(m, MEMBER), id);
    expect(mine?.needs[0]).toMatchObject({ available: 0, missing: 3 }); // « non couvert », pas « il en déclare 2 »
    const boss = await getPlanView(prisma, pv(lead, LEAD), id);
    expect(boss?.needs[0]).toMatchObject({ available: 2, missing: 1 });
  });
});
