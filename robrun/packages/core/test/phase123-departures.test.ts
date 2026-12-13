import { beforeEach, describe, expect, it } from 'vitest';
import {
  DiscordClient,
  buildWipeMessage,
  cancelDeparture,
  getNextDeparture,
  getWipeSettings,
  listDepartureHistory,
  planDeparture,
  processEventDiscordQueue,
  processEventNotices,
  processEventReminders,
  respondToEvent,
  setWipeSettings,
  updateDeparture,
  validateDepartureInput,
  validateWipeOffsets,
  type DepartureInput,
  type PermissionKey,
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
const PLANNER = '830000000000000001';
const M1 = '830000000000000011';
const M2 = '830000000000000012';
const CH = '810000000000000001';
const BOT_ROLE = '710000000000000199';
const PING_ROLE = '710000000000000301';
const V = 1n << 10n;
const S = 1n << 11n;
const E = 1n << 14n;
const P = (...p: PermissionKey[]) => new Set<PermissionKey>(p);
const PLAN = P('events.view', 'departures.plan');
const actor = { discordId: PLANNER, username: 'Capitaine' };
const dep = (over: Partial<DepartureInput> = {}): DepartureInput => ({
  startsAt: START,
  serverName: null,
  region: 'EU',
  message: '',
  mentionRoleId: null,
  ...over,
});
const ctx = (perms = PLAN, channel: string | null = CH) => ({ perms, guildId: GUILD_ID, discordChannelId: channel });
const person = (discordId: string) => ({
  discordId,
  username: 'm' + discordId.slice(-2),
  roleIds: [] as string[],
  permissions: P('events.view', 'events.respond'),
});

let fake: FakeDiscord;
let discord: DiscordClient;
const env = (now = NOW) => ({ prisma, discord, guildId: GUILD_ID, siteUrl: 'https://site.test', now: () => now });

beforeEach(async () => {
  await resetDb();
  for (const [id, n] of [
    [PLANNER, 'Capitaine'],
    [M1, 'Alice'],
    [M2, 'Bob'],
  ] as const)
    await prisma.user.create({ data: { discordId: id, username: n, inGuild: true } });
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
  fake.addRole(PING_ROLE, 'Clan', 2, { mentionable: true });
  fake.addChannel(CH, 'departs', []);
});

describe('planification du départ collectif', () => {
  it('exige departures.plan ; events.create seul ne suffit pas', async () => {
    const r = await planDeparture(prisma, actor, dep(), NOW, ctx(P('events.view', 'events.create', 'events.update')));
    expect(r).toMatchObject({ ok: false, code: 'forbidden' });
    expect(await prisma.wipeDeparture.count()).toBe(0);
  });

  it('crée l’opération + le départ, serveur « à déterminer », rappels 24 h, 3 h, 1 h, 15 min, 5 min et au départ', async () => {
    const r = await planDeparture(prisma, actor, dep({ message: 'On part à 20 h 30' }), NOW, ctx());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.departure).toMatchObject({ serverName: null, region: 'EU', status: 'SCHEDULED', phase: 'upcoming' });
    const offsets = (await prisma.clanEventReminder.findMany({ where: { eventId: r.departure.eventId } })).map((x) => x.offsetMinutes);
    expect(offsets.sort((a, b) => b - a)).toEqual([1440, 180, 60, 15, 5, 0]);
    expect((await getNextDeparture(prisma, NOW))?.eventId).toBe(r.departure.eventId);
  });

  it('refuse un second départ planifié (protection contre les doublons), y compris en parallèle', async () => {
    const [a, b] = await Promise.all([
      planDeparture(prisma, actor, dep(), NOW, ctx()),
      planDeparture(prisma, actor, dep({ startsAt: shifted('2026-12-15T19:30:00Z') }), NOW, ctx()),
    ]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    expect([a, b].find((x) => !x.ok)).toMatchObject({ code: 'duplicate' });
    expect(await prisma.wipeDeparture.count({ where: { status: 'SCHEDULED' } })).toBe(1);
    const cancelled = await prisma.clanEvent.count({ where: { status: 'CANCELLED' } });
    const open = await prisma.clanEvent.count({ where: { status: 'OPEN' } });
    expect(open).toBe(1);
    expect(cancelled).toBeLessThanOrEqual(1);
  });

  it('un départ passé libère la place pour le suivant ; un départ annulé aussi', async () => {
    const first = await planDeparture(prisma, actor, dep(), NOW, ctx());
    expect(first.ok).toBe(true);
    const later = new Date(START.getTime() + 3_600_000);
    const second = await planDeparture(prisma, actor, dep({ startsAt: new Date(later.getTime() + 86_400_000) }), later, ctx());
    expect(second.ok).toBe(true);
    expect(await prisma.wipeDeparture.count({ where: { status: 'DONE' } })).toBe(1);
    if (!second.ok) return;
    const c = await cancelDeparture(prisma, actor, second.departure.eventId, second.departure.version, later, ctx());
    expect(c.ok && c.departure.status).toBe('CANCELLED');
    expect((await planDeparture(prisma, actor, dep({ startsAt: new Date(later.getTime() + 3 * 86_400_000) }), later, ctx())).ok).toBe(true);
    expect((await listDepartureHistory(prisma, later)).length).toBe(3);
  });

  it('valide les entrées : passé, région, longueurs, rôle', () => {
    expect(validateDepartureInput({ startsAt: new Date(NOW.getTime() - 1) }, NOW, { partial: false }).ok).toBe(false);
    expect(validateDepartureInput({}, NOW, { partial: false }).ok).toBe(false);
    expect(validateDepartureInput({ startsAt: START, region: 'XX' as never }, NOW, { partial: false }).ok).toBe(false);
    expect(validateDepartureInput({ startsAt: START, serverName: 'x'.repeat(81) }, NOW, { partial: false }).ok).toBe(false);
    expect(validateDepartureInput({ startsAt: START, message: 'x'.repeat(401) }, NOW, { partial: false }).ok).toBe(false);
    expect(validateDepartureInput({ startsAt: START, mentionRoleId: 'abc' }, NOW, { partial: false }).ok).toBe(false);
    const ok = validateDepartureInput({ serverName: '  ', mentionRoleId: null }, NOW, { partial: true });
    expect(ok.ok && ok.value.serverName).toBeNull();
  });
});

describe('publication Discord et mise à jour automatique', () => {
  it('publie l’embed (À déterminer, compte à rebours, boutons) ; renseigner le serveur MODIFIE le message existant', async () => {
    const r = await planDeparture(prisma, actor, dep({ mentionRoleId: PING_ROLE }), NOW, ctx());
    if (!r.ok) throw new Error(r.code);
    await processEventDiscordQueue(env());
    const [msg] = fake.messagesIn(CH);
    const text = JSON.stringify(msg!.embeds);
    expect(text).toContain('À déterminer');
    expect(text).toContain('Europe');
    expect(text).toMatch(/<t:\d+:R>/);
    expect(JSON.stringify(msg!.components)).toContain(`ev:${r.departure.eventId}:p`);
    expect(msg!.content).toBe(`<@&${PING_ROLE}>`);
    expect(msg!.allowed_mentions).toEqual({ parse: [], roles: [PING_ROLE] });

    const u = await updateDeparture(prisma, actor, r.departure.eventId, r.departure.version, { serverName: 'EU Hardcore #12' }, NOW, ctx());
    expect(u.ok).toBe(true);
    await processEventDiscordQueue(env());
    expect(fake.messagesIn(CH)).toHaveLength(1);
    expect(fake.messagesIn(CH)[0]!.edits).toBe(1);
    expect(JSON.stringify(fake.messagesIn(CH)[0]!.embeds)).toContain('EU Hardcore');
    expect(fake.messagesIn(CH)[0]!.allowed_mentions).toEqual({ parse: [], roles: [] }); // pas de nouvelle notification
  });

  it('changer la date prévient présents/incertains, replanifie les rappels et met à jour le message', async () => {
    const r = await planDeparture(prisma, actor, dep(), NOW, ctx());
    if (!r.ok) throw new Error(r.code);
    await processEventDiscordQueue(env());
    await respondToEvent(prisma, person(M1), r.departure.eventId, 'PRESENT', NOW, GUILD_ID);
    await respondToEvent(prisma, person(M2), r.departure.eventId, 'ABSENT', NOW, GUILD_ID);
    const next = shifted('2026-12-15T20:00:00Z');
    const u = await updateDeparture(prisma, actor, r.departure.eventId, r.departure.version, { startsAt: next }, NOW, ctx());
    expect(u.ok && u.departure.startsAt).toBe(next.toISOString());
    await processEventDiscordQueue(env());
    await processEventNotices(env());
    const notice = fake.messagesIn(CH).find((m) => String(m.content).includes('modifiée'));
    expect(notice?.content).toContain(`<@${M1}>`);
    expect(notice?.content).not.toContain(`<@${M2}>`);
    const pending = await prisma.clanEventReminder.findMany({ where: { eventId: r.departure.eventId, status: 'PENDING' } });
    expect(pending.every((x) => x.dueAt.getTime() === next.getTime() - x.offsetMinutes * 60_000)).toBe(true);
  });

  it('rappels : un rappel au moment du départ (0 min) et à 5 min sont envoyés une seule fois', async () => {
    const r = await planDeparture(prisma, actor, dep(), NOW, ctx());
    if (!r.ok) throw new Error(r.code);
    await processEventDiscordQueue(env());
    await respondToEvent(prisma, person(M1), r.departure.eventId, 'PRESENT', NOW, GUILD_ID);
    const t5 = new Date(START.getTime() - 5 * 60_000 + 1000);
    await processEventReminders(env(t5));
    await processEventReminders(env(t5));
    const tStart = new Date(START.getTime() + 1000);
    await processEventReminders(env(tStart));
    const sent = await prisma.clanEventReminder.findMany({ where: { eventId: r.departure.eventId, status: 'SENT' } });
    expect(sent.map((x) => x.offsetMinutes).sort((a, b) => a - b)).toEqual([0, 5, 15]);
  });

  it('une opération annulée par la route générique des opérations ne bloque pas la planification suivante (revue de sécurité 12.3)', async () => {
    const first = await planDeparture(prisma, actor, dep(), NOW, ctx());
    if (!first.ok) throw new Error(first.code);
    // Annulation directe de l'opération, sans passer par cancelDeparture.
    await prisma.clanEvent.update({ where: { id: first.departure.eventId }, data: { status: 'CANCELLED' } });
    const second = await planDeparture(prisma, actor, dep({ startsAt: new Date(START.getTime() + 86_400_000) }), NOW, ctx());
    expect(second.ok).toBe(true);
    expect((await prisma.wipeDeparture.findUniqueOrThrow({ where: { eventId: first.departure.eventId } })).status).toBe('CANCELLED');
    expect(await prisma.wipeDeparture.count({ where: { status: 'SCHEDULED' } })).toBe(1);
  });

  it('annuler un départ dont l’opération est déjà annulée répare le statut (idempotent)', async () => {
    const r = await planDeparture(prisma, actor, dep(), NOW, ctx());
    if (!r.ok) throw new Error(r.code);
    await prisma.clanEvent.update({ where: { id: r.departure.eventId }, data: { status: 'CANCELLED' } });
    const c = await cancelDeparture(prisma, actor, r.departure.eventId, r.departure.version, NOW, ctx());
    expect(c.ok && c.departure.status).toBe('CANCELLED');
  });

  it('annuler : opération annulée, message fermé, plus de rappel ; ne touche ni finances ni sessions', async () => {
    const sessionsBefore = await prisma.gameSession.count();
    const r = await planDeparture(prisma, actor, dep(), NOW, ctx());
    if (!r.ok) throw new Error(r.code);
    await processEventDiscordQueue(env());
    const c = await cancelDeparture(prisma, actor, r.departure.eventId, r.departure.version, NOW, ctx());
    expect(c.ok && c.departure.status).toBe('CANCELLED');
    expect(await prisma.clanEventReminder.count({ where: { eventId: r.departure.eventId, status: 'PENDING' } })).toBe(0);
    await processEventDiscordQueue(env());
    expect(JSON.stringify(fake.messagesIn(CH)[0]!.embeds)).toContain('Annulé');
    expect(await getNextDeparture(prisma, NOW)).toBeNull();
    expect(await prisma.gameSession.count()).toBe(sessionsBefore);
    expect(await prisma.contribution.count()).toBe(0);
  });

  it('conflit de version et permission refusés', async () => {
    const r = await planDeparture(prisma, actor, dep(), NOW, ctx());
    if (!r.ok) throw new Error(r.code);
    const bad = await updateDeparture(prisma, actor, r.departure.eventId, 99, { serverName: 'A' }, NOW, ctx());
    expect(bad).toMatchObject({ ok: false, code: 'conflict' });
    const forbid = await updateDeparture(prisma, actor, r.departure.eventId, 1, { serverName: 'A' }, NOW, ctx(P('events.view')));
    expect(forbid).toMatchObject({ ok: false, code: 'forbidden' });
    expect(await cancelDeparture(prisma, actor, r.departure.eventId, 1, NOW, ctx(P('events.update')))).toMatchObject({ code: 'forbidden' });
  });
});

describe('embed et réglages', () => {
  it('neutralise mentions et liens saisis ; sans rôle, aucune mention', () => {
    const m = buildWipeMessage({
      id: 'c'.repeat(25),
      startsAt: START,
      serverName: '@everyone [x](http://evil)',
      region: 'NA',
      message: '@here <@&123>',
      organizerName: '@everyone',
      phase: 'upcoming',
      counts: { present: 1, absent: 0, maybe: 2 },
      siteName: 'EL ZOBIUM',
      primaryColor: '#c0392b',
      siteUrl: null,
      mentionRoleId: null,
      firstPublication: true,
    });
    expect(JSON.stringify(m.embeds)).not.toMatch(/@everyone|@here/);
    expect(m.allowed_mentions).toEqual({ parse: [], roles: [] });
    expect(m.content).toBe('');
  });

  it('réglages : valeurs par défaut, délais validés, audit sans contenu', async () => {
    expect(await getWipeSettings(prisma)).toEqual({ channelId: null, reminderOffsets: [1440, 180, 60, 15, 5, 0] });
    expect(validateWipeOffsets([5, 5, 60])).toEqual([60, 5]);
    expect(validateWipeOffsets([7])).toBeNull();
    await setWipeSettings(prisma, actor, { channelId: CH, reminderOffsets: [60, 0] }, NOW);
    expect(await getWipeSettings(prisma)).toEqual({ channelId: CH, reminderOffsets: [60, 0] });
    const a = await prisma.auditLog.findFirst({ where: { action: 'departure.settings_updated' } });
    expect(JSON.stringify(a?.details)).not.toContain(CH);
  });
});
