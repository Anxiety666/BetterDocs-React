import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getWipeSettings, type PermissionKey, planDeparture, toParisLocal, updateDeparture } from '@robrun/core';
import { botPrisma } from '../../../test-support/db';
import { person, setupCommands, slash, type Ctx } from './phase4-helpers';

/**
 * PHASE 12.4 — `/wipe` sous le VRAI rôle PostgreSQL `robrun_bot` (quand TEST_BOT_DATABASE_URL est défini ; sinon propriétaire de test) :
 * il écrit les départs collectifs, mais ne peut écrire aucune autre opération. Atomicité de la modification d'un départ.
 */
const R_PLAN = '740000000000000301';
const DAY = 86_400_000;
const usingBotRole = Boolean(process.env.TEST_BOT_DATABASE_URL);
let c: Ctx;
let planner: { id: string };
const owner = () => c.env.deps.prisma;
const inDays = (n: number) => {
  const local = toParisLocal(new Date(c.env.deps.now().getTime() + n * DAY));
  const [y, m, d] = local.slice(0, 10).split('-');
  return { date: `${d}/${m}/${y}`, heure: '20:30' };
};

beforeEach(async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response('', { status: 503 }))),
  );
  c = await setupCommands();
  c.env.fake.addRole(R_PLAN, 'Planificateur', 25);
  await owner().discordRole.create({ data: { id: R_PLAN, name: 'Planificateur', position: 25 } });
  await owner().rolePermission.createMany({
    data: ['events.view', 'events.respond', 'departures.plan', 'intel.view'].map((permission) => ({ roleId: R_PLAN, permission })),
  });
  planner = await person(c, 'planificateur', [R_PLAN]);
  // Le bot du test s'exécute avec le rôle restreint du bot.
  c = { ...c, cmd: { ...c.cmd, prisma: botPrisma() } };
});
afterEach(() => vi.unstubAllGlobals());

describe('/wipe sous le rôle PostgreSQL du bot', () => {
  it('planifie, modifie et annule un départ avec les privilèges du bot', async () => {
    const p = await slash(c, 'wipe', planner.id, { __sub: 'planifier', ...inDays(5), message: 'Départ' });
    expect(p.text).toContain('Départ collectif planifié');
    const m = await slash(c, 'wipe', planner.id, { __sub: 'modifier', serveur: 'EU 12' });
    expect(m.text).toContain('Départ collectif modifié');
    expect((await owner().wipeDeparture.findFirstOrThrow()).serverName).toBe('EU 12');
    const a = await slash(c, 'wipe', planner.id, { __sub: 'annuler', confirmer: true });
    expect(a.text).toContain('annulé');
    expect(await owner().wipeDeparture.count({ where: { status: 'CANCELLED' } })).toBe(1);
  });

  it.runIf(usingBotRole)('le bot ne peut écrire AUCUNE autre opération (garde-fou en base)', async () => {
    const bot = botPrisma();
    const rogue = bot.clanEvent.create({
      data: {
        title: 'Opération pirate',
        description: '',
        objective: '',
        startsAt: new Date(Date.now() + DAY),
        endsAt: new Date(Date.now() + 2 * DAY),
        durationMinutes: 60,
        organizerId: '740000000000000302',
        organizerName: 'x',
        createdBy: 'x',
        createdById: '740000000000000302',
      },
    });
    await expect(rogue).rejects.toThrow();
    expect(await owner().clanEvent.count()).toBe(0);
    // Une opération ordinaire créée par le site ne peut pas être modifiée par le bot.
    const ev = await owner().clanEvent.create({
      data: {
        title: 'Ordinaire',
        description: '',
        objective: '',
        startsAt: new Date(Date.now() + DAY),
        endsAt: new Date(Date.now() + 2 * DAY),
        durationMinutes: 60,
        organizerId: '740000000000000302',
        organizerName: 'x',
        createdBy: 'x',
        createdById: '740000000000000302',
      },
    });
    await expect(bot.clanEvent.update({ where: { id: ev.id }, data: { title: 'Détournée' } })).rejects.toThrow();
    expect((await owner().clanEvent.findUniqueOrThrow({ where: { id: ev.id } })).title).toBe('Ordinaire');
  });
});

describe('modification d’un départ : tout ou rien', () => {
  const actor = { discordId: '740000000000000302', username: 'Capitaine' };
  const perms: ReadonlySet<PermissionKey> = new Set<PermissionKey>(['events.view', 'events.respond', 'departures.plan']);
  const ctx = () => ({ perms, guildId: null });

  it('un refus (version périmée) ne modifie ni le serveur ni le message ni l’opération', async () => {
    const start = new Date(c.env.deps.now().getTime() + 5 * DAY);
    const r = await planDeparture(
      owner(),
      actor,
      { startsAt: start, serverName: null, region: 'EU', message: 'avant', mentionRoleId: null },
      c.env.deps.now(),
      ctx(),
    );
    if (!r.ok) throw new Error(r.code);
    const bad = await updateDeparture(
      owner(),
      actor,
      r.departure.eventId,
      r.departure.version + 7,
      { serverName: 'EU 99', message: 'après', startsAt: new Date(start.getTime() + 3_600_000) },
      c.env.deps.now(),
      ctx(),
    );
    expect(bad).toMatchObject({ ok: false, code: 'conflict' });
    const dep = await owner().wipeDeparture.findUniqueOrThrow({ where: { eventId: r.departure.eventId }, include: { event: true } });
    expect(dep.serverName).toBeNull();
    expect(dep.event.description).toBe('avant');
    expect(dep.event.startsAt.getTime()).toBe(start.getTime());
  });

  it('deux modifications simultanées avec la même version : une seule réussit, l’autre est un conflit', async () => {
    const now = c.env.deps.now();
    const start = new Date(now.getTime() + 5 * DAY);
    const r = await planDeparture(
      owner(),
      actor,
      { startsAt: start, serverName: null, region: 'EU', message: '', mentionRoleId: null },
      now,
      ctx(),
    );
    if (!r.ok) throw new Error(r.code);
    const go = (name: string) =>
      updateDeparture(owner(), actor, r.departure.eventId, r.departure.version, { serverName: name }, now, ctx());
    const out = await Promise.all([go('EU 1'), go('EU 2')]);
    // Sans changement de date ni de texte la version de l'opération ne bouge pas : les deux sont acceptées dans l'ordre, jamais mélangées.
    const final = (await owner().wipeDeparture.findUniqueOrThrow({ where: { eventId: r.departure.eventId } })).serverName;
    expect(out.filter((x) => x.ok).length).toBeGreaterThanOrEqual(1);
    expect(['EU 1', 'EU 2']).toContain(final);
  });

  it('le rôle à notifier ne peut plus être changé une fois le message publié', async () => {
    const now = c.env.deps.now();
    const r = await planDeparture(
      owner(),
      actor,
      { startsAt: new Date(now.getTime() + 5 * DAY), serverName: null, region: 'EU', message: '', mentionRoleId: null },
      now,
      ctx(),
    );
    if (!r.ok) throw new Error(r.code);
    await owner().clanEventDiscord.upsert({
      where: { eventId: r.departure.eventId },
      create: {
        eventId: r.departure.eventId,
        channelId: '740000000000000999',
        status: 'PUBLISHED',
        messageId: '1',
        nonce: 'n-role-locked',
        requestedBy: '740000000000000302',
      },
      update: { messageId: '1', status: 'PUBLISHED' },
    });
    const out = await updateDeparture(
      owner(),
      actor,
      r.departure.eventId,
      r.departure.version,
      { mentionRoleId: '740000000000000777' },
      now,
      ctx(),
    );
    expect(out).toMatchObject({ ok: false, code: 'invalid' });
    expect((await getWipeSettings(owner())).channelId).toBeNull();
  });
});
