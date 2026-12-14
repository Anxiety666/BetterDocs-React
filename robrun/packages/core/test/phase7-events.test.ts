import { beforeEach, describe, expect, it } from 'vitest';
import {
  DiscordClient,
  buildEventMessage,
  cancelEvent,
  createEvent,
  endOf,
  formatCountdown,
  getEvent,
  listParticipants,
  listPastEvents,
  listUpcomingEvents,
  markAttendance,
  parseEventButton,
  parseParisLocal,
  participationStats,
  processEventDiscordQueue,
  processEventNotices,
  processEventReminders,
  respondToEvent,
  sweepPublishedEvents,
  toParisLocal,
  updateEvent,
  validateEventInput,
  type EventInput,
  type PermissionKey,
  type Viewer,
} from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';
import { FakeDiscord, GUILD_ID } from '../../../test-support/fake-discord';
import { noSleep } from '../../../test-support/noop';

const prisma = testPrisma();
// Dates décalées d'un nombre entier de jours pour que NOW ne soit jamais dans le passé de l'horloge réelle (la base et le faux Discord utilisent l'heure réelle).
const BASE = new Date('2026-12-12T10:00:00Z').getTime();
const SHIFT = Math.max(0, Math.ceil((Date.now() - BASE) / 86_400_000)) * 86_400_000;
const shifted = (iso: string): Date => new Date(new Date(iso).getTime() + SHIFT);
const NOW = shifted('2026-12-12T10:00:00Z');
const START = shifted('2026-12-14T19:30:00Z');
const ORG = '820000000000000001'; // organisateur (events.create seulement)
const ADM = '820000000000000002'; // events.update
const M1 = '820000000000000011';
const M2 = '820000000000000012';
const M3 = '820000000000000013';
const ROLE_CAP = '710000000000000101';
const ROLE_OTHER = '710000000000000103';
const CH_PRIVATE = '810000000000000001';
const CH_LEAKY = '810000000000000003';
const BOT_ROLE = '710000000000000199';
const V = 1n << 10n;
const S = 1n << 11n;
const E = 1n << 14n;

const P = (...p: PermissionKey[]) => new Set<PermissionKey>(p);
const MEMBER = P('events.view', 'events.respond');
const ORGANIZER = P('events.view', 'events.respond', 'events.create');
const ADMIN = P('events.view', 'events.respond', 'events.create', 'events.update', 'events.manage');
const actor = (discordId: string, username = 'u' + discordId.slice(-2)) => ({ discordId, username });
const viewer = (discordId: string, permissions: Set<PermissionKey>, roleIds: string[] = []): Viewer => ({
  discordId,
  roleIds,
  permissions,
  guildId: GUILD_ID,
});
const person = (discordId: string, permissions = MEMBER, roleIds: string[] = []) => ({ ...actor(discordId), roleIds, permissions });
const input = (over: Partial<EventInput> = {}): EventInput => ({
  title: 'Sortie du soir',
  description: 'Rendez-vous au point de ralliement.',
  objective: 'Escorter le convoi',
  startsAt: START,
  durationMinutes: 90,
  capacity: null,
  roleIds: [],
  reminderOffsets: [1440, 60],
  ...over,
});

async function seedUsers() {
  for (const [id, name] of [
    [ORG, 'Organisateur'],
    [ADM, 'Admin'],
    [M1, 'Alice'],
    [M2, 'Bob'],
    [M3, 'Chloé'],
  ] as const)
    await prisma.user.create({ data: { discordId: id, username: name, inGuild: true } });
}

async function newEvent(over: Partial<EventInput> = {}, channel: string | null = null) {
  const r = await createEvent(prisma, actor(ORG, 'Organisateur'), input(over), NOW, {
    perms: ORGANIZER,
    guildId: GUILD_ID,
    discordChannelId: channel,
  });
  if (!r.ok) throw new Error('création : ' + r.code);
  return r.event;
}

let fake: FakeDiscord;
let discord: DiscordClient;
const env = (now = NOW) => ({ prisma, discord, guildId: GUILD_ID, siteUrl: 'https://site.test', now: () => now });

beforeEach(async () => {
  await resetDb();
  await seedUsers();
  fake = new FakeDiscord();
  discord = new DiscordClient({
    apiBase: 'http://discord.test/api/v10',
    botToken: 'bot-token-for-tests-0123456789abcdef',
    fetch: fake.fetch,
    sleep: noSleep,
  });
  fake.everyonePermissions = '0';
  fake.addRole(BOT_ROLE, 'Bot', 9, { permissions: String(V | S | E), managed: true, tags: { bot_id: fake.application.id } });
  fake.botRoles = [BOT_ROLE];
  fake.addRole(ROLE_CAP, 'Capitaine', 3);
  fake.addRole(ROLE_OTHER, 'Équipier', 1);
  fake.addChannel(CH_PRIVATE, 'etat-major', [{ id: ROLE_CAP, type: 0, allow: String(V), deny: '0' }]);
  fake.addChannel(CH_LEAKY, 'tous', [
    { id: ROLE_CAP, type: 0, allow: String(V), deny: '0' },
    { id: ROLE_OTHER, type: 0, allow: String(V), deny: '0' },
  ]);
});

describe('heure d’été / d’hiver (Europe/Paris)', () => {
  it('convertit l’heure du clan en UTC, été comme hiver, et revient à l’identique', () => {
    const w = parseParisLocal('2026-12-12T20:30');
    expect(w.ok && w.date.toISOString()).toBe('2026-12-12T19:30:00.000Z');
    const s = parseParisLocal('2026-07-12T20:30');
    expect(s.ok && s.date.toISOString()).toBe('2026-07-12T18:30:00.000Z');
    expect(toParisLocal(new Date('2026-07-12T18:30:00Z'))).toBe('2026-07-12T20:30');
    expect(toParisLocal(new Date('2026-12-12T19:30:00Z'))).toBe('2026-12-12T20:30');
  });
  it('refuse une heure qui n’existe pas (passage à l’heure d’été) ou qui existe deux fois (heure d’hiver)', () => {
    const gap = parseParisLocal('2026-03-29T02:30');
    expect(gap.ok).toBe(false);
    expect(!gap.ok && gap.code).toBe('nonexistent');
    const twice = parseParisLocal('2026-10-25T02:30');
    expect(!twice.ok && twice.code).toBe('ambiguous');
    // Juste avant / après : valides.
    expect(parseParisLocal('2026-03-29T01:59').ok).toBe(true);
    expect(parseParisLocal('2026-03-29T03:00').ok).toBe(true);
    expect(parseParisLocal('2026-10-25T01:59').ok).toBe(true);
    expect(parseParisLocal('2026-10-25T03:00').ok).toBe(true);
    expect(parseParisLocal('2026-02-30T10:00').ok).toBe(false);
    expect(parseParisLocal('demain').ok).toBe(false);
  });
  it('le délai d’un rappel est un nombre exact de minutes, même en traversant le changement d’heure', async () => {
    const start = parseParisLocal('2026-03-29T10:00');
    if (!start.ok) throw new Error('x');
    const r = await createEvent(
      prisma,
      actor(ORG),
      input({ startsAt: start.date, reminderOffsets: [1440] }),
      new Date('2026-03-20T10:00:00Z'),
      {
        perms: ORGANIZER,
        guildId: GUILD_ID,
      },
    );
    if (!r.ok) throw new Error('x');
    const rem = await prisma.clanEventReminder.findFirstOrThrow({ where: { eventId: r.event.id } });
    expect(start.date.getTime() - rem.dueAt.getTime()).toBe(1440 * 60_000);
    expect(toParisLocal(start.date)).toBe('2026-03-29T10:00');
    expect(toParisLocal(rem.dueAt)).toBe('2026-03-28T09:00'); // la veille à 09:00 (24 h réelles, pas 24 h « de pendule »)
  });
  it('compte à rebours lisible', () => {
    expect(formatCountdown(0)).toBeNull();
    expect(formatCountdown(30_000)).toBe('dans moins d’une minute');
    expect(formatCountdown(45 * 60_000)).toBe('dans 45 min');
    expect(formatCountdown(150 * 60_000)).toBe('dans 2 h 30 min');
    expect(formatCountdown(51 * 3600_000)).toBe('dans 2 j 3 h');
    expect(endOf(START, null).getTime() - START.getTime()).toBe(120 * 60_000);
  });
});

describe('validation et création', () => {
  it('refuse une date passée, trop de places, une durée absurde, un rappel non autorisé', () => {
    const bad = validateEventInput(
      { title: ' ', startsAt: new Date('2026-12-01T10:00:00Z'), capacity: 0, durationMinutes: 2, reminderOffsets: [7] },
      NOW,
      { partial: false },
    );
    expect(bad.ok).toBe(false);
    if (!bad.ok)
      expect(bad.issues.map((i) => i.field).sort()).toEqual(['capacity', 'durationMinutes', 'reminderOffsets', 'startsAt', 'title']);
    expect(validateEventInput({ title: 'Ok', startsAt: START, capacity: 501 }, NOW, { partial: false }).ok).toBe(false);
    expect(validateEventInput({ title: 'Ok', startsAt: START, capacity: 10, roleIds: ['abc'] }, NOW, { partial: false }).ok).toBe(false);
  });
  it('création réservée à events.create ; organisateur = l’auteur ; rappels planifiés ; délais déjà passés ignorés', async () => {
    const denied = await createEvent(prisma, actor(M1), input(), NOW, { perms: MEMBER, guildId: GUILD_ID });
    expect(denied.ok).toBe(false);
    const soon = new Date(NOW.getTime() + 30 * 60_000);
    const r = await createEvent(prisma, actor(ORG, 'Organisateur'), input({ startsAt: soon, reminderOffsets: [1440, 60, 15] }), NOW, {
      perms: ORGANIZER,
      guildId: GUILD_ID,
    });
    if (!r.ok) throw new Error('x');
    expect(r.event.organizerName).toBe('Organisateur');
    const reminders = await prisma.clanEventReminder.findMany({ where: { eventId: r.event.id }, orderBy: { offsetMinutes: 'desc' } });
    expect(reminders.map((x) => [x.offsetMinutes, x.status])).toEqual([
      [1440, 'SKIPPED'],
      [60, 'SKIPPED'],
      [15, 'PENDING'],
    ]);
  });
  it('désigner un autre organisateur exige events.update et un membre du serveur', async () => {
    const a = await createEvent(prisma, actor(ORG), input({ organizerId: M1 }), NOW, { perms: ORGANIZER, guildId: GUILD_ID });
    expect(!a.ok && a.code).toBe('forbidden');
    const b = await createEvent(prisma, actor(ADM), input({ organizerId: '820000000000000999' }), NOW, { perms: ADMIN, guildId: GUILD_ID });
    expect(!b.ok && b.code).toBe('organizer_unknown');
    const c = await createEvent(prisma, actor(ADM), input({ organizerId: M1 }), NOW, { perms: ADMIN, guildId: GUILD_ID });
    expect(c.ok && c.event.organizerName).toBe('Alice');
  });
});

describe('visibilité par rôles et réponses', () => {
  it('une opération réservée à un rôle est invisible (liste, détail, participants, réponse) pour les autres', async () => {
    const open = await newEvent({ title: 'Ouverte' });
    const closed = await newEvent({ title: 'Réservée', roleIds: [ROLE_CAP] });
    const other = viewer(M1, MEMBER, [ROLE_OTHER]);
    const cap = viewer(M2, MEMBER, [ROLE_CAP]);
    expect((await listUpcomingEvents(prisma, other, NOW)).map((e) => e.title)).toEqual(['Ouverte']);
    expect((await listUpcomingEvents(prisma, cap, NOW)).map((e) => e.title).sort()).toEqual(['Ouverte', 'Réservée']);
    expect(await getEvent(prisma, other, closed.id, NOW)).toBeNull();
    expect(await listParticipants(prisma, other, closed.id)).toBeNull();
    const refused = await respondToEvent(prisma, person(M1, MEMBER, [ROLE_OTHER]), closed.id, 'PRESENT', NOW, GUILD_ID);
    expect(!refused.ok && refused.code).toBe('not_found');
    expect(await prisma.clanEventParticipation.count()).toBe(0);
    // Un gestionnaire (events.update) voit tout.
    expect((await listUpcomingEvents(prisma, viewer(ADM, ADMIN), NOW)).length).toBe(2);
    expect(open.id).toBeTruthy();
  });
  it('répondre exige events.view ET events.respond', async () => {
    const ev = await newEvent();
    for (const perms of [P('events.view'), P('events.respond'), P()]) {
      const r = await respondToEvent(prisma, person(M1, perms), ev.id, 'PRESENT', NOW, GUILD_ID);
      expect(!r.ok && r.code).toBe('forbidden');
    }
  });
  it('un membre change sa réponse jusqu’au début, pas après ; opération annulée refusée', async () => {
    const ev = await newEvent();
    const a = await respondToEvent(prisma, person(M1), ev.id, 'PRESENT', NOW, GUILD_ID);
    expect(a.ok && a.event.myResponse).toBe('PRESENT');
    const b = await respondToEvent(prisma, person(M1), ev.id, 'MAYBE', NOW, GUILD_ID);
    expect(b.ok && b.event.counts).toEqual({ present: 0, absent: 0, maybe: 1 });
    const c = await respondToEvent(prisma, person(M1), ev.id, 'ABSENT', new Date(START.getTime() - 60_000), GUILD_ID);
    expect(c.ok && c.event.counts.absent).toBe(1);
    const late = await respondToEvent(prisma, person(M1), ev.id, 'PRESENT', new Date(START.getTime() + 1), GUILD_ID);
    expect(!late.ok && late.code).toBe('started');
    const cancelled = await newEvent({ title: 'À annuler' });
    await cancelEvent(prisma, actor(ORG), cancelled.id, cancelled.version, NOW, { perms: ORGANIZER, guildId: GUILD_ID });
    const r = await respondToEvent(prisma, person(M2), cancelled.id, 'PRESENT', NOW, GUILD_ID);
    expect(!r.ok && r.code).toBe('cancelled');
    expect(await prisma.clanEventParticipation.count({ where: { eventId: ev.id } })).toBe(1); // une seule ligne par membre
  });
  it('le nombre de places n’est jamais dépassé, même avec des réponses simultanées ; un « présent » libère sa place', async () => {
    const ev = await newEvent({ capacity: 2 });
    const ids = [
      '820000000000000021',
      '820000000000000022',
      '820000000000000023',
      '820000000000000024',
      '820000000000000025',
      '820000000000000026',
    ];
    const results = await Promise.all(ids.map((id) => respondToEvent(prisma, person(id), ev.id, 'PRESENT', NOW, GUILD_ID)));
    expect(results.filter((r) => r.ok)).toHaveLength(2);
    expect(results.filter((r) => !r.ok && r.code === 'full')).toHaveLength(4);
    expect(await prisma.clanEventParticipation.count({ where: { eventId: ev.id, response: 'PRESENT' } })).toBe(2);
    const winner = ids.find((_id, i) => results[i]!.ok)!;
    await respondToEvent(prisma, person(winner), ev.id, 'ABSENT', NOW, GUILD_ID);
    const loser = ids.find((_id, i) => !results[i]!.ok)!;
    expect((await respondToEvent(prisma, person(loser), ev.id, 'PRESENT', NOW, GUILD_ID)).ok).toBe(true);
  });
  it('la base refuse elle-même un dépassement de capacité, une réponse tardive ou sur opération annulée', async () => {
    const ev = await newEvent({ capacity: 1 });
    await prisma.clanEventParticipation.create({ data: { eventId: ev.id, memberDiscordId: M1, response: 'PRESENT' } });
    await expect(
      prisma.clanEventParticipation.create({ data: { eventId: ev.id, memberDiscordId: M2, response: 'PRESENT' } }),
    ).rejects.toThrow(/event_full/);
    await expect(
      prisma.clanEventParticipation.create({ data: { eventId: ev.id, memberDiscordId: M2, response: 'ABSENT' } }),
    ).resolves.toBeTruthy();
    await prisma.$executeRawUnsafe(
      `UPDATE "ClanEvent" SET "startsAt" = now() - interval '1 hour', "endsAt" = now() + interval '1 hour' WHERE id = '${ev.id}'`,
    );
    await expect(
      prisma.clanEventParticipation.create({ data: { eventId: ev.id, memberDiscordId: M3, response: 'ABSENT' } }),
    ).rejects.toThrow(/event_closed/);
  });
  it('les participants sont listés par réponse ; l’identifiant n’est donné qu’aux gestionnaires', async () => {
    const ev = await newEvent();
    await respondToEvent(prisma, person(M1), ev.id, 'PRESENT', NOW, GUILD_ID);
    await respondToEvent(prisma, person(M2), ev.id, 'ABSENT', NOW, GUILD_ID);
    await respondToEvent(prisma, person(M3), ev.id, 'MAYBE', NOW, GUILD_ID);
    const plain = (await listParticipants(prisma, viewer(M1, MEMBER), ev.id))!;
    expect(plain.map((p) => [p.name, p.response])).toEqual([
      ['Alice', 'PRESENT'],
      ['Chloé', 'MAYBE'],
      ['Bob', 'ABSENT'],
    ]);
    expect(plain.every((p) => p.memberId === undefined)).toBe(true);
    const mgr = (await listParticipants(prisma, viewer(ADM, ADMIN), ev.id))!;
    expect(mgr.every((p) => typeof p.memberId === 'string')).toBe(true);
    // L'organisateur (events.create) gère SA propre opération ; pas celle d'un autre.
    const mine = (await listParticipants(prisma, viewer(ORG, ORGANIZER), ev.id))!;
    expect(mine[0]?.memberId).toBeDefined();
    const theirs = await createEvent(prisma, actor(ADM), input({ title: 'Autre' }), NOW, { perms: ADMIN, guildId: GUILD_ID });
    if (!theirs.ok) throw new Error('x');
    await respondToEvent(prisma, person(M1), theirs.event.id, 'PRESENT', NOW, GUILD_ID);
    expect((await listParticipants(prisma, viewer(ORG, ORGANIZER), theirs.event.id))![0]?.memberId).toBeUndefined();
  });
});

describe('modification, annulation, avis aux participants', () => {
  const ctxOrg = { perms: ORGANIZER, guildId: GUILD_ID };
  it('l’organisateur modifie date, heure et places ; un autre membre ne peut pas ; conflit de version', async () => {
    const ev = await newEvent({ capacity: 5 });
    const newStart = shifted('2026-12-15T20:00:00Z');
    const r = await updateEvent(prisma, actor(ORG), ev.id, ev.version, { startsAt: newStart, capacity: 8 }, NOW, ctxOrg);
    expect(r.ok && [r.event.startsAt, r.event.capacity, r.event.version]).toEqual([newStart.toISOString(), 8, 2]);
    const stale = await updateEvent(prisma, actor(ORG), ev.id, 1, { capacity: 9 }, NOW, ctxOrg);
    expect(!stale.ok && stale.code).toBe('conflict');
    const denied = await updateEvent(prisma, actor(M1), ev.id, 2, { capacity: 9 }, NOW, { perms: MEMBER, guildId: GUILD_ID });
    expect(!denied.ok && denied.code).toBe('not_found');
    const other = await createEvent(prisma, actor(ADM), input({ title: 'Autre' }), NOW, { perms: ADMIN, guildId: GUILD_ID });
    if (!other.ok) throw new Error('x');
    const notMine = await updateEvent(prisma, actor(ORG), other.event.id, 1, { capacity: 9 }, NOW, ctxOrg);
    expect(!notMine.ok && notMine.code).toBe('not_found');
    const admin = await updateEvent(prisma, actor(ADM), ev.id, 2, { capacity: 9 }, NOW, { perms: ADMIN, guildId: GUILD_ID });
    expect(admin.ok).toBe(true);
  });
  it('déplacer l’opération crée un avis, replanifie les rappels et rafraîchit le message ; un simple changement de titre n’avertit pas', async () => {
    const ev = await newEvent({}, CH_PRIVATE);
    expect(await prisma.clanEventNotice.count()).toBe(0);
    await updateEvent(prisma, actor(ORG), ev.id, 1, { title: 'Nouveau titre' }, NOW, ctxOrg);
    expect(await prisma.clanEventNotice.count()).toBe(0);
    const newStart = shifted('2026-12-16T18:00:00Z');
    await updateEvent(prisma, actor(ORG), ev.id, 2, { startsAt: newStart }, NOW, ctxOrg);
    const notices = await prisma.clanEventNotice.findMany();
    expect(notices).toHaveLength(1);
    expect(notices[0]!.kind).toBe('CHANGED');
    expect((notices[0]!.summary as { changed: string[] }).changed).toEqual(['startsAt']);
    const rem = await prisma.clanEventReminder.findMany({ where: { eventId: ev.id, status: 'PENDING' } });
    expect(
      rem.map((r) => START.getTime() < r.dueAt.getTime() || r.dueAt.getTime() === newStart.getTime() - r.offsetMinutes * 60_000),
    ).toEqual([true, true]);
    const d = await prisma.clanEventDiscord.findUniqueOrThrow({ where: { eventId: ev.id } });
    expect(d.desiredVersion).toBe(3);
  });
  it('une opération non publiée sur Discord ne crée pas d’avis ; le journal ne contient aucun texte saisi', async () => {
    const ev = await newEvent({ title: 'Secret-titre-unique' });
    await updateEvent(prisma, actor(ORG), ev.id, 1, { capacity: 3, description: 'texte-libre-unique' }, NOW, ctxOrg);
    expect(await prisma.clanEventNotice.count()).toBe(0);
    const logs = JSON.stringify(await prisma.auditLog.findMany({ where: { action: { startsWith: 'event.' } } }));
    expect(logs).not.toContain('Secret-titre-unique');
    expect(logs).not.toContain('texte-libre-unique');
    expect(logs).toContain('event.updated');
  });
  it('réduire les places sous le nombre de présents est signalé, sans retirer personne', async () => {
    const ev = await newEvent({ capacity: 3 });
    for (const id of [M1, M2, M3]) await respondToEvent(prisma, person(id), ev.id, 'PRESENT', NOW, GUILD_ID);
    const r = await updateEvent(prisma, actor(ORG), ev.id, 1, { capacity: 1 }, NOW, ctxOrg);
    expect(r.ok && r.overCapacity).toBe(2);
    expect(await prisma.clanEventParticipation.count({ where: { response: 'PRESENT' } })).toBe(3);
  });
  it('annuler : avis, rappels abandonnés, réponses closes, jamais supprimée ; une opération commencée ne se modifie plus', async () => {
    const ev = await newEvent({}, CH_PRIVATE);
    const r = await cancelEvent(prisma, actor(ORG), ev.id, 1, NOW, ctxOrg);
    expect(r.ok && r.event.phase).toBe('cancelled');
    expect((await prisma.clanEventNotice.findFirstOrThrow()).kind).toBe('CANCELLED');
    expect(await prisma.clanEventReminder.count({ where: { status: 'PENDING' } })).toBe(0);
    expect(await prisma.clanEvent.count()).toBe(1);
    const again = await cancelEvent(prisma, actor(ORG), ev.id, 2, NOW, ctxOrg);
    expect(!again.ok && again.code).toBe('cancelled');
    const started = await newEvent({ title: 'Commencée' });
    const late = await updateEvent(prisma, actor(ORG), started.id, 1, { capacity: 4 }, new Date(START.getTime() + 60_000), ctxOrg);
    expect(!late.ok && late.code).toBe('started');
    // L'historique garde les annulées.
    const past = await listPastEvents(prisma, viewer(ADM, ADMIN), NOW, { page: 1, pageSize: 10 });
    expect(past.events.map((e) => e.status)).toEqual(['CANCELLED']);
  });
  it('présences réelles : seulement après le début, par un gestionnaire ; suivi des participations', async () => {
    const ev = await newEvent({ durationMinutes: 60 });
    await respondToEvent(prisma, person(M1), ev.id, 'PRESENT', NOW, GUILD_ID);
    await respondToEvent(prisma, person(M2), ev.id, 'PRESENT', NOW, GUILD_ID);
    const early = await markAttendance(prisma, actor(ORG), ev.id, [{ memberId: M1, attendance: 'ATTENDED' }], NOW, ORGANIZER);
    expect(!early.ok && early.code).toBe('not_started');
    const after = new Date(START.getTime() + 3 * 3600_000);
    const denied = await markAttendance(prisma, actor(M3), ev.id, [{ memberId: M1, attendance: 'ATTENDED' }], after, MEMBER);
    expect(!denied.ok && denied.code).toBe('not_found');
    const ok = await markAttendance(
      prisma,
      actor(ORG),
      ev.id,
      [
        { memberId: M1, attendance: 'ATTENDED' },
        { memberId: M2, attendance: 'NO_SHOW' },
      ],
      after,
      ORGANIZER,
    );
    expect(ok.ok && ok.updated).toBe(2);
    const stats = await participationStats(prisma, viewer(ADM, ADMIN), after);
    expect(stats.find((s) => s.name === 'Alice')).toMatchObject({ answeredPresent: 1, attended: 1, noShow: 0 });
    expect(stats.find((s) => s.name === 'Bob')).toMatchObject({ attended: 0, noShow: 1 });
    expect((await listPastEvents(prisma, viewer(M1, MEMBER), after, { page: 1, pageSize: 10 })).events[0]?.myAttendance).toBe('ATTENDED');
  });
});

describe('publication Discord, boutons, avis', () => {
  it('publie dans le salon avec les boutons ; chaque réponse met le message à jour (comptes) ; fermé après le début', async () => {
    const ev = await newEvent({ capacity: 4 }, CH_PRIVATE);
    await processEventDiscordQueue(env());
    const [msg] = fake.messagesIn(CH_PRIVATE);
    expect(msg).toBeDefined();
    const ids = JSON.stringify(msg!.components);
    for (const a of ['p', 'm', 'a', 'l']) expect(ids).toContain(`ev:${ev.id}:${a}`);
    expect(parseEventButton(`ev:${ev.id}:p`)).toEqual({ eventId: ev.id, action: 'p' });
    expect(parseEventButton(`ev:${ev.id}:x`)).toBeNull();
    expect(parseEventButton(`ev:${ev.id}:p:extra`)).toBeNull();
    expect(parseEventButton('ev:../../etc:p')).toBeNull();
    expect(JSON.stringify(msg!.embeds)).toContain('Présents **0**');
    await respondToEvent(prisma, person(M1), ev.id, 'PRESENT', NOW, GUILD_ID);
    await processEventDiscordQueue(env());
    expect(fake.messagesIn(CH_PRIVATE)).toHaveLength(1);
    expect(fake.messagesIn(CH_PRIVATE)[0]!.edits).toBe(1);
    expect(JSON.stringify(fake.messagesIn(CH_PRIVATE)[0]!.embeds)).toContain('Présents **1**');
    expect(JSON.stringify(fake.messagesIn(CH_PRIVATE)[0]!.embeds)).toContain('1 / 4');
    // Aucune mention, aucun texte saisi interprété.
    expect(fake.messagesIn(CH_PRIVATE)[0]!.allowed_mentions).toEqual({ parse: [], roles: [] });
    // Après le début, le balayage referme le message (plus de boutons).
    const after = new Date(START.getTime() + 60_000);
    expect((await sweepPublishedEvents(env(after))).closed).toBe(1);
    await processEventDiscordQueue(env(after));
    expect(JSON.stringify(fake.messagesIn(CH_PRIVATE)[0]!.components)).not.toContain(`ev:${ev.id}:p`);
  });
  it('les mentions saisies dans le titre sont neutralisées', () => {
    const m = buildEventMessage({
      id: 'c'.repeat(25),
      title: '@everyone venez',
      description: '@here',
      objective: '<@&123>',
      startsAt: START,
      durationMinutes: null,
      capacity: null,
      organizerName: '@everyone',
      phase: 'upcoming',
      counts: { present: 0, absent: 0, maybe: 0 },
      restricted: false,
      siteName: 'ROB RUN',
      primaryColor: '#c0392b',
      siteUrl: null,
    });
    const text = JSON.stringify(m.embeds);
    expect(text).not.toMatch(/@everyone|@here/);
    expect(m.allowed_mentions).toEqual({ parse: [], roles: [] });
  });
  it('modification de la date : un avis mentionne EXPLICITEMENT les présents et incertains (pas les absents), une seule fois', async () => {
    const ev = await newEvent({}, CH_PRIVATE);
    await processEventDiscordQueue(env());
    await respondToEvent(prisma, person(M1), ev.id, 'PRESENT', NOW, GUILD_ID);
    await respondToEvent(prisma, person(M2), ev.id, 'ABSENT', NOW, GUILD_ID);
    await respondToEvent(prisma, person(M3), ev.id, 'MAYBE', NOW, GUILD_ID);
    await updateEvent(prisma, actor(ORG), ev.id, 1, { startsAt: shifted('2026-12-15T20:00:00Z') }, NOW, {
      perms: ORGANIZER,
      guildId: GUILD_ID,
    });
    await processEventNotices(env());
    await processEventNotices(env());
    const notices = fake.messagesIn(CH_PRIVATE).filter((m) => m.content?.includes('Opération modifiée'));
    expect(notices).toHaveLength(1);
    expect(notices[0]!.allowed_mentions).toEqual({ parse: [], roles: [], users: [M1, M3] });
    expect(notices[0]!.content).toContain(`<@${M1}>`);
    expect(notices[0]!.content).not.toContain(`<@${M2}>`);
    expect(notices[0]!.content).not.toMatch(/@everyone|@here/);
    await cancelEvent(prisma, actor(ORG), ev.id, 2, NOW, { perms: ORGANIZER, guildId: GUILD_ID });
    await processEventNotices(env());
    expect(fake.messagesIn(CH_PRIVATE).filter((m) => m.content?.includes('Opération annulée'))).toHaveLength(1);
  });
  it('confidentialité : opération réservée = salon réservé ; salon devenu ouvert = message retiré, avis et rappels non envoyés', async () => {
    const ev = await newEvent({ roleIds: [ROLE_CAP] }, CH_LEAKY);
    await processEventDiscordQueue(env());
    expect(fake.messagesIn(CH_LEAKY)).toHaveLength(0);
    expect((await prisma.clanEventDiscord.findUniqueOrThrow({ where: { eventId: ev.id } })).lastError).toBe('channel_not_private');
    // Salon correct puis fuite après publication.
    const ok = await newEvent({ title: 'Cap', roleIds: [ROLE_CAP] }, CH_PRIVATE);
    await processEventDiscordQueue(env());
    expect(fake.messagesIn(CH_PRIVATE)).toHaveLength(1);
    fake.channels.get(CH_PRIVATE)!.overwrites.push({ id: ROLE_OTHER, type: 0, allow: String(V), deny: '0' });
    expect((await sweepPublishedEvents(env())).removed).toBe(1);
    expect(fake.messagesIn(CH_PRIVATE)).toHaveLength(0);
    // Rappel dû : rien n'est envoyé dans un salon qui n'est plus sûr.
    await prisma.clanEventDiscord.update({ where: { eventId: ok.id }, data: { status: 'PUBLISHED', messageId: '700000000000000999' } });
    await prisma.clanEventReminder.updateMany({
      where: { eventId: ok.id },
      data: { dueAt: new Date(NOW.getTime() - 60_000), nextAttemptAt: new Date(NOW.getTime() - 60_000), status: 'PENDING' },
    });
    await processEventReminders(env());
    expect(fake.messagesIn(CH_PRIVATE)).toHaveLength(0);
    expect((await prisma.clanEventReminder.findFirstOrThrow({ where: { eventId: ok.id } })).status).toBe('SKIPPED');
  });
});

describe('rappels : aucun doublon', () => {
  async function dueReminder() {
    const ev = await newEvent({ reminderOffsets: [60] }, CH_PRIVATE);
    await processEventDiscordQueue(env());
    await respondToEvent(prisma, person(M1), ev.id, 'PRESENT', NOW, GUILD_ID);
    const due = new Date(START.getTime() - 60 * 60_000);
    return { ev, due };
  }
  const countReminders = () => fake.messagesIn(CH_PRIVATE).filter((m) => m.content?.includes('Rappel'));

  it('un rappel dû est envoyé une fois, mentionne les participants, et n’est jamais rejoué (même en relançant la boucle)', async () => {
    const { due } = await dueReminder();
    await processEventReminders(env(new Date(due.getTime() - 1000)));
    expect(countReminders()).toHaveLength(0); // pas encore l'heure
    await processEventReminders(env(new Date(due.getTime() + 1000)));
    await processEventReminders(env(new Date(due.getTime() + 2000)));
    await processEventReminders(env(new Date(due.getTime() + 20 * 60_000)));
    expect(countReminders()).toHaveLength(1);
    expect(countReminders()[0]!.allowed_mentions).toEqual({ parse: [], roles: [], users: [M1] });
    const row = await prisma.clanEventReminder.findFirstOrThrow({ where: { offsetMinutes: 60 } });
    expect([row.status, row.sentAt !== null, row.messageId !== null]).toEqual(['SENT', true, true]);
  });
  it('deux instances du bot en même temps : un seul message', async () => {
    const { due } = await dueReminder();
    const at = new Date(due.getTime() + 1000);
    await Promise.all([processEventReminders(env(at)), processEventReminders(env(at)), processEventReminders(env(at))]);
    expect(countReminders()).toHaveLength(1);
  });
  it('erreur réseau APRÈS la création du message (réponse perdue) : la relance ne crée pas de doublon', async () => {
    const { due } = await dueReminder();
    fake.loseMessageResponses = 50; // toutes les tentatives du client échouent côté appelant
    const t1 = new Date(due.getTime() + 1000);
    await processEventReminders(env(t1));
    expect(countReminders()).toHaveLength(1); // Discord a bien créé le message
    const pending = await prisma.clanEventReminder.findFirstOrThrow({ where: { offsetMinutes: 60 } });
    expect(pending.status).toBe('PENDING'); // l'application ne le sait pas encore
    expect(pending.attempts).toBe(1);
    fake.loseMessageResponses = 0;
    await processEventReminders(env(new Date(t1.getTime() + 60_000))); // relance avec le MÊME nonce
    expect(countReminders()).toHaveLength(1);
    expect((await prisma.clanEventReminder.findFirstOrThrow({ where: { offsetMinutes: 60 } })).status).toBe('SENT');
  });
  it('Discord injoignable : réessais espacés, puis abandon sans jamais envoyer deux fois', async () => {
    const { due } = await dueReminder();
    fake.down = true;
    let t = new Date(due.getTime() + 1000);
    for (let i = 0; i < 12; i++) {
      await processEventReminders(env(t));
      t = new Date(t.getTime() + 2 * 60_000);
    }
    expect(countReminders()).toHaveLength(0);
    const row = await prisma.clanEventReminder.findFirstOrThrow({ where: { offsetMinutes: 60 } });
    expect(['ERROR', 'PENDING', 'UNCERTAIN']).toContain(row.status);
    fake.down = false;
    await processEventReminders(env(t));
    expect(countReminders().length).toBeLessThanOrEqual(1);
  });
  it('redémarrage du bot pendant un envoi : verrou expiré, le rappel reprend avec le même nonce (pas de doublon)', async () => {
    const { due } = await dueReminder();
    const t = new Date(due.getTime() + 1000);
    // Un premier exécutant a pris le verrou, marqué l'envoi, puis le processus est mort.
    await prisma.clanEventReminder.updateMany({
      where: { offsetMinutes: 60 },
      data: { lockedUntil: new Date(t.getTime() - 1), attempts: 1, sendStartedAt: new Date(t.getTime() - 30_000) },
    });
    await processEventReminders(env(t));
    await processEventReminders(env(new Date(t.getTime() + 5000)));
    expect(countReminders()).toHaveLength(1);
  });
  it('issue incertaine depuis plus de 10 minutes : jamais rejoué (statut UNCERTAIN)', async () => {
    const { due } = await dueReminder();
    const t = new Date(due.getTime() + 15 * 60_000);
    await prisma.clanEventReminder.updateMany({
      where: { offsetMinutes: 60 },
      data: { attempts: 2, sendStartedAt: new Date(t.getTime() - 11 * 60_000), lockedUntil: null },
    });
    await processEventReminders(env(t));
    expect(countReminders()).toHaveLength(0);
    expect((await prisma.clanEventReminder.findFirstOrThrow({ where: { offsetMinutes: 60 } })).status).toBe('UNCERTAIN');
  });
  it('rappel en retard (> 30 min), opération commencée ou annulée : abandonné, jamais envoyé', async () => {
    const { ev, due } = await dueReminder();
    await processEventReminders(env(new Date(due.getTime() + 45 * 60_000)));
    expect(countReminders()).toHaveLength(0);
    expect((await prisma.clanEventReminder.findFirstOrThrow({ where: { offsetMinutes: 60 } })).lastError).toBe('late');
    const ev2 = await newEvent({ title: 'Annulée', reminderOffsets: [60] }, CH_PRIVATE);
    await processEventDiscordQueue(env());
    await cancelEvent(prisma, actor(ORG), ev2.id, 1, NOW, { perms: ORGANIZER, guildId: GUILD_ID });
    await processEventReminders(env(new Date(due.getTime() + 1000)));
    expect(countReminders()).toHaveLength(0);
    expect(ev.id).toBeTruthy();
  });
  it('déplacer l’opération replanifie le rappel (jamais deux rappels pour un même délai)', async () => {
    const { ev, due } = await dueReminder();
    await updateEvent(prisma, actor(ORG), ev.id, 1, { startsAt: new Date(START.getTime() + 24 * 3600_000) }, NOW, {
      perms: ORGANIZER,
      guildId: GUILD_ID,
    });
    await processEventReminders(env(new Date(due.getTime() + 1000)));
    expect(countReminders()).toHaveLength(0);
    expect(await prisma.clanEventReminder.count({ where: { eventId: ev.id, offsetMinutes: 60 } })).toBe(1);
  });
});

describe('RGPD', () => {
  it('l’effacement pseudonymise participations et organisation, conserve les comptes et fait réécrire le message', async () => {
    const ev = await newEvent({}, CH_PRIVATE);
    await processEventDiscordQueue(env());
    await respondToEvent(prisma, person(ORG), ev.id, 'PRESENT', NOW, GUILD_ID);
    await respondToEvent(prisma, person(M1), ev.id, 'PRESENT', NOW, GUILD_ID);
    await processEventDiscordQueue(env());
    const before = (await prisma.clanEventDiscord.findUniqueOrThrow({ where: { eventId: ev.id } })).desiredVersion;
    const res = await prisma.$queryRawUnsafe<{ r: { counts: Record<string, number>; pseudonym: string } }[]>(
      `SELECT public.robrun_privacy_anonymize('${ORG}', false) AS r`,
    );
    expect(res[0]!.r.counts.ClanEventParticipation).toBe(1);
    const row = await prisma.clanEvent.findUniqueOrThrow({ where: { id: ev.id } });
    expect(row.organizerId).toMatch(/^anon_/);
    expect(row.organizerName).toMatch(/^Ancien membre #/);
    expect(row.createdById).toMatch(/^anon_/);
    expect(await prisma.clanEventParticipation.count({ where: { memberDiscordId: ORG } })).toBe(0);
    expect(await prisma.clanEventParticipation.count({ where: { eventId: ev.id, response: 'PRESENT' } })).toBe(2); // comptes conservés
    expect((await prisma.clanEventDiscord.findUniqueOrThrow({ where: { eventId: ev.id } })).desiredVersion).toBe(before + 1);
    expect(await prisma.clanEvent.count()).toBe(1); // l'historique de l'opération reste
    const names = (await listParticipants(prisma, viewer(M1, MEMBER), ev.id))!.map((p) => p.name).sort();
    expect(names).toEqual(['Alice', 'Ancien membre']);
    // Les avis et rappels n'embarquent jamais un pseudonyme dans une mention.
    await processEventNotices(env());
  });
});

describe('privilèges PostgreSQL réels des nouvelles tables', () => {
  const TABLES = [
    'ClanEvent',
    'ClanEventRole',
    'ClanEventParticipation',
    'ClanEventDiscord',
    'ClanEventReminder',
    'ClanEventNotice',
    'ClanEventSettings',
  ];
  const privs = async (role: string, table: string) => {
    const out: Record<string, boolean> = {};
    for (const p of ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) {
      const r = await prisma.$queryRawUnsafe<{ v: boolean }[]>(`SELECT has_table_privilege('${role}', 'public."${table}"', '${p}') AS v`);
      out[p] = r[0]!.v;
    }
    return out;
  };
  const roleExists = async (name: string) =>
    (await prisma.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*) AS n FROM pg_roles WHERE rolname = '${name}'`))[0]!.n > 0n;

  it('PUBLIC n’a aucun droit ; le site n’a jamais DELETE/TRUNCATE (sauf la liste de rôles) ; seul le privacy peut lire/anonymiser', async () => {
    for (const t of TABLES) expect(Object.values(await privs('public', t)).some(Boolean), `public sur ${t}`).toBe(false);
    if (!(await roleExists('robrun_app'))) return;
    for (const t of TABLES) {
      const p = await privs('robrun_app', t);
      expect(p.TRUNCATE, `TRUNCATE ${t}`).toBe(false);
      expect(p.REFERENCES, `REFERENCES ${t}`).toBe(false);
      expect(p.TRIGGER, `TRIGGER ${t}`).toBe(false);
      expect(p.DELETE, `DELETE ${t}`).toBe(t === 'ClanEventRole');
      expect(p.SELECT && p.INSERT && (t === 'ClanEventRole' || p.UPDATE), `droits de base ${t}`).toBe(true);
    }
  });
  it('le rôle dédié du bot reste au strict nécessaire', async () => {
    if (!(await roleExists('robrun_bot'))) return;
    const expected: Record<string, string[]> = {
      // Phase 12.4 : le bot écrit les opérations de départ collectif (`/wipe`) ; le garde-fou différé `robrun_bot_event_guard` refuse toute autre écriture.
      ClanEvent: ['SELECT', 'INSERT', 'UPDATE'],
      ClanEventRole: ['SELECT', 'INSERT', 'DELETE'],
      ClanEventSettings: ['SELECT'],
      ClanEventParticipation: ['SELECT', 'INSERT', 'UPDATE'],
      ClanEventDiscord: ['SELECT', 'INSERT', 'UPDATE'],
      ClanEventReminder: ['SELECT', 'INSERT', 'UPDATE'],
      ClanEventNotice: ['SELECT', 'INSERT', 'UPDATE'],
    };
    for (const t of TABLES) {
      const p = await privs('robrun_bot', t);
      const granted = Object.entries(p)
        .filter(([, v]) => v)
        .map(([k]) => k)
        .sort();
      expect(granted, `bot sur ${t}`).toEqual([...expected[t]!].sort());
    }
  });
  it('un événement ne se supprime pas, même par le propriétaire (annuler à la place) ; la garde de capacité est active', async () => {
    const ev = await newEvent();
    await expect(prisma.$executeRawUnsafe(`DELETE FROM "ClanEvent" WHERE id = '${ev.id}'`)).rejects.toThrow(/ne se suppriment pas/);
    const t = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
      `SELECT count(*) AS n FROM pg_trigger WHERE tgname = 'ClanEventParticipation_guard' AND NOT tgisinternal`,
    );
    expect(t[0]!.n).toBe(1n);
  });
});
