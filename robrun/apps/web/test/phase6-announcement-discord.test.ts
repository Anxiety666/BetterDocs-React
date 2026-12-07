import { beforeEach, describe, expect, it } from 'vitest';
import { processAnnouncementDiscordQueue } from '@robrun/core';
import {
  handleGetAnnouncementDiscord,
  handlePreviewAnnouncement,
  handlePutAnnouncementDiscord,
  handleRetryDiscord,
} from '@/server/handlers/announcement-discord';
import {
  handleArchiveAnnouncement,
  handleCreateAnnouncement,
  handleListManaged,
  handleUpdateAnnouncement,
} from '@/server/handlers/announcements';
import { GUILD_ID } from './helpers';
import { R, call, json, member, request, setupPhase2, type Env, type LoginResult } from './phase2-helpers';

let env: Env;
const ROLE_CFG = '710000000000000020'; // admin.access + settings.view + settings.manage
const ROLE_CFG_VIEW = '710000000000000021'; // admin.access + settings.view
const CH_PUBLIC = '810000000000000002';
const CH_PRIVATE = '810000000000000001';
const V = 1n << 10n;

beforeEach(async () => {
  env = await setupPhase2();
  const owner = env.deps.prisma;
  for (const [id, perms] of [
    [ROLE_CFG, ['admin.access', 'settings.view', 'settings.manage']],
    [ROLE_CFG_VIEW, ['admin.access', 'settings.view']],
  ] as const) {
    env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 20);
    await owner.discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 20 } });
    await owner.rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
  env.fake.addChannel(CH_PUBLIC, 'general'); // visible de @everyone (permissions de base du faux serveur)
  env.fake.addChannel(CH_PRIVATE, 'etat-major', [
    { id: GUILD_ID, type: 0, allow: '0', deny: String(V) },
    { id: R.TARGET, type: 0, allow: String(V), deny: '0' },
    // Le bot doit voir le salon (surcharge de membre : ignorée par le contrôle de confidentialité).
    { id: env.fake.application.id, type: 1, allow: String(V), deny: '0' },
  ]);
});

const put = (s: LoginResult | null, body: unknown, extra: Parameters<typeof request>[1] = {}) =>
  handlePutAnnouncementDiscord(
    env.deps,
    request('/api/admin/announcement-discord', { method: 'PUT', ...(s ? call(s) : {}), body, ...extra }),
  );
const getCfg = (s: LoginResult) =>
  handleGetAnnouncementDiscord(env.deps, request('/api/admin/announcement-discord', { cookie: s.cookie! }));
const create = (s: LoginResult, body: unknown) =>
  handleCreateAnnouncement(env.deps, request('/api/announcements/manage', { method: 'POST', ...call(s), body }));
const update = (s: LoginResult, id: string, body: unknown) =>
  handleUpdateAnnouncement(env.deps, request(`/api/announcements/manage/${id}`, { method: 'PATCH', ...call(s), body }), id);
const preview = (s: LoginResult | null, body: unknown) =>
  handlePreviewAnnouncement(env.deps, request('/api/announcements/manage/preview', { method: 'POST', ...(s ? call(s) : {}), body }));
const retry = (s: LoginResult, id: string) =>
  handleRetryDiscord(env.deps, request(`/api/announcements/manage/${id}/discord-retry`, { method: 'POST', ...call(s), body: {} }), id);
const sync = () =>
  processAnnouncementDiscordQueue({
    prisma: env.deps.prisma,
    discord: env.deps.discord,
    guildId: GUILD_ID,
    siteUrl: 'https://site.test',
    now: () => new Date(),
  });
const base = { title: 'Réunion', content: 'Ce soir 21 h', importance: 'INFO' };

interface Ann {
  id: string;
  version: number;
  discord: { status: string; lastError: string | null; messageUrl: string | null } | null;
}
const created = async (res: Response) => {
  expect(res.status, await res.clone().text()).toBe(201);
  return (await json<{ announcement: Ann }>(res)).announcement;
};

describe('annonces → Discord : réglage du salon', () => {
  it('lecture : droits settings.view + admin.access ; écriture : settings.manage, CSRF et schéma strict', async () => {
    const cfg = await member(env, 'admin', [ROLE_CFG]);
    const viewer = await member(env, 'lecteur', [ROLE_CFG_VIEW]);
    const none = await member(env, 'rien', [R.PROFILE]);
    expect((await put(null, { channelId: CH_PUBLIC })).status).toBe(401);
    expect((await put(none.session, { channelId: CH_PUBLIC })).status).toBe(403);
    expect((await put(viewer.session, { channelId: CH_PUBLIC })).status).toBe(403);
    expect((await put(cfg.session, { channelId: CH_PUBLIC }, { csrf: 'faux' })).status).toBe(403);
    expect((await put(cfg.session, { channelId: CH_PUBLIC }, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await put(cfg.session, { channelId: CH_PUBLIC, extra: 1 })).status).toBe(400);
    expect((await put(cfg.session, { channelId: 'abc' })).status).toBe(400);
    expect((await getCfg(none.session)).status).toBe(403);
    const asViewer = await json<{ canManage: boolean; channels: { id: string; botCanPost: boolean }[] }>(await getCfg(viewer.session));
    expect(asViewer.canManage).toBe(false);
    expect(asViewer.channels.find((c) => c.id === CH_PUBLIC)?.botCanPost).toBe(true);
    expect((await put(cfg.session, { channelId: CH_PUBLIC })).status).toBe(200);
    expect((await json<{ channelId: string }>(await getCfg(cfg.session))).channelId).toBe(CH_PUBLIC);
    expect(await env.deps.prisma.auditLog.count({ where: { action: 'announcement.discord_channel_set' } })).toBe(1);
  });

  it('refuse un salon où le bot n’a pas les droits strictement nécessaires, ou inexistant', async () => {
    const cfg = await member(env, 'admin', [ROLE_CFG]);
    env.fake.channels.get(CH_PUBLIC)!.overwrites.push({ id: GUILD_ID, type: 0, allow: '0', deny: String(1n << 11n) });
    const r = await put(cfg.session, { channelId: CH_PUBLIC });
    expect(r.status).toBe(409);
    expect((await json<{ message: string }>(r)).message).toContain('Envoyer des messages');
    expect((await put(cfg.session, { channelId: '810000000000009999' })).status).toBe(409);
    expect((await put(cfg.session, { channelId: null })).status).toBe(200);
  });

  it('Discord injoignable : 503 et rien n’est enregistré', async () => {
    const cfg = await member(env, 'admin', [ROLE_CFG]);
    env.fake.down = true;
    expect((await put(cfg.session, { channelId: CH_PUBLIC })).status).toBe(503);
    env.fake.down = false;
    expect((await json<{ channelId: string | null }>(await getCfg(cfg.session))).channelId).toBeNull();
  });
});

describe('annonces → Discord : publication', () => {
  it('sans salon configuré : refus 409 et aucune annonce créée', async () => {
    const m = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    const r = await create(m.session, { ...base, discord: { publish: true } });
    expect(r.status).toBe(409);
    expect((await json<{ erreur: string }>(r)).erreur).toBe('salon_non_configure');
    expect(await env.deps.prisma.announcement.count()).toBe(0);
  });

  it('le client ne choisit jamais le salon ; « site uniquement » ne touche pas Discord', async () => {
    const m = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    await env.deps.prisma.announcementDiscordSettings.create({ data: { id: 'announcements', channelId: CH_PUBLIC } });
    expect((await create(m.session, { ...base, discord: { publish: true, channelId: CH_PUBLIC } })).status).toBe(400);
    const a = await created(await create(m.session, base));
    expect(a.discord).toBeNull();
    const b = await created(await create(m.session, { ...base, discord: { publish: false } }));
    expect(b.discord).toBeNull();
    await sync();
    expect(env.fake.messages.size).toBe(0);
  });

  it('publication réussie : statut en attente puis publié, lien du message, un seul message', async () => {
    const m = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    await env.deps.prisma.announcementDiscordSettings.create({ data: { id: 'announcements', channelId: CH_PUBLIC } });
    const a = await created(await create(m.session, { ...base, discord: { publish: true } }));
    expect(a.discord?.status).toBe('PENDING');
    await sync();
    await sync();
    expect(env.fake.messagesIn(CH_PUBLIC)).toHaveLength(1);
    const list = await json<{ announcements: Ann[] }>(
      await handleListManaged(env.deps, request('/api/announcements/manage?status=all', { cookie: m.session.cookie! })),
    );
    const row = list.announcements.find((x) => x.id === a.id)!;
    expect(row.discord?.status).toBe('PUBLISHED');
    expect(row.discord?.messageUrl).toContain(`/channels/${GUILD_ID}/${CH_PUBLIC}/`);
  });

  it('CONFIDENTIALITÉ : une annonce ciblée est refusée dans un salon accessible à d’autres membres', async () => {
    const m = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    await env.deps.prisma.announcementDiscordSettings.create({ data: { id: 'announcements', channelId: CH_PUBLIC } });
    const r = await create(m.session, { ...base, roleIds: [R.TARGET], discord: { publish: true } });
    expect(r.status).toBe(409);
    expect((await json<{ erreur: string }>(r)).erreur).toBe('publication_discord_refusee');
    expect(await env.deps.prisma.announcement.count()).toBe(0);
    expect(env.fake.messages.size).toBe(0);
    // Même annonce, salon réservé au rôle ciblé : acceptée et publiée.
    await env.deps.prisma.announcementDiscordSettings.update({ where: { id: 'announcements' }, data: { channelId: CH_PRIVATE } });
    const a = await created(await create(m.session, { ...base, roleIds: [R.TARGET], discord: { publish: true } }));
    await sync();
    expect(env.fake.messagesIn(CH_PRIVATE)).toHaveLength(1);
    expect(a.discord?.status).toBe('PENDING');
  });

  it('CONFIDENTIALITÉ : ajouter un ciblage via une modification est refusé si le salon est public', async () => {
    const m = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    await env.deps.prisma.announcementDiscordSettings.create({ data: { id: 'announcements', channelId: CH_PUBLIC } });
    const a = await created(await create(m.session, { ...base, discord: { publish: true } }));
    await sync();
    const r = await update(m.session, a.id, { expectedVersion: a.version, roleIds: [R.TARGET], discord: { publish: true } });
    expect(r.status).toBe(409);
    // Sans redemander la publication, le worker retire le message d'un salon désormais inadapté.
    expect((await update(m.session, a.id, { expectedVersion: a.version, roleIds: [R.TARGET] })).status).toBe(200);
    await sync();
    expect(env.fake.messagesIn(CH_PUBLIC)).toHaveLength(0);
  });

  it('mention : seulement sur demande explicite et pour un rôle autorisé', async () => {
    const m = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    await env.deps.prisma.announcementDiscordSettings.create({ data: { id: 'announcements', channelId: CH_PUBLIC } });
    env.fake.roles.get(R.TARGET)!.mentionable = true;
    // rôle non mentionnable
    expect((await create(m.session, { ...base, discord: { publish: true, mentionRoleId: R.VIEW } })).status).toBe(409);
    // @everyone
    expect((await create(m.session, { ...base, discord: { publish: true, mentionRoleId: GUILD_ID } })).status).toBe(409);
    // OK
    const a = await created(await create(m.session, { ...base, discord: { publish: true, mentionRoleId: R.TARGET } }));
    await sync();
    const msg = env.fake.messagesIn(CH_PUBLIC)[0]!;
    expect(msg.content).toBe(`<@&${R.TARGET}>`);
    expect(msg.allowed_mentions).toEqual({ parse: [], roles: [R.TARGET] });
    expect(a.discord).not.toBeNull();
    // Sans demande : aucune mention
    await created(await create(m.session, { ...base, title: 'Sans ping', discord: { publish: true } }));
    await sync();
    expect(env.fake.messagesIn(CH_PUBLIC).filter((x) => x.content === undefined)).toHaveLength(1);
  });

  it('Discord injoignable : 503, aucune annonce créée (rien d’à moitié fait)', async () => {
    const m = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    await env.deps.prisma.announcementDiscordSettings.create({ data: { id: 'announcements', channelId: CH_PUBLIC } });
    env.fake.down = true;
    const r = await create(m.session, { ...base, discord: { publish: true } });
    env.fake.down = false;
    expect(r.status).toBe(503);
    expect(await env.deps.prisma.announcement.count()).toBe(0);
  });

  it('modification, retrait de Discord et archivage répercutés sur le message', async () => {
    const m = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    await env.deps.prisma.announcementDiscordSettings.create({ data: { id: 'announcements', channelId: CH_PUBLIC } });
    const a = await created(await create(m.session, { ...base, discord: { publish: true } }));
    await sync();
    const u = await update(m.session, a.id, { expectedVersion: a.version, title: 'Nouveau titre' });
    expect(u.status).toBe(200);
    await sync();
    expect(env.fake.messagesIn(CH_PUBLIC)[0]!.edits).toBe(1);
    const v2 = (await json<{ announcement: Ann }>(u)).announcement;
    const off = await update(m.session, v2.id, { expectedVersion: v2.version, discord: { publish: false } });
    expect(off.status).toBe(200);
    await sync();
    expect(env.fake.messagesIn(CH_PUBLIC)).toHaveLength(0);
    const v3 = (await json<{ announcement: Ann }>(off)).announcement;
    const on = await update(m.session, v3.id, { expectedVersion: v3.version, discord: { publish: true } });
    expect(on.status).toBe(200);
    await sync();
    expect(env.fake.messagesIn(CH_PUBLIC)).toHaveLength(1);
    const v4 = (await json<{ announcement: Ann }>(on)).announcement;
    expect(
      (
        await handleArchiveAnnouncement(
          env.deps,
          request(`/api/announcements/manage/${a.id}/archive`, {
            method: 'POST',
            ...call(m.session),
            body: { expectedVersion: v4.version, archived: true },
          }),
          a.id,
        )
      ).status,
    ).toBe(200);
    await sync();
    expect(env.fake.messagesIn(CH_PUBLIC)).toHaveLength(0);
  });
});

describe('annonces → Discord : aperçu et relance', () => {
  it('aperçu : même embed que la publication, verdict du salon, aucune écriture', async () => {
    const m = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    const none = await member(env, 'lecteur', [R.ANN_VIEW]);
    expect((await preview(null, base)).status).toBe(401);
    expect((await preview(none.session, base)).status).toBe(403);
    const noChannel = await json<{ verdict: { state: string } }>(await preview(m.session, base));
    expect(noChannel.verdict.state).toBe('not_configured');
    await env.deps.prisma.announcementDiscordSettings.create({ data: { id: 'announcements', channelId: CH_PUBLIC } });
    const ok = await json<{
      message: { embeds: { title: string; footer: { text: string } }[] };
      verdict: { state: string; warnings: string[] };
      channel: { name: string };
    }>(await preview(m.session, base));
    expect(ok.message.embeds[0]!.title).toBe('Réunion');
    expect(ok.message.embeds[0]!.footer.text).toContain('gestionnaire');
    expect(ok.channel.name).toBe('general');
    expect(ok.verdict).toEqual({ state: 'ok', warnings: ['public_channel'] });
    const refused = await json<{ verdict: { state: string; code: string } }>(await preview(m.session, { ...base, roleIds: [R.TARGET] }));
    expect(refused.verdict).toMatchObject({ state: 'refused', code: 'channel_not_private' });
    expect(env.fake.messages.size).toBe(0);
    expect((await preview(m.session, { ...base, extra: 1 })).status).toBe(400);
    expect(await env.deps.prisma.announcement.count()).toBe(0);
  });

  it('relance : réservée à announcements.update, seulement pour une publication en erreur', async () => {
    const m = await member(env, 'gestionnaire', [R.ANN_MANAGE]);
    const author = await member(env, 'auteur', [R.ANN_CREATE]);
    await env.deps.prisma.announcementDiscordSettings.create({ data: { id: 'announcements', channelId: CH_PUBLIC } });
    const a = await created(await create(m.session, { ...base, discord: { publish: true } }));
    env.fake.channelWriteErrors.set(CH_PUBLIC, { status: 403, code: 50013 });
    await sync();
    expect((await env.deps.prisma.announcementDiscord.findUniqueOrThrow({ where: { announcementId: a.id } })).status).toBe('ERROR');
    expect((await retry(author.session, a.id)).status).toBe(403);
    expect((await retry(m.session, 'a'.repeat(25))).status).toBe(404);
    env.fake.channelWriteErrors.clear();
    expect((await retry(m.session, a.id)).status).toBe(200);
    expect((await retry(m.session, a.id)).status).toBe(409);
    await sync();
    expect(env.fake.messagesIn(CH_PUBLIC)).toHaveLength(1);
    expect((await env.deps.prisma.announcementDiscord.findUniqueOrThrow({ where: { announcementId: a.id } })).status).toBe('PUBLISHED');
  });
});
