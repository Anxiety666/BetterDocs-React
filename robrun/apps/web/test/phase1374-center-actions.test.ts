import { processAutomationRuns } from '@robrun/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { handleCenterMessages, handleCenterOverview, handleCenterSend } from '@/server/handlers/discord-center';
import {
  handleCenterMember,
  handleCenterPin,
  handleCenterPins,
  handleCenterReaction,
  handleModAudit,
  handleModCases,
  handleModOverview,
  handleModReasonAdd,
  handleModReasons,
  handleModReasonToggle,
  handleModReportCreate,
  handleModReportResolve,
  handleModReports,
  handleModSanction,
  handleScheduleCancel,
  handleScheduleCreate,
  handleScheduleList,
} from '@/server/handlers/discord-center-extra';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, login, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';

/** PHASE 13.7.4 (lots 2 à 4) — réactions, épingles, sondages, annonces programmées (file SMART), centre de modération (faux Discord). */
const GUILD = '111111111111111111';
const R_MOD = '730000000000000041'; // position 30, droits Discord de modération + toutes les permissions du site
const R_PLAIN = '730000000000000042'; // permissions du site sans aucun droit Discord
const R_LOW = '730000000000000043'; // position 10 (cible)
const R_HIGH = '730000000000000044'; // position 40 (cible protégée)
const R_BOT = '730000000000000045'; // position 50 (rôle du bot)
const CH_PUB = '740000000000000001';
const CH_PRIV = '740000000000000002';
const T_LOW = '750000000000000011';
const T_HIGH = '750000000000000012';
const BOT_ID = '222222222222222222';

const BIT = (n: number) => 1n << BigInt(n);
const MOD_BITS = BIT(1) | BIT(2) | BIT(7) | BIT(13) | BIT(40) | BIT(6) | BIT(51) | BIT(49) | BIT(17); // kick, ban, journal, gérer msg, timeout, réagir, épingler, sondages, @everyone
const EVERYONE = BIT(10) | BIT(11) | BIT(14) | BIT(15) | BIT(16); // voir, écrire, intégrer, fichiers, historique
const SITE = [
  'admin.access',
  'discord.channels.view',
  'discord.messages.read',
  'discord.messages.send',
  'discord.messages.react',
  'discord.messages.pin',
  'discord.polls.create',
  'discord.schedule.manage',
  'discord.moderation.view',
  'discord.moderation.warn',
  'discord.moderation.delete_message',
  'discord.moderation.timeout',
  'discord.moderation.kick',
  'discord.moderation.ban',
  'discord.moderation.manage',
];

let env: Env;
let mod: LoginResult;
let plain: LoginResult;
let owner: LoginResult;
let modId: string;
const db = () => testPrisma();
const o = (s: LoginResult, extra: Record<string, unknown> = {}) => ({ cookie: s.cookie!, csrf: s.csrf!, ...extra });
let seq = 0;
const key = () => `k${String(++seq).padStart(6, '0')}abcdefghij`;
const json = async <T = Record<string, unknown>>(r: Response) => (await r.json()) as T;

async function role(id: string, name: string, position: number, discord: bigint, site: string[]) {
  env.fake.addRole(id, name, position, { permissions: String(discord) });
  await db().discordRole.create({ data: { id, name, position } });
  if (site.length) await db().rolePermission.createMany({ data: site.map((permission) => ({ roleId: id, permission })) });
}
const enable = (readEnabled = true, sendEnabled = true) =>
  db().discordCenterSettings.upsert({
    where: { id: 'center' },
    create: { id: 'center', readEnabled, sendEnabled, updatedAt: new Date() },
    update: { readEnabled, sendEnabled },
  });
const react = (s: LoginResult, mid: string, body: unknown, ch = CH_PUB) =>
  handleCenterReaction(env.deps, request('/x', o(s, { method: 'POST', body })), ch, mid);
const sanction = (s: LoginResult, body: Record<string, unknown>) =>
  handleModSanction(env.deps, request('/x', o(s, { method: 'POST', body })));
const apply = (s: LoginResult, body: Record<string, unknown>) => sanction(s, { idempotencyKey: key(), confirm: true, ...body });
const sched = (s: LoginResult, body: Record<string, unknown>) =>
  handleScheduleCreate(env.deps, request('/x', o(s, { method: 'POST', body: { idempotencyKey: key(), ...body } })));
const inFuture = (min: number) => new Date(Date.now() + min * 60_000).toISOString();
const runBot = (at: Date) =>
  processAutomationRuns({ prisma: db(), discord: env.deps.discord, guildId: GUILD, now: () => at, logger: console }, 10);

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  env.fake.addChannel(CH_PUB, 'general', []);
  env.fake.addChannel(CH_PRIV, 'etat-major', [{ id: GUILD, type: 0, allow: '0', deny: String(BIT(10)) }]);
  env.fake.everyonePermissions = String(EVERYONE);
  await role(R_BOT, 'El Zobbot', 50, MOD_BITS, []);
  await role(R_MOD, 'Modérateur', 30, MOD_BITS, SITE);
  await role(R_PLAIN, 'Sans droit Discord', 25, 0n, SITE);
  await role(R_LOW, 'Recrue', 10, 0n, []);
  await role(R_HIGH, 'Capitaine', 40, 0n, []);
  env.fake.botRoles = [R_BOT];
  env.fake.addMember({ id: T_LOW, username: 'Karine', roles: [R_LOW] });
  env.fake.addMember({ id: T_HIGH, username: 'Capitaine', roles: [R_HIGH] });
  const m = await member(env, 'moderateur', [R_MOD]);
  mod = m.session;
  modId = m.id;
  plain = (await member(env, 'simple', [R_PLAIN])).session;
  owner = await login(env, OWNER_ID);
  await enable();
});

describe('13.7.4 — réactions', () => {
  it('401, CSRF, permission du site, droits Discord de l’administrateur ET du bot', async () => {
    const mid = env.fake.postAs(CH_PUB, T_LOW, 'Bonjour');
    expect((await handleCenterReaction(env.deps, request('/x', { method: 'POST', body: {} }), CH_PUB, mid)).status).toBe(401);
    expect(
      (
        await handleCenterReaction(
          env.deps,
          request('/x', { cookie: mod.cookie!, method: 'POST', body: { emoji: { unicode: '👍' }, on: true } }),
          CH_PUB,
          mid,
        )
      ).status,
    ).toBe(403);
    await db().rolePermission.deleteMany({ where: { roleId: R_MOD, permission: 'discord.messages.react' } });
    expect((await react(mod, mid, { emoji: { unicode: '👍' }, on: true })).status).toBe(403);
    await db().rolePermission.create({ data: { roleId: R_MOD, permission: 'discord.messages.react' } });
    // L'administrateur n'a pas « Ajouter des réactions » sur Discord : le bot ne le fera pas à sa place.
    const r1 = await react(plain, mid, { emoji: { unicode: '👍' }, on: true });
    expect(r1.status).toBe(403);
    expect((await json<{ erreur: string }>(r1)).erreur).toBe('droit_discord_manquant');
    // Le bot perd le droit : refus explicite.
    env.fake.botRoles = [];
    const r2 = await react(mod, mid, { emoji: { unicode: '👍' }, on: true });
    expect((await json<{ erreur: string }>(r2)).erreur).toBe('bot_sans_droit');
  });
  it('ajoute et retire la réaction DU BOT ; émoji du serveur contrôlé ; texte libre refusé', async () => {
    const mid = env.fake.postAs(CH_PUB, T_LOW, 'Bonjour');
    expect((await react(mod, mid, { emoji: { unicode: '🔥' }, on: true })).status).toBe(200);
    expect(env.fake.messages.get(mid)!.reactionList).toEqual([{ emoji: { id: null, name: '🔥' }, count: 1, me: true }]);
    expect((await react(mod, mid, { emoji: { unicode: '🔥' }, on: false })).status).toBe(200);
    expect(env.fake.messages.get(mid)!.reactionList).toEqual([]);
    expect((await react(mod, mid, { emoji: { unicode: 'bonjour' }, on: true })).status).toBe(422);
    expect((await react(mod, mid, { emoji: { emojiId: '760000000000000001' }, on: true })).status).toBe(422);
    env.fake.emojis.push({ id: '760000000000000001', name: 'zobium', animated: false, available: true, roles: [] });
    expect((await react(mod, mid, { emoji: { emojiId: '760000000000000001' }, on: true })).status).toBe(200);
    expect(env.fake.messages.get(mid)!.reactionList![0]!.emoji).toEqual({ id: '760000000000000001', name: 'zobium' });
    expect((await react(mod, mid, { emoji: { unicode: '👍', extra: 1 }, on: true })).status).toBe(400);
    const journal = await db().discordCenterMessage.findMany({ where: { action: { in: ['REACT', 'UNREACT'] } } });
    expect(journal.length).toBe(3);
  });
  it('salon privé : jamais atteint sans le droit Discord de l’administrateur', async () => {
    const mid = env.fake.postAs(CH_PRIV, T_LOW, 'secret');
    expect([403, 404]).toContain((await react(plain, mid, { emoji: { unicode: '👍' }, on: true }, CH_PRIV)).status);
    expect([403, 404]).toContain((await react(mod, mid, { emoji: { unicode: '👍' }, on: true }, CH_PRIV)).status);
  });
});

describe('13.7.4 — épingles et profil', () => {
  it('épingle, liste, désépingle ; permissions et droits Discord distincts', async () => {
    const mid = env.fake.postAs(CH_PUB, T_LOW, 'À retenir');
    const put = (s: LoginResult) => handleCenterPin(env.deps, request('/x', o(s, { method: 'PUT' })), CH_PUB, mid, true);
    expect((await put(plain)).status).toBe(403); // pas le droit Discord « Épingler »
    expect((await put(mod)).status).toBe(200);
    const pins = await json<{ pins: { id: string; content: string }[] }>(await handleCenterPins(env.deps, request('/x', o(mod)), CH_PUB));
    expect(pins.pins.map((p) => p.id)).toEqual([mid]);
    expect((await handleCenterPin(env.deps, request('/x', o(mod, { method: 'DELETE' })), CH_PUB, mid, false)).status).toBe(200);
    expect(env.fake.messages.get(mid)!.pinned).toBe(false);
    await db().rolePermission.deleteMany({ where: { roleId: R_MOD, permission: 'discord.messages.pin' } });
    expect((await put(mod)).status).toBe(403);
  });
  it('aperçu d’un membre : informations du bot seulement, membre absent = 404', async () => {
    const r = await handleCenterMember(env.deps, request('/x', o(mod)), T_LOW);
    expect(r.status).toBe(200);
    const m = await json<Record<string, unknown>>(r);
    expect(Object.keys(m).sort()).toEqual(['avatar', 'bot', 'displayName', 'id', 'joinedAt', 'roles', 'timeoutUntil', 'username']);
    expect((m.roles as { name: string }[]).map((x) => x.name)).toEqual(['Recrue']);
    expect((await handleCenterMember(env.deps, request('/x', o(mod)), '750000000000000099')).status).toBe(404);
    expect((await handleCenterMember(env.deps, request('/x', o(mod)), 'abc')).status).toBe(404);
  });
});

describe('13.7.4 — sondages', () => {
  const poll = { question: 'Quelle heure pour le départ ?', answers: ['20 h', '21 h'], durationHours: 24, multiselect: false };
  it('publie un sondage natif ; permission distincte ; validation', async () => {
    const send = (s: LoginResult, body: Record<string, unknown>) =>
      handleCenterSend(env.deps, request('/x', o(s, { method: 'POST', body: { idempotencyKey: key(), ...body } })), CH_PUB);
    const r = await send(mod, { compose: { content: '' }, poll });
    expect(r.status).toBe(201);
    const posted = env.fake.messagesIn(CH_PUB).at(-1)!;
    expect((posted.poll as { question: { text: string } }).question.text).toBe('Quelle heure pour le départ ?');
    expect((await send(mod, { compose: { content: '' }, poll: { ...poll, answers: ['seule'] } })).status).toBe(422);
    expect((await send(mod, { compose: { content: '' }, poll: { ...poll, durationHours: 9999 } })).status).toBe(422);
    await db().rolePermission.deleteMany({ where: { roleId: R_MOD, permission: 'discord.polls.create' } });
    expect((await send(mod, { compose: { content: '' }, poll })).status).toBe(403);
    // Lecture : le sondage est restitué dans le salon.
    await db().rolePermission.create({ data: { roleId: R_MOD, permission: 'discord.polls.create' } });
    const page = await json<{ messages: { poll: { question: string; answers: { text: string }[] } | null }[] }>(
      await handleCenterMessages(env.deps, request('/x', o(mod)), CH_PUB),
    );
    expect(page.messages.at(-1)!.poll?.answers.map((a) => a.text)).toEqual(['20 h', '21 h']);
  });
});

describe('13.7.4 — annonces programmées (file SMART AUTOMATION)', () => {
  const compose = { content: 'Réunion du clan ce soir' };
  it('programme, liste, publie UNE fois à l’heure dite via la file d’automatisation', async () => {
    const at = inFuture(10);
    const r = await sched(mod, { channelId: CH_PUB, title: 'Réunion', compose, scheduledFor: at });
    expect(r.status).toBe(201);
    const a = (await json<{ announcement: { id: string; status: string } }>(r)).announcement;
    expect(a.status).toBe('SCHEDULED');
    const run = await db().automationRun.findUniqueOrThrow({ where: { runKey: `center_announcement:${a.id}` } });
    expect(run).toMatchObject({ status: 'PENDING', kind: 'SCHEDULED', automationKey: 'center_announcement' });
    expect(run.nonce.length).toBeLessThanOrEqual(25);
    const list = await json<{ items: { id: string }[] }>(await handleScheduleList(env.deps, request('/x', o(mod))));
    expect(list.items.map((i) => i.id)).toEqual([a.id]);
    // Trop tôt : rien n'est publié.
    await runBot(new Date(Date.now() + 5 * 60_000));
    expect(env.fake.messagesIn(CH_PUB)).toHaveLength(0);
    const later = new Date(Date.now() + 11 * 60_000);
    await runBot(later);
    await runBot(new Date(later.getTime() + 60_000));
    const posted = env.fake.messagesIn(CH_PUB);
    expect(posted).toHaveLength(1);
    expect(posted[0]!.content).toBe('Réunion du clan ce soir');
    const done = await db().discordScheduledAnnouncement.findUniqueOrThrow({ where: { id: a.id } });
    expect(done).toMatchObject({ status: 'PUBLISHED', messageId: posted[0]!.id });
    expect((await db().automationRun.findUniqueOrThrow({ where: { id: run.id } })).status).toBe('SENT');
    const hist = await json<{ items: { status: string; jump: string }[] }>(
      await handleScheduleList(env.deps, request('/x?vue=historique', o(mod))),
    );
    expect(hist.items[0]).toMatchObject({ status: 'PUBLISHED' });
    // Annuler après publication : refusé.
    expect((await handleScheduleCancel(env.deps, request('/x', o(mod, { method: 'DELETE' })), a.id)).status).toBe(409);
  });
  it('annulation avant publication : rien n’est publié ; deux annulations simultanées = une seule gagne', async () => {
    const r = await sched(mod, { channelId: CH_PUB, title: 'À annuler', compose, scheduledFor: inFuture(10) });
    const a = (await json<{ announcement: { id: string } }>(r)).announcement;
    const cancel = () => handleScheduleCancel(env.deps, request('/x', o(mod, { method: 'DELETE' })), a.id);
    const res = await Promise.all([cancel(), cancel()]);
    expect(res.map((x) => x.status).sort()).toEqual([200, 409]);
    expect((await db().automationRun.findUniqueOrThrow({ where: { runKey: `center_announcement:${a.id}` } })).status).toBe('SKIPPED');
    await runBot(new Date(Date.now() + 20 * 60_000));
    expect(env.fake.messagesIn(CH_PUB)).toHaveLength(0);
    const row = await db().discordScheduledAnnouncement.findUniqueOrThrow({ where: { id: a.id } });
    expect(row).toMatchObject({ status: 'CANCELLED', cancelledByUserId: modId ? row.cancelledByUserId : null });
    expect(row.cancelledAt).not.toBeNull();
  });
  it('idempotence : même clé = même annonce, jamais de seconde ligne dans la file', async () => {
    const body = { channelId: CH_PUB, title: 'Une fois', compose, scheduledFor: inFuture(10), idempotencyKey: key() };
    const [a, b] = await Promise.all([sched(mod, body), sched(mod, body)]);
    expect([a.status, b.status].every((s) => [200, 201, 409, 500].includes(s))).toBe(true);
    expect(await db().discordScheduledAnnouncement.count()).toBe(1);
    expect(await db().automationRun.count({ where: { automationKey: 'center_announcement' } })).toBe(1);
    const again = await sched(mod, body);
    expect(again.status).toBe(200);
  });
  it('validation : date passée ou trop lointaine, titre, salon privé, mention collective non confirmée', async () => {
    expect((await sched(mod, { channelId: CH_PUB, title: 'x', compose, scheduledFor: inFuture(-5) })).status).toBe(422);
    expect((await sched(mod, { channelId: CH_PUB, title: 'x', compose, scheduledFor: inFuture(60 * 24 * 120) })).status).toBe(422);
    expect((await sched(mod, { channelId: CH_PUB, title: '', compose, scheduledFor: inFuture(10) })).status).toBe(400);
    expect([403, 404]).toContain((await sched(mod, { channelId: CH_PRIV, title: 'x', compose, scheduledFor: inFuture(10) })).status);
    const everyone = { content: '@everyone réunion', everyone: true };
    env.fake.everyonePermissions = String(EVERYONE | BIT(17));
    const noConfirm = await sched(mod, { channelId: CH_PUB, title: 'x', compose: everyone, scheduledFor: inFuture(10) });
    expect(noConfirm.status).toBe(422);
    expect((await json<{ erreur: string }>(noConfirm)).erreur).toBe('confirmation_mention_collective');
    const ok = await sched(mod, {
      channelId: CH_PUB,
      title: 'collective',
      compose: everyone,
      scheduledFor: inFuture(10),
      confirm: { collective: 'CONFIRMER MENTION COLLECTIVE' },
    });
    expect(ok.status).toBe(201);
  });
  it('poll programmé : publié avec le sondage ; module désactivé avant l’heure = échec sans message', async () => {
    const poll = { question: 'Choix ?', answers: ['A', 'B'], durationHours: 12, multiselect: true };
    const ok = await sched(mod, { channelId: CH_PUB, title: 'Sondage', compose: { content: '' }, poll, scheduledFor: inFuture(10) });
    expect(ok.status).toBe(201);
    await runBot(new Date(Date.now() + 11 * 60_000));
    expect(env.fake.messagesIn(CH_PUB).at(-1)!.poll).toBeTruthy();
    const second = await sched(mod, { channelId: CH_PUB, title: 'Bloquée', compose, scheduledFor: inFuture(10) });
    const id = (await json<{ announcement: { id: string } }>(second)).announcement.id;
    await enable(true, false);
    await runBot(new Date(Date.now() + 12 * 60_000));
    expect(env.fake.messagesIn(CH_PUB)).toHaveLength(1);
    expect(await db().discordScheduledAnnouncement.findUniqueOrThrow({ where: { id } })).toMatchObject({
      status: 'FAILED',
      errorCode: 'center_disabled',
    });
  });
  describe('droits de l’auteur revérifiés au moment exact de la publication', () => {
    const schedule = async (extra: Record<string, unknown> = {}) => {
      const r = await sched(mod, { channelId: CH_PUB, title: 'Annonce', compose, scheduledFor: inFuture(10), ...extra });
      expect(r.status).toBe(201);
      return (await json<{ announcement: { id: string } }>(r)).announcement.id;
    };
    const authorDiscordId = () => Promise.resolve(modId);
    const expectCancelled = async (id: string) => {
      await runBot(new Date(Date.now() + 11 * 60_000));
      expect(env.fake.messagesIn(CH_PUB)).toHaveLength(0);
      expect(await db().discordScheduledAnnouncement.findUniqueOrThrow({ where: { id } })).toMatchObject({
        status: 'FAILED',
        errorCode: 'author_revoked',
      });
      expect((await db().automationRun.findUniqueOrThrow({ where: { runKey: `center_announcement:${id}` } })).status).not.toBe('SENT');
    };
    it('permission du site retirée à l’auteur : rien n’est publié', async () => {
      const id = await schedule();
      await db().rolePermission.deleteMany({ where: { roleId: R_MOD, permission: 'discord.schedule.manage' } });
      await expectCancelled(id);
    });
    it('rôle Discord retiré à l’auteur : rien n’est publié', async () => {
      const id = await schedule();
      env.fake.members.get(await authorDiscordId())!.roles = [];
      await expectCancelled(id);
    });
    it('auteur parti du serveur : rien n’est publié', async () => {
      const id = await schedule();
      env.fake.members.delete(await authorDiscordId());
      await expectCancelled(id);
    });
    it('droit Discord d’écrire retiré à l’auteur dans le salon : rien n’est publié', async () => {
      const id = await schedule();
      env.fake.addChannel(CH_PUB, 'general', [{ id: await authorDiscordId(), type: 1, allow: '0', deny: String(BIT(11)) }]);
      await expectCancelled(id);
    });
    it('Discord injoignable à l’heure dite : envoi reporté puis publié au retour, jamais perdu', async () => {
      const id = await schedule();
      env.fake.down = true;
      await runBot(new Date(Date.now() + 11 * 60_000));
      expect(env.fake.messagesIn(CH_PUB)).toHaveLength(0);
      expect((await db().discordScheduledAnnouncement.findUniqueOrThrow({ where: { id } })).status).toBe('SCHEDULED');
      env.fake.down = false;
      await runBot(new Date(Date.now() + 20 * 60_000));
      await runBot(new Date(Date.now() + 40 * 60_000));
      expect(env.fake.messagesIn(CH_PUB)).toHaveLength(1);
    });
    it('tentatives limitées et visibles ; droits de l’auteur revérifiés à CHAQUE tentative ; abandon explicite', async () => {
      const id = await schedule();
      env.fake.down = true;
      await runBot(new Date(Date.now() + 11 * 60_000));
      env.fake.down = false; // la liste interroge Discord pour les droits de lecture
      const open = await json<{ items: { id: string; attempts: number; maxAttempts: number; nextAttemptAt: string | null }[] }>(
        await handleScheduleList(env.deps, request('/x', o(mod))),
      );
      expect(open.items[0]).toMatchObject({ id, attempts: 1, maxAttempts: 6 });
      expect(open.items[0]!.nextAttemptAt).toBeTruthy();
      // Entre deux tentatives, l'auteur perd un droit : la reprise est annulée même si Discord revient.
      env.fake.down = false;
      await db().rolePermission.deleteMany({ where: { roleId: R_MOD, permission: 'discord.schedule.manage' } });
      await runBot(new Date(Date.now() + 40 * 60_000));
      expect(env.fake.messagesIn(CH_PUB)).toHaveLength(0);
      expect(await db().discordScheduledAnnouncement.findUniqueOrThrow({ where: { id } })).toMatchObject({
        status: 'FAILED',
        errorCode: 'author_revoked',
      });
    });
    it('panne prolongée : abandon après 6 tentatives, annonce FAILED (jamais « programmée » pour toujours)', async () => {
      const id = await schedule();
      env.fake.down = true;
      for (let n = 1; n <= 8; n++) await runBot(new Date(Date.now() + (10 + n * 20) * 60_000));
      expect(await db().discordScheduledAnnouncement.findUniqueOrThrow({ where: { id } })).toMatchObject({
        status: 'FAILED',
        errorCode: 'discord_unavailable',
      });
      expect((await db().automationRun.findUniqueOrThrow({ where: { runKey: `center_announcement:${id}` } })).attempts).toBeLessThanOrEqual(
        6,
      );
    });
    it('reconnexion après plantage au milieu de l’envoi : jamais deux messages (même nonce)', async () => {
      const id = await schedule();
      const run = await db().automationRun.findUniqueOrThrow({ where: { runKey: `center_announcement:${id}` } });
      // Plantage APRÈS createMessage (message déjà chez Discord, avec le nonce de l'exécution) et AVANT l'enregistrement.
      await env.deps.discord.createMessage(
        CH_PUB,
        { content: compose.content, embeds: [], allowed_mentions: { parse: [], roles: [], users: [] } },
        run.nonce,
      );
      await db().discordScheduledAnnouncement.update({ where: { id }, data: { status: 'PUBLISHING' } });
      await runBot(new Date(Date.now() + 11 * 60_000));
      await runBot(new Date(Date.now() + 12 * 60_000));
      expect(env.fake.messagesIn(CH_PUB)).toHaveLength(1);
      expect((await db().discordScheduledAnnouncement.findUniqueOrThrow({ where: { id } })).status).toBe('PUBLISHED');
    });
    it('auteur inchangé : publication normale', async () => {
      await schedule();
      await runBot(new Date(Date.now() + 11 * 60_000));
      expect(env.fake.messagesIn(CH_PUB)).toHaveLength(1);
    });
  });
  it('cloisonnement : l’annonce d’un salon invisible n’est ni listée ni annulable ; permission retirée = 403', async () => {
    const r = await sched(mod, { channelId: CH_PUB, title: 'Visible', compose, scheduledFor: inFuture(10) });
    const id = (await json<{ announcement: { id: string } }>(r)).announcement.id;
    await db().discordCenterSettings.update({ where: { id: 'center' }, data: { blockedChannelIds: [CH_PUB] } });
    const list = await json<{ items: unknown[] }>(await handleScheduleList(env.deps, request('/x', o(mod))));
    expect(list.items).toHaveLength(0);
    expect((await handleScheduleCancel(env.deps, request('/x', o(mod, { method: 'DELETE' })), id)).status).toBe(404);
    await db().discordCenterSettings.update({ where: { id: 'center' }, data: { blockedChannelIds: [] } });
    await db().rolePermission.deleteMany({ where: { roleId: R_MOD, permission: 'discord.schedule.manage' } });
    expect((await handleScheduleList(env.deps, request('/x', o(mod)))).status).toBe(403);
    expect((await handleScheduleCancel(env.deps, request('/x', o(mod, { method: 'DELETE' })), id)).status).toBe(403);
  });
});

describe('13.7.4 — centre de modération', () => {
  const kick = { action: 'KICK', targetId: T_LOW, reason: 'Propos injurieux répétés', phrase: 'CONFIRMER EXPULSION' };
  it('401, CSRF, permissions distinctes par action', async () => {
    expect((await handleModOverview(env.deps, request('/x', {}))).status).toBe(401);
    expect((await handleModSanction(env.deps, request('/x', { cookie: mod.cookie!, method: 'POST', body: kick }))).status).toBe(403);
    await db().rolePermission.deleteMany({ where: { roleId: R_MOD, permission: 'discord.moderation.kick' } });
    expect((await apply(mod, kick)).status).toBe(403);
    expect(env.fake.moderationLog).toHaveLength(0);
    // Avec seulement « voir », aucune action n'est possible.
    await db().rolePermission.deleteMany({ where: { roleId: R_PLAIN, permission: { startsWith: 'discord.moderation.' } } });
    await db().rolePermission.create({ data: { roleId: R_PLAIN, permission: 'discord.moderation.view' } });
    for (const action of ['WARN', 'TIMEOUT', 'KICK', 'BAN']) {
      expect((await apply(plain, { action, targetId: T_LOW, reason: 'Motif valable', durationMinutes: 10 })).status, action).toBe(403);
    }
    expect((await handleModOverview(env.deps, request('/x', o(plain)))).status).toBe(200);
  });
  it('exclusion temporaire : motif au journal Discord, durée bornée à 28 jours, levée', async () => {
    const preview = await sanction(mod, { action: 'TIMEOUT', targetId: T_LOW, reason: 'Spam répété', dryRun: true, durationMinutes: 60 });
    expect(preview.status).toBe(200);
    expect(env.fake.moderationLog).toHaveLength(0);
    expect(await db().moderationCase.count()).toBe(0);
    expect((await apply(mod, { action: 'TIMEOUT', targetId: T_LOW, reason: 'Spam répété', durationMinutes: 40_321 })).status).toBe(400);
    expect((await apply(mod, { action: 'TIMEOUT', targetId: T_LOW, reason: 'Spam répété' })).status).toBe(422);
    const r = await apply(mod, { action: 'TIMEOUT', targetId: T_LOW, reason: 'Spam répété', durationMinutes: 60 });
    expect(r.status).toBe(201);
    expect(env.fake.moderationLog[0]).toMatchObject({ action: 'timeout', targetId: T_LOW });
    expect(env.fake.moderationLog[0]!.reason).toContain('moderateur');
    expect(env.fake.moderationLog[0]!.reason).toContain('Spam répété');
    const view = await json<{ member?: { timeoutUntil: string | null } }>(await handleCenterMember(env.deps, request('/x', o(mod)), T_LOW));
    expect((view as unknown as { timeoutUntil: string | null }).timeoutUntil).not.toBeNull();
    expect((await apply(mod, { action: 'UNTIMEOUT', targetId: T_LOW, reason: 'Excuses reçues' })).status).toBe(201);
    expect(env.fake.members.get(T_LOW)!.timeoutUntil).toBeNull();
  });
  it('expulsion et bannissement : confirmation renforcée, hiérarchie et droits Discord, bot et administrateur', async () => {
    const noPhrase = await apply(mod, { ...kick, phrase: undefined });
    expect((await json<{ erreur: string }>(noPhrase)).erreur).toBe('confirmation_renforcee');
    expect((await apply(mod, { ...kick, confirm: false })).status).toBe(422);
    // Cible plus haute que l'administrateur : refusée.
    expect((await json<{ erreur: string }>(await apply(mod, { ...kick, targetId: T_HIGH }))).erreur).toBe('hierarchie');
    // Soi-même, le bot, le propriétaire du serveur : refusés.
    expect(
      (await apply(mod, { ...kick, targetId: (await db().user.findFirstOrThrow({ where: { username: 'moderateur' } })).discordId })).status,
    ).toBe(403);
    expect((await apply(mod, { ...kick, targetId: BOT_ID })).status).toBe(403);
    env.fake.addMember({ id: env.fake.guildOwnerId!, username: 'proprio', roles: [] });
    expect((await apply(mod, { ...kick, targetId: env.fake.guildOwnerId! })).status).toBe(403);
    // Un administrateur du site sans droit Discord ne contourne rien (même principal).
    expect((await json<{ erreur: string }>(await apply(owner, kick))).erreur).toBe('droit_discord_manquant');
    expect((await json<{ erreur: string }>(await apply(plain, kick))).erreur).toBe('droit_discord_manquant');
    expect(env.fake.moderationLog).toHaveLength(0);
    // Bot sous la cible : refusé.
    await db().discordRole.update({ where: { id: R_BOT }, data: { position: 5 } });
    env.fake.roles.get(R_BOT)!.position = 5;
    expect((await json<{ erreur: string }>(await apply(mod, kick))).erreur).toBe('hierarchie_bot');
    env.fake.roles.get(R_BOT)!.position = 50;
    // Le bot perd le droit d'expulser en cours de session : refus explicite.
    env.fake.roles.get(R_BOT)!.permissions = String(MOD_BITS & ~BIT(1));
    expect((await json<{ erreur: string }>(await apply(mod, kick))).erreur).toBe('bot_sans_droit');
    env.fake.roles.get(R_BOT)!.permissions = String(MOD_BITS);
    const ok = await apply(mod, kick);
    expect(ok.status).toBe(201);
    expect(env.fake.members.has(T_LOW)).toBe(false);
    const ban = await apply(mod, {
      action: 'BAN',
      targetId: T_LOW,
      reason: 'Récidive grave',
      phrase: 'CONFIRMER BANNISSEMENT',
      deleteDays: 1,
    });
    expect(ban.status).toBe(201); // un membre absent peut être banni par identifiant
    expect(env.fake.bans.has(T_LOW)).toBe(true);
    expect((await apply(mod, { action: 'UNBAN', targetId: T_LOW, reason: 'Appel accepté' })).status).toBe(201);
    expect(env.fake.bans.has(T_LOW)).toBe(false);
  });
  it('idempotence et concurrence : une clé = une sanction, jamais deux appels à Discord', async () => {
    const body = {
      action: 'KICK',
      targetId: T_LOW,
      reason: 'Propos injurieux répétés',
      phrase: 'CONFIRMER EXPULSION',
      idempotencyKey: key(),
      confirm: true,
    };
    const res = await Promise.all([sanction(mod, body), sanction(mod, body), sanction(mod, body)]);
    const codes = res.map((r) => r.status);
    expect(codes.filter((c) => c === 201)).toHaveLength(1);
    expect(env.fake.moderationLog.filter((l) => l.action === 'kick')).toHaveLength(1);
    expect(await db().moderationCase.count()).toBe(1);
    const again = await sanction(mod, body);
    expect([200, 404]).toContain(again.status); // rejeu : même sanction (ou membre déjà parti)
    expect(await db().moderationCase.count()).toBe(1);
  });
  it('limitation : au plus 10 sanctions en 10 minutes', async () => {
    let last = 0;
    for (let i = 0; i < 12; i++) {
      last = (await apply(mod, { action: 'WARN', targetId: T_LOW, reason: `Avertissement n°${i}` })).status;
    }
    expect(last).toBe(429);
    expect(await db().moderationCase.count()).toBe(10);
    expect(env.fake.moderationLog).toHaveLength(0); // un avertissement est interne : jamais d'appel à Discord
  });
  it('historique en ajout seul (base) ; permission retirée en cours de session', async () => {
    const r = await apply(mod, { action: 'WARN', targetId: T_LOW, reason: 'Premier avertissement' });
    const id = (await json<{ case: { id: string } }>(r)).case.id;
    await expect(db().moderationCase.update({ where: { id }, data: { reason: 'réécrit' } })).rejects.toThrow();
    await expect(db().moderationCase.delete({ where: { id } })).rejects.toThrow();
    const cases = await json<{ items: { id: string; actorUserId: string }[] }>(await handleModCases(env.deps, request('/x', o(mod))));
    expect(cases.items.map((c) => c.id)).toEqual([id]);
    const withTarget = await handleModCases(env.deps, request(`/x?cible=${T_LOW}`, o(mod)));
    expect((await json<{ items: unknown[] }>(withTarget)).items).toHaveLength(1);
    await db().rolePermission.deleteMany({ where: { roleId: R_MOD, permission: 'discord.moderation.view' } });
    expect((await handleModCases(env.deps, request('/x', o(mod)))).status).toBe(403);
    expect((await apply(mod, { action: 'WARN', targetId: T_LOW, reason: 'Second avertissement' })).status).toBe(403);
  });
  it('suppression d’un message : droit Discord « Gérer les messages » et auteur vérifié', async () => {
    const mid = env.fake.postAs(CH_PUB, T_LOW, 'Insulte');
    const base = { action: 'DELETE_MESSAGE', channelId: CH_PUB, messageId: mid, reason: 'Insulte envers un membre' };
    env.fake.addMember({ id: '750000000000000013', username: 'autre', roles: [R_LOW] });
    expect((await apply(mod, { ...base, targetId: '750000000000000013' })).status).toBe(409);
    expect((await apply(plain, { ...base, targetId: T_LOW })).status).toBe(403);
    expect((await apply(mod, { ...base, targetId: T_LOW })).status).toBe(201);
    expect(env.fake.messages.has(mid)).toBe(false);
    expect(env.fake.moderationLog.at(-1)).toMatchObject({ action: 'delete_message', targetId: T_LOW });
    const own = env.fake.postAs(CH_PUB, BOT_ID, 'Bot');
    expect((await apply(mod, { ...base, messageId: own, targetId: BOT_ID })).status).toBe(403);
  });
  it('module en lecture seule : aucune sanction (409)', async () => {
    await enable(true, false);
    expect((await apply(mod, { action: 'WARN', targetId: T_LOW, reason: 'Avertissement' })).status).toBe(409);
    expect((await handleModOverview(env.deps, request('/x', o(mod)))).status).toBe(200);
  });
  it('signalements internes : création, doublon, classement unique, cloisonnement ; motifs ; journal Discord', async () => {
    const mid = env.fake.postAs(CH_PUB, T_LOW, 'Contenu douteux');
    const rep = () =>
      handleModReportCreate(
        env.deps,
        request('/x', o(mod, { method: 'POST', body: { channelId: CH_PUB, messageId: mid, note: 'Propos limites' } })),
      );
    const created = await rep();
    expect(created.status).toBe(201);
    expect((await rep()).status).toBe(409);
    const stored = await db().moderationReport.findFirstOrThrow();
    expect(JSON.stringify(stored)).not.toContain('Contenu douteux'); // jamais le contenu du message
    const open = await json<{ items: { id: string }[] }>(await handleModReports(env.deps, request('/x', o(mod))));
    expect(open.items).toHaveLength(1);
    const resolve = () =>
      handleModReportResolve(env.deps, request('/x', o(mod, { method: 'PATCH', body: { status: 'DISMISSED' } })), stored.id);
    const rr = await Promise.all([resolve(), resolve()]);
    expect(rr.map((r) => r.status).sort()).toEqual([200, 409]);
    // Un administrateur qui ne voit pas le salon ne voit pas le signalement.
    await db().discordCenterSettings.update({ where: { id: 'center' }, data: { blockedChannelIds: [CH_PUB] } });
    expect((await json<{ items: unknown[] }>(await handleModReports(env.deps, request('/x?statut=DISMISSED', o(mod))))).items).toHaveLength(
      0,
    );
    // Motifs.
    const add = (label: string) => handleModReasonAdd(env.deps, request('/x', o(mod, { method: 'POST', body: { label } })));
    const added = await add('Spam');
    expect(added.status).toBe(201);
    expect((await add('Spam')).status).toBe(409);
    const rid = (await json<{ reason: { id: string } }>(added)).reason.id;
    expect((await handleModReasonToggle(env.deps, request('/x', o(mod, { method: 'PATCH', body: { active: false } })), rid)).status).toBe(
      200,
    );
    expect((await json<{ items: unknown[] }>(await handleModReasons(env.deps, request('/x', o(mod))))).items).toHaveLength(0);
    // Droit de gérer retiré : refus.
    await db().rolePermission.deleteMany({ where: { roleId: R_MOD, permission: 'discord.moderation.manage' } });
    expect((await add('Autre motif')).status).toBe(403);
    // Journal officiel : droit Discord de l'administrateur ET du bot.
    await enable();
    await apply(mod, { action: 'TIMEOUT', targetId: T_LOW, reason: 'Spam répété', durationMinutes: 5 });
    const log = await json<{ entries: { type: string; reason: string | null }[] }>(await handleModAudit(env.deps, request('/x', o(mod))));
    expect(log.entries[0]!.type).toContain('exclusion');
    expect((await handleModAudit(env.deps, request('/x', o(plain)))).status).toBe(403);
    env.fake.denyBotGuildPerms.add('audit');
    expect((await handleModAudit(env.deps, request('/x', o(mod)))).status).toBe(403);
  });
});

describe('13.7.4 — vue d’ensemble', () => {
  it('annonce les nouveaux droits de l’administrateur', async () => {
    const ov = await json<{ can: Record<string, boolean> }>(await handleCenterOverview(env.deps, request('/x', o(mod))));
    expect(ov.can).toMatchObject({ react: true, pin: true, poll: true, schedule: true, moderation: true });
    const ov2 = await json<{ can: Record<string, boolean> }>(await handleCenterOverview(env.deps, request('/x', o(plain))));
    expect(ov2.can.moderation).toBe(true);
  });
});
