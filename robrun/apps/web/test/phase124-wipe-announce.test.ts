import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { announceDeparture, planDeparture, processEventDiscordQueue, toParisLocal, type PermissionKey } from '@robrun/core';
import { botPrisma } from '../../../test-support/db';
import { click, person, setupCommands, slash, type Ctx } from './phase4-helpers';

/**
 * PHASE 12.4 — `/wipe annoncer` : publier un départ DÉJÀ créé sur Discord (sans annuler ni perdre les inscriptions), aperçu, confirmation,
 * lien du message, statut, relance d'un envoi échoué, aucun doublon. Sous le vrai rôle `robrun_bot` quand TEST_BOT_DATABASE_URL est défini.
 */
const R_PLAN = '740000000000000401';
const R_VIEW = '740000000000000402';
const CH = '810000000000000601';
const CH2 = '810000000000000602';
const DAY = 86_400_000;
let c: Ctx;
let planner: { id: string };
let viewer: { id: string };
const owner = () => c.env.deps.prisma;
const inDays = (n: number) => {
  const local = toParisLocal(new Date(c.env.deps.now().getTime() + n * DAY));
  const [y, m, d] = local.slice(0, 10).split('-');
  return { date: `${d}/${m}/${y}`, heure: '20:30' };
};
const syncEnv = () => ({
  prisma: c.cmd.prisma,
  discord: c.cmd.discord,
  guildId: c.cmd.guildId,
  siteUrl: c.cmd.siteUrl,
  now: c.cmd.now,
});
const wipe = (opts: Record<string, string | number | boolean>, who = planner.id) => slash(c, 'wipe', who, opts);
const buttonId = (i: Awaited<ReturnType<typeof wipe>>, prefix: string) =>
  i.last.components.flatMap((r) => r.components).find((b) => b.custom_id?.startsWith(prefix))?.custom_id;
const announceOk = (i: Awaited<ReturnType<typeof wipe>>) => buttonId(i, 'wpa:ok:');

beforeEach(async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response('', { status: 503 }))),
  );
  c = await setupCommands();
  c.env.fake.addChannel(CH, 'departs', []);
  c.env.fake.addChannel(CH2, 'autre', []);
  for (const [id, name, pos, perms] of [
    [R_PLAN, 'Planificateur', 25, ['events.view', 'events.respond', 'departures.plan', 'intel.view']],
    [R_VIEW, 'Lecteur', 20, ['events.view', 'intel.view']],
  ] as const) {
    c.env.fake.addRole(id, name, pos);
    await owner().discordRole.create({ data: { id, name, position: pos } });
    await owner().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
  planner = await person(c, 'planificateur', [R_PLAN]);
  viewer = await person(c, 'lecteur', [R_VIEW]);
});
afterEach(() => vi.unstubAllGlobals());

describe('/wipe annoncer', () => {
  it('publie un départ déjà planifié (sans salon configuré) : aperçu, confirmation, lien, boutons, inscriptions conservées', async () => {
    await wipe({ __sub: 'planifier', ...inDays(5), message: 'On part' });
    const dep = await owner().wipeDeparture.findFirstOrThrow();
    expect(await owner().clanEventDiscord.count()).toBe(0); // planifié sans salon : jamais publié
    await owner().clanEventParticipation.create({
      data: { eventId: dep.eventId, memberDiscordId: viewer.id, response: 'PRESENT' },
    });
    const preview = await wipe({ __sub: 'annoncer', salon: CH });
    expect(preview.text).toContain('Aperçu');
    expect(preview.text).toContain(`<#${CH}>`);
    expect(preview.text).toContain('Non publié');
    expect(c.env.fake.messagesIn(CH)).toHaveLength(0); // rien avant confirmation
    expect(await owner().clanEventDiscord.count()).toBe(0);

    const done = await click(c, announceOk(preview), planner.id);
    expect(done.text).toContain('Départ publié sur Discord');
    const row = await owner().clanEventDiscord.findUniqueOrThrow({ where: { eventId: dep.eventId } });
    expect(row.status).toBe('PUBLISHED');
    expect(done.text).toContain(`https://discord.com/channels/${c.cmd.guildId}/${CH}/${row.messageId}`);
    const msgs = c.env.fake.messagesIn(CH);
    expect(msgs).toHaveLength(1);
    const labels = JSON.stringify(msgs[0]?.components);
    for (const l of ['Présent', 'Absent', 'Incertain']) expect(labels).toContain(l);
    // L'inscription existante est conservée et comptée.
    expect(await owner().clanEventParticipation.count({ where: { eventId: dep.eventId, response: 'PRESENT' } })).toBe(1);
    expect(JSON.stringify(msgs[0]?.embeds)).toContain('Présents **1**');
    expect((await owner().wipeDeparture.findFirstOrThrow()).status).toBe('SCHEDULED');
  });

  it('aucun doublon : double clic, seconde commande, autre salon', async () => {
    await wipe({ __sub: 'planifier', ...inDays(5) });
    const preview = await wipe({ __sub: 'annoncer', salon: CH });
    const id = announceOk(preview);
    await Promise.all([click(c, id, planner.id), click(c, id, planner.id)]);
    await click(c, id, planner.id);
    expect(c.env.fake.messagesIn(CH)).toHaveLength(1);
    expect(await owner().clanEventDiscord.count()).toBe(1);
    const again = await wipe({ __sub: 'annoncer', salon: CH2 });
    expect(again.text).toContain('Départ déjà publié');
    expect(announceOk(again)).toBeUndefined();
    expect(c.env.fake.messagesIn(CH2)).toHaveLength(0);
    // Même au niveau du service : un autre salon est refusé.
    const dep = await owner().wipeDeparture.findFirstOrThrow();
    const r = await announceDeparture(
      c.cmd.prisma,
      { discordId: planner.id, username: 'p' },
      dep.eventId,
      { channelId: CH2 },
      c.cmd.now(),
      {
        perms: new Set<PermissionKey>(['departures.plan']),
      },
    );
    expect(r).toMatchObject({ ok: false, code: 'channel_conflict' });
  });

  it('erreur Discord inattendue après l’accusé de réception : réponse explicative, rien de publié (phase 12.8)', async () => {
    await wipe({ __sub: 'planifier', ...inDays(5) });
    const preview = await wipe({ __sub: 'annoncer', salon: CH });
    const realNow = c.cmd.now;
    c.cmd.now = () => {
      throw Object.assign(new Error('Discord en panne'), { status: 503 });
    };
    const res = await click(c, announceOk(preview), planner.id);
    c.cmd.now = realNow;
    expect(res.text).toMatch(/Discord est indisponible/);
    expect(await owner().clanEventDiscord.count()).toBe(0);
  });

  it('envoi échoué : statut en erreur, puis relance qui publie sans doublon', async () => {
    await wipe({ __sub: 'planifier', ...inDays(5) });
    const preview = await wipe({ __sub: 'annoncer', salon: CH });
    c.env.fake.channelWriteErrors.set(CH, { status: 403, code: 50013 });
    const failed = await click(c, announceOk(preview), planner.id);
    expect(failed.text).toMatch(/Publication en erreur|droits/);
    expect((await owner().clanEventDiscord.findFirstOrThrow()).status).toBe('ERROR');
    c.env.fake.channelWriteErrors.delete(CH);
    const retry = await wipe({ __sub: 'annoncer', salon: CH });
    expect(retry.text).toContain('relancer');
    expect(retry.text).toContain('En erreur');
    const ok = await click(c, announceOk(retry), planner.id);
    expect(ok.text).toContain('Départ publié sur Discord');
    expect(c.env.fake.messagesIn(CH)).toHaveLength(1);
    expect(await owner().clanEventDiscord.count()).toBe(1);
  });

  it('une modification du départ met à jour le message publié', async () => {
    await wipe({ __sub: 'planifier', ...inDays(5) });
    await click(c, announceOk(await wipe({ __sub: 'annoncer', salon: CH })), planner.id);
    await wipe({ __sub: 'modifier', serveur: 'EU 42' });
    await processEventDiscordQueue(syncEnv());
    const msgs = c.env.fake.messagesIn(CH);
    expect(msgs).toHaveLength(1);
    expect(JSON.stringify(msgs[0]?.embeds)).toContain('EU 42');
  });

  it('droit departures.plan exigé (commande et bouton) ; /wipe infos reste privé ; aucune finance touchée', async () => {
    await wipe({ __sub: 'planifier', ...inDays(5) });
    const denied = await wipe({ __sub: 'annoncer', salon: CH }, viewer.id);
    expect(denied.text).toMatch(/réservée|droits/);
    expect(await owner().clanEventDiscord.count()).toBe(0);
    const preview = await wipe({ __sub: 'annoncer', salon: CH });
    // Un autre membre ne peut pas utiliser le bouton du planificateur.
    const stolen = await click(c, announceOk(preview), viewer.id);
    expect(stolen.text).toMatch(/réservé/);
    expect(await owner().clanEventDiscord.count()).toBe(0);
    // Droit retiré entre l'aperçu et la confirmation : refus.
    await owner().rolePermission.deleteMany({ where: { roleId: R_PLAN, permission: 'departures.plan' } });
    const late = await click(c, announceOk(preview), planner.id);
    expect(late.text).toMatch(/réservée|droits/);
    expect(await owner().clanEventDiscord.count()).toBe(0);
    expect(c.env.fake.messagesIn(CH)).toHaveLength(0);
    // infos : réponse privée (jamais de publication).
    const infos = await wipe({ __sub: 'infos' }, viewer.id);
    expect(infos.follows).toHaveLength(0);
    expect(await owner().contribution.count()).toBe(0);
  });

  it('annuler le départ : plus d’annonce possible', async () => {
    await wipe({ __sub: 'planifier', ...inDays(5) });
    const preview = await wipe({ __sub: 'annoncer', salon: CH });
    await wipe({ __sub: 'annuler', confirmer: true });
    expect((await click(c, announceOk(preview), planner.id)).text).toMatch(/Aucun départ|annulé/);
    expect(await owner().clanEventDiscord.count()).toBe(0);
  });

  it('service : deux annonces concurrentes ne créent qu’une ligne', async () => {
    const bot = botPrisma();
    const now = c.cmd.now();
    const perms = new Set<PermissionKey>(['departures.plan', 'events.create', 'events.update']);
    const planned = await planDeparture(
      owner(),
      { discordId: planner.id, username: 'p' },
      { startsAt: new Date(now.getTime() + 5 * DAY), serverName: null, region: 'EU', message: '', mentionRoleId: null },
      now,
      { perms, guildId: c.cmd.guildId },
    );
    if (!planned.ok) throw new Error('planification');
    const go = () =>
      announceDeparture(bot, { discordId: planner.id, username: 'p' }, planned.departure.eventId, { channelId: CH }, now, { perms });
    const results = await Promise.all([go(), go(), go()]);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(results.filter((r) => r.ok && r.action === 'queued')).toHaveLength(1);
    expect(await owner().clanEventDiscord.count()).toBe(1);
  });
});
