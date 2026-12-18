import { beforeEach, describe, expect, it } from 'vitest';
import {
  calendarItems,
  commandOverview,
  createEvent,
  createSeries,
  exportIcs,
  planDeparture,
  respondToEvent,
  savePlan,
  slotConflicts,
  wipePrep,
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
const ROLE = '710000000000000101';

async function mkUser(n: number, roleIds: string[] = []) {
  return prisma.user.create({
    data: { discordId: `84000000000000${String(n).padStart(4, '0')}`, username: `m${n}`, inGuild: true, roleIds },
  });
}
const pv = (u: { id: string; discordId: string; roleIds?: string[] }, permissions: Set<PermissionKey>) => ({
  userId: u.id,
  discordId: u.discordId,
  roleIds: u.roleIds ?? [],
  permissions,
});
const actorOf = (u: { discordId: string; username: string }) => ({ discordId: u.discordId, username: u.username });
async function mkEvent(
  lead: { discordId: string; username: string },
  startsInDays: number,
  extra: { roleIds?: string[]; hours?: number; title?: string } = {},
) {
  const r = await createEvent(
    prisma,
    actorOf(lead),
    {
      title: extra.title ?? 'Sortie',
      description: '',
      objective: '',
      startsAt: new Date(NOW.getTime() + startsInDays * day),
      durationMinutes: (extra.hours ?? 1.5) * 60,
      capacity: null,
      roleIds: extra.roleIds ?? [],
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

describe('calendrier et conflits', () => {
  it('une opération ciblée par rôle est invisible (et sans effet sur les conflits) pour un membre sans ce rôle', async () => {
    const lead = await mkUser(1);
    const m = await mkUser(2);
    const open = await mkEvent(lead, 2, { title: 'Ouverte' });
    const secret = await mkEvent(lead, 2, { title: 'Réservée', roleIds: [ROLE] });
    const items = await calendarItems(prisma, pv(m, MEMBER), new Date(NOW.getTime() + day), new Date(NOW.getTime() + 4 * day));
    expect(items.map((i) => i.id)).toEqual([open]);
    expect(items[0]?.overlaps).toEqual([]);
    const lead2 = await calendarItems(prisma, pv(lead, LEAD), new Date(NOW.getTime() + day), new Date(NOW.getTime() + 4 * day));
    expect(lead2.find((i) => i.id === open)?.overlaps).toEqual([secret]);
    expect(
      await slotConflicts(prisma, pv(m, MEMBER), new Date(NOW.getTime() + 2 * day), new Date(NOW.getTime() + 2 * day + 3_600_000)),
    ).toHaveLength(1);
  });

  it('détecte les conflits entre MES inscriptions', async () => {
    const lead = await mkUser(1);
    const m = await mkUser(2);
    const a = await mkEvent(lead, 2, { title: 'A' });
    const b = await mkEvent(lead, 2, { title: 'B' });
    for (const id of [a, b])
      await respondToEvent(prisma, { ...actorOf(m), roleIds: [], permissions: MEMBER }, id, 'PRESENT', NOW, GUILD_ID);
    const items = await calendarItems(prisma, pv(m, MEMBER), NOW, new Date(NOW.getTime() + 5 * day));
    expect(items.find((i) => i.id === a)?.myConflicts).toEqual([b]);
  });

  it('ICS : opérations visibles, aucune annulée', async () => {
    const lead = await mkUser(1);
    const m = await mkUser(2);
    await mkEvent(lead, 2, { title: 'Visible' });
    await mkEvent(lead, 2, { title: 'Secrète', roleIds: [ROLE] });
    const ics = await exportIcs(prisma, pv(m, MEMBER), NOW, new Date(NOW.getTime() + 5 * day), NOW);
    expect(ics).toContain('SUMMARY:Visible');
    expect(ics).not.toContain('Secrète');
  });
});

describe('série récurrente', () => {
  it('crée de vraies opérations indépendantes, plan copié, droits requis', async () => {
    const lead = await mkUser(1);
    const id = await mkEvent(lead, 2);
    await savePlan(
      prisma,
      actorOf(lead),
      LEAD,
      id,
      { kind: 'training', objectives: [{ label: 'Objectif', isMain: true }], checklist: [{ scope: 'TEAM', label: 'Case' }] },
      null,
    );
    const r = await createSeries(prisma, actorOf(lead), LEAD, id, 'WEEKLY', 3, NOW, GUILD_ID);
    if (!r.ok) throw new Error(JSON.stringify(r));
    expect(r.created).toHaveLength(3);
    const plans = await prisma.operationPlan.findMany({ where: { recurrenceGroupId: id } });
    expect(plans).toHaveLength(4);
    expect(await prisma.operationObjective.count({ where: { eventId: r.created[0]!.id } })).toBe(1);
    expect(await createSeries(prisma, actorOf(lead), MEMBERS_ONLY(), id, 'WEEKLY', 2, NOW, GUILD_ID)).toMatchObject({
      ok: false,
      code: 'forbidden',
    });
    expect(await createSeries(prisma, actorOf(lead), LEAD, id, 'WEEKLY', 99, NOW, GUILD_ID)).toMatchObject({ ok: false, code: 'too_many' });
  });
});
const MEMBERS_ONLY = () => MEMBER;

describe('centre de commandement', () => {
  it('décisions réservées aux responsables, agrégats seulement', async () => {
    const lead = await mkUser(1);
    const m = await mkUser(2);
    const id = await mkEvent(lead, 1);
    await savePlan(prisma, actorOf(lead), LEAD, id, { kind: 'heist', minParticipants: 3 }, null);
    const mine = await commandOverview(prisma, pv(m, MEMBER), NOW);
    expect(mine.decisions).toEqual([]);
    expect(mine.declaredMembers).toBeNull();
    const boss = await commandOverview(prisma, pv(lead, LEAD), NOW);
    expect(boss.decisions.map((d) => d.code)).toEqual(expect.arrayContaining(['no_leader', 'under_staffed']));
    expect(boss.operations[0]?.readiness).not.toBeNull();
  });
});

describe('préparation du Wipe', () => {
  it('réutilise le départ collectif, n’invente aucune date, ne touche à aucune finance', async () => {
    const lead = await mkUser(1);
    expect((await wipePrep(prisma, pv(lead, LEAD), NOW)).next).toBeNull();
    const before = await prisma.gameSession.count();
    const DEP = P('events.view', 'events.respond', 'events.create', 'events.update', 'departures.plan');
    const r = await planDeparture(
      prisma,
      actorOf(lead),
      { startsAt: new Date(NOW.getTime() + 3 * day), region: 'EU', serverName: null, message: '', mentionRoleId: null },
      NOW,
      { perms: DEP, guildId: GUILD_ID },
    );
    if (!r.ok) throw new Error(r.code);
    const prep = await wipePrep(prisma, pv(lead, LEAD), NOW);
    expect(prep.next?.eventId).toBe(r.departure.eventId);
    expect(prep.next?.serverName).toBeNull();
    expect(await prisma.gameSession.count()).toBe(before);
  });
});
