import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COMMANDS,
  COMMAND_NAMES,
  checkDeparturePublish,
  commandsHash,
  desiredCommands,
  getCommandSpec,
  toParisLocal,
  type CommandSettings,
} from '@robrun/core';
import { person, setupCommands, slash, type Ctx } from './phase4-helpers';

/** `/wipe` : planification du départ collectif. Faux Discord + vrai PostgreSQL ; jamais de Wipe réel, jamais de finances. */
const R_PLAN = '740000000000000201';
const R_MEMBER = '740000000000000202';
const R_NOTHING = '740000000000000203';
const DAY = 86_400_000;
let c: Ctx;
let planner: { id: string };
let member: { id: string };
let nobody: { id: string };
const db = () => c.env.deps.prisma;
const inDays = (n: number) => {
  const local = toParisLocal(new Date(c.env.deps.now().getTime() + n * DAY));
  const [y, m, d] = local.slice(0, 10).split('-');
  return { date: `${d}/${m}/${y}`, heure: '20:30' };
};
const run = (opts: Record<string, string | number | boolean>, who = planner.id) => slash(c, 'wipe', who, opts);

async function role(id: string, name: string, pos: number, perms: string[]) {
  c.env.fake.addRole(id, name, pos);
  await db().discordRole.create({ data: { id, name, position: pos } });
  if (perms.length) await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
}

beforeEach(async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response('', { status: 503 }))),
  );
  c = await setupCommands();
  await role(R_PLAN, 'Planificateur', 25, ['events.view', 'events.respond', 'departures.plan', 'intel.view']);
  await role(R_MEMBER, 'Joueur', 15, ['events.view', 'events.respond', 'intel.view']);
  await role(R_NOTHING, 'Invité', 5, ['intel.view']);
  planner = await person(c, 'planificateur', [R_PLAN]);
  member = await person(c, 'joueur', [R_MEMBER]);
  nobody = await person(c, 'invite', [R_NOTHING]);
});
afterEach(() => vi.unstubAllGlobals());

describe('/wipe — enregistrement et aide', () => {
  it('39 commandes depuis PROGRESSION (dont 34 jusqu’à ZOBIUM STRATEGY) ; /wipe a six sous-commandes et aucune option au premier niveau', () => {
    expect(COMMAND_NAMES).toHaveLength(39);
    const spec = getCommandSpec('wipe')!;
    expect(spec.options.map((o) => o.name)).toEqual(['planifier', 'modifier', 'annoncer', 'infos', 'annuler', 'estimation']);
    expect(spec.options.every((o) => o.type === 1)).toBe(true);
    const settings = Object.fromEntries(
      COMMANDS.map((s) => [s.name, { command: s.name, enabled: true, allowPublic: true, version: 1, updatedBy: null, updatedAt: null }]),
    ) as unknown as CommandSettings;
    const payload = desiredCommands(settings).find((p) => p.name === 'wipe')!;
    const subs = payload.options as { name: string; options?: { name: string }[] }[];
    expect(subs.map((s) => s.name)).toEqual(['planifier', 'modifier', 'annoncer', 'infos', 'annuler', 'estimation']);
    expect(subs.find((s) => s.name === 'infos')!.options!.map((o) => o.name)).toEqual(['publier']);
    expect(subs.find((s) => s.name === 'planifier')!.options!.map((o) => o.name)).toEqual([
      'date',
      'heure',
      'serveur',
      'region',
      'message',
      'role',
    ]);
    expect(commandsHash([payload])).toMatch(/^[0-9a-f]{64}$/);
  });
  it('/aide explique les nouvelles sous-commandes', async () => {
    const h = await slash(c, 'aide', planner.id);
    expect(h.text).toContain('/wipe planifier');
    expect(h.text).toContain('/wipe annuler');
    expect(h.text).toContain('Départ collectif');
  });
});

describe('/wipe — planification', () => {
  it('sans departures.plan : refus, rien n’est créé (même avec events.view)', async () => {
    const r = await run({ __sub: 'planifier', ...inDays(5) }, member.id);
    expect(r.text).toMatch(/réservée aux membres autorisés/);
    expect(await db().wipeDeparture.count()).toBe(0);
    expect((await run({ __sub: 'annuler', confirmer: true }, member.id)).text).toMatch(/réservée/);
  });

  it('planifie (serveur « À déterminer »), infos, modification du serveur et de l’heure, annulation', async () => {
    const sessions = await db().gameSession.count();
    const p = await run({ __sub: 'planifier', ...inDays(5), message: 'Tous prêts à 20 h' });
    expect(p.text).toContain('Départ collectif planifié');
    expect(p.text).toContain('À déterminer');
    expect(p.text).toContain('Europe');
    const dep = await db().wipeDeparture.findFirstOrThrow();
    expect(dep.serverName).toBeNull();

    const info = await run({ __sub: 'infos' }, member.id);
    expect(info.text).toContain('À déterminer');
    expect(info.text).toMatch(/<t:\d+:R>/);

    const m = await run({ __sub: 'modifier', serveur: 'EU Duo 42', heure: '21h15' });
    expect(m.text).toContain('Départ collectif modifié');
    expect(m.text).toContain('EU Duo 42');
    const after = await db().wipeDeparture.findFirstOrThrow({ include: { event: true } });
    expect(after.serverName).toBe('EU Duo 42');
    expect(toParisLocal(after.event.startsAt).slice(11)).toBe('21:15');
    // le message Discord (s'il existe) sera réédité : une demande de synchronisation n'est créée que si un salon est configuré
    expect((await run({ __sub: 'modifier', serveur: 'aucun' })).text).toContain('À déterminer');

    expect((await run({ __sub: 'annuler' })).text).toMatch(/confirmer/);
    expect((await db().wipeDeparture.findFirstOrThrow()).status).toBe('SCHEDULED');
    const c1 = await run({ __sub: 'annuler', confirmer: true });
    expect(c1.text).toContain('annulé');
    expect((await db().wipeDeparture.findFirstOrThrow()).status).toBe('CANCELLED');
    expect((await run({ __sub: 'infos' }, member.id)).text).toMatch(/Aucun départ/);

    // Jamais de finances, de session ni de Wipe.
    expect(await db().gameSession.count()).toBe(sessions);
    expect(await db().contribution.count()).toBe(0);
    expect(await db().wipeRequest.count()).toBe(0);
  });

  it('refuse un doublon, une date invalide, une date passée', async () => {
    expect((await run({ __sub: 'planifier', ...inDays(5) })).text).toContain('planifié');
    expect((await run({ __sub: 'planifier', ...inDays(6) })).text).toMatch(/déjà planifié/);
    expect((await run({ __sub: 'planifier', date: '31/02/2027', heure: '20:30' })).text).toMatch(/Date invalide|invalide/);
    expect((await run({ __sub: 'planifier', date: '01/01/2020', heure: '20:30' })).text).toMatch(/futur/);
    expect(await db().wipeDeparture.count()).toBe(1);
  });

  it('rappels par défaut : 24 h, 3 h, 1 h, 15 min, 5 min et au départ', async () => {
    await run({ __sub: 'planifier', ...inDays(5) });
    const offsets = (await db().clanEventReminder.findMany()).map((r) => r.offsetMinutes).sort((a, b) => b - a);
    expect(offsets).toEqual([1440, 180, 60, 15, 5, 0]);
  });

  it('droits recalculés à chaque utilisation : le rôle retiré en cours de route est refusé', async () => {
    await run({ __sub: 'planifier', ...inDays(5) });
    await db().rolePermission.deleteMany({ where: { roleId: R_PLAN, permission: 'departures.plan' } });
    await db().user.update({ where: { discordId: planner.id }, data: { rolesVerifiedAt: null } });
    expect((await run({ __sub: 'annuler', confirmer: true })).text).toMatch(/réservée|droits/);
    expect((await db().wipeDeparture.findFirstOrThrow()).status).toBe('SCHEDULED');
  });

  it('infos exige events.view (en plus de intel.view) ; un membre sans rôle utile est refusé', async () => {
    expect((await run({ __sub: 'infos' }, nobody.id)).text).toMatch(/droits nécessaires/);
    expect((await run({ __sub: 'estimation' }, nobody.id)).text).toMatch(/Wipe estimé/);
    expect((await run({ __sub: 'estimation' }, member.id)).text).toMatch(/Wipe estimé/);
  });

  it('salon configuré : un rôle non « mentionnable » est refusé avant toute création', async () => {
    c.env.fake.addRole('740000000000000301', 'Fermé', 3);
    const ch = '810000000000000555';
    c.env.fake.addChannel(ch, 'departs', []);
    await db().wipeSettings.upsert({ where: { id: 'wipe' }, update: { channelId: ch }, create: { id: 'wipe', channelId: ch } });
    const check = await checkDeparturePublish(c.env.deps.discord, c.env.config.guildId, ch, '740000000000000301');
    expect(check.ok).toBe(false);
    const r = await run({ __sub: 'planifier', ...inDays(5), role: '740000000000000301' });
    expect(r.text).toMatch(/Publication impossible|salon|rôle|ne peut/);
    expect(await db().wipeDeparture.count()).toBe(0);
  });
});
