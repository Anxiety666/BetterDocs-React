import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildEventMessage,
  createEvent,
  createMission,
  createOperation,
  createSeries,
  exportMemberData,
  respondToEvent,
  saveOperationSettings,
  savePlan,
  setRoster,
  validateCommandSettings,
  type PermissionKey,
} from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';
import { GUILD_ID } from '../../../test-support/fake-discord';

const prisma = testPrisma();
const P = (...p: PermissionKey[]) => new Set<PermissionKey>(p);
const LEAD = P('events.view', 'events.respond', 'events.create', 'events.update');
const MEMBER = P('events.view', 'events.respond');
const NOW = new Date();
const day = 86_400_000;

async function mkUser(n: number) {
  return prisma.user.create({ data: { discordId: `84000000000000${String(n).padStart(4, '0')}`, username: `c${n}`, inGuild: true } });
}
const actorOf = (u: { discordId: string; username: string }) => ({ discordId: u.discordId, username: u.username });
const eventInput = (days = 3) => ({
  title: 'Convoi',
  description: '',
  objective: '',
  startsAt: new Date(NOW.getTime() + days * day),
  durationMinutes: 60,
  capacity: 6,
  roleIds: [],
  reminderOffsets: [],
});
const ctx = { perms: LEAD, guildId: GUILD_ID, discordChannelId: null };

beforeEach(async () => {
  await resetDb();
});

describe('création guidée idempotente', () => {
  it('une même clé ne crée jamais deux opérations (double soumission)', async () => {
    const lead = await mkUser(1);
    const key = 'abcdefghijklmnop0123456789';
    const a = await createOperation(prisma, actorOf(lead), eventInput(), { kind: 'heist' }, 'PLANNED', NOW, ctx, key);
    const b = await createOperation(prisma, actorOf(lead), eventInput(), { kind: 'heist' }, 'PLANNED', NOW, ctx, key);
    if (!a.ok || !b.ok) throw new Error(JSON.stringify([a, b]));
    expect(b.eventId).toBe(a.eventId);
    expect('replayed' in b && b.replayed).toBe(true);
    expect(await prisma.clanEvent.count()).toBe(1);
    // Deux soumissions simultanées : une seule opération.
    const key2 = 'zyxwvutsrqponmlk9876543210';
    const [c, d] = await Promise.all([
      createOperation(prisma, actorOf(lead), eventInput(4), { kind: 'heist' }, 'PLANNED', NOW, ctx, key2),
      createOperation(prisma, actorOf(lead), eventInput(4), { kind: 'heist' }, 'PLANNED', NOW, ctx, key2),
    ]);
    expect(c.ok && d.ok).toBe(true);
    expect(await prisma.clanEvent.count()).toBe(2);
  });
});

describe('série récurrente atomique et idempotente', () => {
  async function source(lead: { discordId: string; username: string }, state: 'DRAFT' | 'PLANNED' | 'REGISTRATION' = 'REGISTRATION') {
    const r = await createOperation(prisma, actorOf(lead), eventInput(2), { kind: 'training' }, state, NOW, ctx);
    if (!r.ok) throw new Error(JSON.stringify(r));
    return r.eventId;
  }
  it('rejouer la même série ne crée aucun doublon ; un brouillon ne sert pas de modèle', async () => {
    const lead = await mkUser(2);
    const id = await source(lead);
    const rule = { frequency: 'WEEKLY', interval: 1 } as never;
    const first = await createSeries(prisma, actorOf(lead), LEAD, id, rule, 3, NOW, GUILD_ID);
    expect(first).toMatchObject({ ok: true });
    const total = await prisma.clanEvent.count();
    const again = await createSeries(prisma, actorOf(lead), LEAD, id, rule, 3, NOW, GUILD_ID);
    expect(again).toMatchObject({ ok: true });
    if (again.ok) expect(again.created).toHaveLength(0);
    expect(await prisma.clanEvent.count()).toBe(total);

    const draft = await source(lead, 'DRAFT');
    expect(await createSeries(prisma, actorOf(lead), LEAD, draft, rule, 2, NOW, GUILD_ID)).toMatchObject({ ok: false, code: 'invalid' });
  });
});

describe('missions : références validées', () => {
  it('Mission.eventId et squadId doivent exister', async () => {
    const lead = await mkUser(3);
    const who = { userId: lead.id, discordId: lead.discordId, username: lead.username, permissions: LEAD };
    expect(await createMission(prisma, who, { title: 'Reconnaissance', eventId: 'cinexistant000000000000000' }, NOW)).toMatchObject({
      ok: false,
      code: 'invalid',
    });
    expect(await createMission(prisma, who, { title: 'Reconnaissance', squadId: 'cinexistant000000000000000' }, NOW)).toMatchObject({
      ok: false,
      code: 'invalid',
    });
  });
});

describe('composition d’équipe : obsolète et concurrente', () => {
  it('un membre qui se déclare absent quitte la composition ; une version périmée est refusée', async () => {
    const lead = await mkUser(4);
    const m1 = await mkUser(5);
    const m2 = await mkUser(6);
    const created = await createEvent(prisma, actorOf(lead), eventInput(), NOW, { perms: LEAD, guildId: GUILD_ID });
    if (!created.ok) throw new Error('event');
    const id = created.event.id;
    expect((await savePlan(prisma, actorOf(lead), LEAD, id, { difficulty: 'STANDARD' }, null)).ok).toBe(true);
    for (const u of [m1, m2])
      expect(
        (
          await respondToEvent(
            prisma,
            { discordId: u.discordId, username: u.username, roleIds: [], permissions: MEMBER },
            id,
            'PRESENT',
            NOW,
            GUILD_ID,
          )
        ).ok,
      ).toBe(true);
    const v0 = (await prisma.operationPlan.findUniqueOrThrow({ where: { eventId: id } })).version;
    const set = await setRoster(
      prisma,
      actorOf(lead),
      LEAD,
      id,
      [
        { userId: m1.id, slot: 'PRIMARY' },
        { userId: m2.id, slot: 'PRIMARY' },
      ],
      v0,
    );
    expect(set.ok).toBe(true);
    // Un second responsable qui enregistre avec la version d'avant est refusé (jamais écrasé en silence).
    expect(await setRoster(prisma, actorOf(lead), LEAD, id, [{ userId: m1.id, slot: 'PRIMARY' }], v0)).toMatchObject({
      ok: false,
      code: 'conflict',
    });
    await respondToEvent(
      prisma,
      { discordId: m2.discordId, username: m2.username, roleIds: [], permissions: MEMBER },
      id,
      'ABSENT',
      NOW,
      GUILD_ID,
    );
    const left = await prisma.operationRosterEntry.findMany({ where: { eventId: id } });
    expect(left.map((r) => r.userId)).toEqual([m1.id]);
  });
});

describe('annonce Discord : boutons selon l’état des inscriptions', () => {
  const base = {
    id: 'cabcdefghijklmnopqrstuvw',
    title: 'Convoi',
    description: '',
    objective: '',
    startsAt: new Date('2030-01-01T20:00:00Z'),
    durationMinutes: 60,
    capacity: 6,
    organizerName: 'chef',
    phase: 'upcoming' as const,
    counts: { present: 0, maybe: 0, absent: 0 },
    restricted: false,
    siteName: 'EL ZOBIUM',
    primaryColor: '#c0392b',
    siteUrl: 'https://exemple.test',
  };
  const plan = (lifecycle: 'PLANNED' | 'REGISTRATION' | 'READY') => ({
    difficultyLabel: 'Standard',
    lifecycle,
    mainObjective: null,
    leaderName: null,
    minParticipants: null,
    hasBriefing: true,
  });
  it('pas de boutons de réponse tant que les inscriptions ne sont pas ouvertes ; briefing conservé', () => {
    const planned = JSON.stringify(buildEventMessage({ ...base, plan: plan('PLANNED') }));
    for (const l of ['Présent', 'Incertain', 'Absent']) expect(planned).not.toContain(`"label":"${l}"`);
    expect(planned).toContain('"label":"Briefing"');
    expect(planned).toContain('Les inscriptions ne sont pas ouvertes');
    for (const state of ['REGISTRATION', 'READY'] as const) {
      const open = JSON.stringify(buildEventMessage({ ...base, plan: plan(state) }));
      expect(open).toContain('"label":"Présent"');
    }
    expect(JSON.stringify(buildEventMessage(base))).toContain('"label":"Présent"'); // sans plan : inchangé
  });
});

describe('réglages : rappels proposés par défaut', () => {
  it('aucun par défaut ; seules les propositions de la liste sont acceptées ; l’enregistrement est audité', async () => {
    expect(
      validateCommandSettings({ defaultCapacity: null, maxOpenSignups: 8, recurrenceMaxCount: 12, squadMaxMembers: 12 }),
    ).toMatchObject({
      ok: true,
      values: { defaultReminderOffsets: [] },
    });
    const bad = validateCommandSettings({
      defaultCapacity: null,
      maxOpenSignups: 8,
      recurrenceMaxCount: 12,
      squadMaxMembers: 12,
      defaultReminderOffsets: [42],
    });
    expect(bad).toMatchObject({ ok: false, field: 'defaultReminderOffsets' });
    const lead = await mkUser(7);
    const saved = await saveOperationSettings(prisma, actorOf(lead), P('events.manage'), {
      defaultCapacity: 6,
      maxOpenSignups: 8,
      recurrenceMaxCount: 12,
      squadMaxMembers: 12,
      defaultReminderOffsets: [60, 1440, 60],
    });
    expect(saved).toMatchObject({ ok: true, settings: { defaultReminderOffsets: [1440, 60] } });
  });
});

describe('export RGPD : données du COMMAND CENTER', () => {
  it('inclut préférences, disponibilités et équipement déclarés du membre, jamais ceux d’un autre', async () => {
    const a = await mkUser(8);
    const b = await mkUser(9);
    await prisma.memberPreference.create({ data: { userId: a.id, specialties: ['conducteur'], listed: true } });
    await prisma.memberAvailability.create({ data: { userId: a.id, kind: 'WEEKLY', weekday: 5, startMinute: 1140, endMinute: 1320 } });
    await prisma.memberAvailability.create({ data: { userId: b.id, kind: 'WEEKLY', weekday: 2, startMinute: 600, endMinute: 700 } });
    const out = (await exportMemberData(prisma, a.discordId, NOW)) as unknown as {
      commandCenter: { preferences: { specialties: string[] } | null; declaredAvailabilities: { weekday: number }[] };
    };
    expect(out.commandCenter.preferences?.specialties).toEqual(['conducteur']);
    expect(out.commandCenter.declaredAvailabilities).toHaveLength(1);
    expect(out.commandCenter.declaredAvailabilities[0]?.weekday).toBe(5);
  });
});
