import { beforeEach, describe, expect, it } from 'vitest';
import {
  eventsFromPacket,
  purgeCenterEvents,
  recordCenterEvents,
  gatewayLive,
  getCenterPrefs,
  markRead,
  MAX_FAVORITES,
  setCenterFavorite,
} from '@robrun/core';
import { handleCenterInbox, handleCenterPrefsGet, handleCenterPrefsPut, handleCenterStream } from '@/server/handlers/discord-center-live';
import { handleCenterOverview } from '@/server/handlers/discord-center';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';

/** PHASE 13.7.4 — temps réel du DISCORD CONTROL CENTER : notifications d'identifiants, autorisation par diffusion, repli, préférences. */
const GUILD = '111111111111111111';
const R_READ = '730000000000000012';
const R_NONE = '730000000000000015';
const CH_PUB = '740000000000000001';
const CH_PRIV = '740000000000000002';
const MSG = '760000000000000001';
const BOT = '770000000000000001';
const VIEW = 1024n;
const NO_EVERYONE = 1024n | 2048n | 16384n | 32768n | 65536n;
const BASE = ['admin.access', 'discord.channels.view'];

let env: Env;
let reader: LoginResult;
const db = () => testPrisma();
const o = (s: LoginResult, extra: Record<string, unknown> = {}) => ({ cookie: s.cookie!, csrf: s.csrf!, ...extra });

async function role(id: string, name: string, perms: string[]) {
  env.fake.addRole(id, name, 20);
  await db().discordRole.create({ data: { id, name, position: 20 } });
  await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
}
const ev = (kind: string, channelId: string | null, messageId: string | null = null) => ({ kind, channelId, messageId });
const push = (rows: ReturnType<typeof ev>[]) => db().discordCenterEvent.createMany({ data: rows });

/** Lit le flux jusqu'à ce que `done(texte)` soit vrai (ou `ms` écoulées) puis l'annule. */
async function collect(res: Response, done: (text: string) => boolean, ms = 4_000): Promise<string> {
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let text = '';
  const end = Date.now() + ms;
  let pending: Promise<ReadableStreamReadResult<Uint8Array>> | null = null;
  while (Date.now() < end && !done(text)) {
    pending ??= reader.read(); // une seule lecture en cours : aucun fragment n'est perdu entre deux tours
    const r = await Promise.race([pending, new Promise<null>((ok) => setTimeout(() => ok(null), 100))]);
    if (r === null) continue;
    pending = null;
    if (r.value) text += dec.decode(r.value);
    if (r.done) break;
  }
  await reader.cancel().catch(() => undefined);
  return text;
}
const fast = { tickMs: 50, recheckMs: 60_000, keepAliveMs: 60_000 };
/** `from` = point de reprise (équivalent de l'en-tête `Last-Event-ID`, que l'aide de requête des tests ne transmet pas). */
const stream = (s: LoginResult | null, opts: Record<string, unknown> = {}, from?: { 'last-event-id': string }) =>
  handleCenterStream(env.deps, request(from ? `/x?after=${from['last-event-id']}` : '/x', s ? o(s) : {}), { ...fast, ...opts });

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  env.fake.addChannel(CH_PUB, 'general', []);
  env.fake.addChannel(CH_PRIV, 'etat-major', [{ id: GUILD, type: 0, allow: '0', deny: String(VIEW) }]);
  env.fake.everyonePermissions = String(NO_EVERYONE);
  env.fake.botRoles = [];
  await role(R_READ, 'Lire', [...BASE, 'discord.messages.read']);
  await role(R_NONE, 'Voir seulement', BASE);
  reader = (await member(env, 'lecteur', [R_READ])).session;
  await db().discordCenterSettings.upsert({
    where: { id: 'center' },
    create: { id: 'center', readEnabled: true, sendEnabled: true, updatedAt: new Date() },
    update: { readEnabled: true },
  });
});

describe('13.7.4 — paquets de la passerelle → notifications d’identifiants', () => {
  const opts = { guildId: GUILD, botUserId: BOT };
  it('ne retient que des identifiants (jamais de contenu) et ignore autres serveurs / messages privés', () => {
    const create = { guild_id: GUILD, channel_id: CH_PUB, id: MSG, content: 'secret', author: { id: '1' }, attachments: [{ url: 'x' }] };
    const rows = eventsFromPacket('MESSAGE_CREATE', create, opts);
    expect(rows).toEqual([{ kind: 'CREATE', channelId: CH_PUB, messageId: MSG }]);
    expect(JSON.stringify(rows)).not.toContain('secret');
    expect(eventsFromPacket('MESSAGE_CREATE', { ...create, guild_id: '999999999999999999' }, opts)).toEqual([]);
    expect(eventsFromPacket('MESSAGE_CREATE', { ...create, guild_id: undefined }, opts)).toEqual([]); // message privé
    expect(eventsFromPacket('MESSAGE_CREATE', { ...create, channel_id: 'abc' }, opts)).toEqual([]);
  });
  it('détecte les mentions et réponses à El Zobbot (jamais ses propres messages)', () => {
    const base = { guild_id: GUILD, channel_id: CH_PUB, id: MSG, author: { id: '5' } };
    expect(eventsFromPacket('MESSAGE_CREATE', { ...base, mentions: [{ id: BOT }] }, opts).map((r) => r.kind)).toEqual([
      'CREATE',
      'MENTION',
    ]);
    expect(eventsFromPacket('MESSAGE_CREATE', { ...base, referenced_message: { author: { id: BOT } } }, opts).map((r) => r.kind)).toEqual([
      'CREATE',
      'MENTION',
    ]);
    expect(eventsFromPacket('MESSAGE_CREATE', { ...base, author: { id: BOT }, mentions: [{ id: BOT }] }, opts).map((r) => r.kind)).toEqual([
      'CREATE',
    ]);
  });
  it('modifications, suppressions, réactions', () => {
    const d = { guild_id: GUILD, channel_id: CH_PUB };
    expect(eventsFromPacket('MESSAGE_UPDATE', { ...d, id: MSG }, opts)[0]?.kind).toBe('UPDATE');
    expect(eventsFromPacket('MESSAGE_DELETE', { ...d, id: MSG }, opts)[0]?.kind).toBe('DELETE');
    expect(eventsFromPacket('MESSAGE_DELETE_BULK', { ...d, ids: [MSG] }, opts)[0]).toEqual({
      kind: 'BULK_DELETE',
      channelId: CH_PUB,
      messageId: null,
    });
    for (const t of ['MESSAGE_REACTION_ADD', 'MESSAGE_REACTION_REMOVE', 'MESSAGE_REACTION_REMOVE_ALL', 'MESSAGE_REACTION_REMOVE_EMOJI'])
      expect(eventsFromPacket(t, { ...d, message_id: MSG, user_id: '9' }, opts)[0]?.kind, t).toBe('REACTION');
    expect(eventsFromPacket('TYPING_START', d, opts)).toEqual([]);
  });
});

describe('13.7.4 — rétention et signal de vie', () => {
  it('purge par type : ordinaires 15 min, signaux 5 min, mentions 7 jours', async () => {
    const now = new Date('2027-05-20T12:00:00Z');
    const at = (min: number) => new Date(now.getTime() - min * 60_000);
    await db().discordCenterEvent.createMany({
      data: [
        { kind: 'CREATE', channelId: CH_PUB, messageId: MSG, createdAt: at(20) },
        { kind: 'CREATE', channelId: CH_PUB, messageId: MSG, createdAt: at(5) },
        { kind: 'PING', createdAt: at(6) },
        { kind: 'MENTION', channelId: CH_PUB, messageId: MSG, createdAt: at(60 * 24 * 3) },
        { kind: 'MENTION', channelId: CH_PUB, messageId: MSG, createdAt: at(60 * 24 * 8) },
      ],
    });
    expect(await purgeCenterEvents(db(), now)).toBe(3);
    expect(await db().discordCenterEvent.count()).toBe(2);
  });
  it('gatewayLive : actif seulement après un signal de vie récent', async () => {
    const now = new Date('2027-05-20T12:00:00Z');
    expect(await gatewayLive(db(), now)).toBe(false);
    await db().discordCenterEvent.create({ data: { kind: 'PING', createdAt: new Date(now.getTime() - 30_000) } });
    expect(await gatewayLive(db(), now)).toBe(true);
    expect(await gatewayLive(db(), new Date(now.getTime() + 120_000))).toBe(false);
  });
  it('la table refuse tout identifiant malformé (contrainte base)', async () => {
    await expect(recordCenterEvents(db(), [{ kind: 'CREATE', channelId: 'pas-un-id', messageId: null }])).rejects.toThrow();
  });
});

describe('13.7.4 — flux SSE : accès et autorisation de chaque diffusion', () => {
  it('401 sans session ; 403 sans la permission de lecture ; 200 text/event-stream sinon', async () => {
    expect((await stream(null)).status).toBe(401);
    const none = (await member(env, 'voyeur', [R_NONE])).session;
    expect((await stream(none)).status).toBe(403);
    const ok = await stream(reader);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toContain('text/event-stream');
    expect(ok.headers.get('cache-control')).toContain('no-store');
    await ok.body!.cancel();
  });
  it('diffuse les salons lisibles, JAMAIS un salon privé, et n’expose que des identifiants', async () => {
    const res = await stream(reader, {}, { 'last-event-id': '0' });
    await push([ev('CREATE', CH_PRIV, MSG), ev('CREATE', CH_PUB, MSG), ev('REACTION', CH_PUB, MSG)]);
    const text = await collect(res, (t) => t.includes('REACTION'));
    expect(text).toContain('"kind":"CREATE"');
    expect(text).toContain(CH_PUB);
    expect(text).not.toContain(CH_PRIV);
    expect(text).not.toMatch(/content|author|attachments/);
  });
  it('un salon exclu par l’administration n’est plus diffusé', async () => {
    await db().discordCenterSettings.update({ where: { id: 'center' }, data: { blockedChannelIds: [CH_PUB] } });
    const res = await stream(reader, {}, { 'last-event-id': '0' });
    await push([ev('CREATE', CH_PUB, MSG), ev('PING', null)]);
    const text = await collect(res, () => false, 700);
    expect(text).not.toContain('"kind":"CREATE"');
  });
  it('lecture désactivée par l’administration : plus rien n’est diffusé', async () => {
    await db().discordCenterSettings.update({ where: { id: 'center' }, data: { readEnabled: false } });
    const res = await stream(reader, {}, { 'last-event-id': '0' });
    await push([ev('CREATE', CH_PUB, MSG)]);
    expect(await collect(res, () => false, 700)).not.toContain('"kind":"CREATE"');
  });
  it('droit retiré en cours de session : le flux se ferme (« revoked ») au contrôle suivant', async () => {
    const res = await stream(reader, { recheckMs: 100 }, { 'last-event-id': '0' });
    await db().rolePermission.deleteMany({ where: { roleId: R_READ, permission: 'discord.messages.read' } });
    const text = await collect(res, (t) => t.includes('event: revoked'), 5_000);
    expect(text).toContain('event: revoked');
    await push([ev('CREATE', CH_PUB, MSG)]);
  });
  it('un flux dure au plus maxMs puis annonce « bye » (le client se reconnecte)', async () => {
    const res = await stream(reader, { maxMs: 300 });
    expect(await collect(res, (t) => t.includes('event: bye'), 4_000)).toContain('event: bye');
  });
  it('au plus trois flux simultanés par administrateur (429), le quota se libère à la fermeture', async () => {
    const open: Response[] = [];
    for (let i = 0; i < 3; i++) open.push(await stream(reader));
    const refused = await stream(reader);
    expect(refused.status).toBe(429);
    await open[0]!.body!.cancel();
    const again = await stream(reader);
    expect(again.status).toBe(200);
    await again.body!.cancel();
    for (const r of open.slice(1)) await r.body!.cancel();
  });
  it('événements manquants (écart de rétention) ou signal RESYNC du bot : « resync » envoyé', async () => {
    await push([ev('CREATE', CH_PUB, MSG), ev('CREATE', CH_PUB, MSG), ev('CREATE', CH_PUB, MSG)]);
    const last = (await db().discordCenterEvent.findFirst({ orderBy: { id: 'desc' } }))!.id;
    await db().discordCenterEvent.deleteMany({ where: { id: { lt: last } } }); // purgés pendant la déconnexion
    const gap = await stream(reader, {}, { 'last-event-id': '1' });
    expect(await collect(gap, (t) => t.includes('event: resync'))).toContain('event: resync');
    const res = await stream(reader, {}, { 'last-event-id': String(last) });
    await push([ev('RESYNC', null)]);
    expect(await collect(res, (t) => t.includes('event: resync'))).toContain('event: resync');
  });
  it('reprise avec Last-Event-ID : seuls les événements postérieurs sont rejoués', async () => {
    await push([ev('CREATE', CH_PUB, MSG)]);
    const first = (await db().discordCenterEvent.findFirst({ orderBy: { id: 'desc' } }))!.id;
    await push([ev('UPDATE', CH_PUB, MSG)]);
    const text = await collect(await stream(reader, {}, { 'last-event-id': String(first) }), (t) => t.includes('UPDATE'));
    expect(text).toContain('"kind":"UPDATE"');
    expect(text).not.toContain('"kind":"CREATE"');
  });
});

describe('13.7.4 — favoris, lecture et boîte de réception', () => {
  const put = (s: LoginResult | null, body: unknown) =>
    handleCenterPrefsPut(env.deps, request('/x', { ...(s ? o(s) : {}), method: 'PUT', body }));
  it('favoris et lecture par administrateur ; seuls des salons accessibles ; la lecture ne recule jamais', async () => {
    expect((await put(null, { op: 'favorite', channelId: CH_PUB, on: true })).status).toBe(401);
    expect((await put(reader, { op: 'favorite', channelId: CH_PUB, on: true })).status).toBe(200);
    expect((await put(reader, { op: 'favorite', channelId: CH_PRIV, on: true })).status).toBe(404);
    expect((await put(reader, { op: 'read', channelId: CH_PUB, messageId: '760000000000000009' })).status).toBe(200);
    expect((await put(reader, { op: 'read', channelId: CH_PUB, messageId: '760000000000000002' })).status).toBe(200);
    const prefs = (await (await handleCenterPrefsGet(env.deps, request('/x', o(reader)))).json()) as {
      favorites: string[];
      lastRead: Record<string, string>;
    };
    expect(prefs.favorites).toEqual([CH_PUB]);
    expect(prefs.lastRead[CH_PUB]).toBe('760000000000000009');
    const other = (await member(env, 'autre', [R_READ])).session;
    expect(((await (await handleCenterPrefsGet(env.deps, request('/x', o(other)))).json()) as { favorites: string[] }).favorites).toEqual(
      [],
    );
  });
  it('CSRF et validation d’entrée', async () => {
    const noCsrf = await handleCenterPrefsPut(
      env.deps,
      request('/x', { cookie: reader.cookie!, method: 'PUT', body: { op: 'favorite', channelId: CH_PUB, on: true } }),
    );
    expect(noCsrf.status).toBe(403);
    expect((await put(reader, { op: 'favorite', channelId: 'x', on: true })).status).toBe(400);
  });
  it('plafond de favoris et nettoyage des valeurs', async () => {
    const owner = await db().user.create({ data: { discordId: '880000000000000001', username: 'p' } });
    for (let i = 0; i < MAX_FAVORITES; i++)
      await setCenterFavorite(db(), owner.id, `74000000000000${String(1000 + i).padStart(4, '0')}`, true);
    expect(await setCenterFavorite(db(), owner.id, '749999999999999999', true)).toBeNull();
    expect(await markRead(db(), owner.id, 'x', MSG)).toBeNull();
    expect((await getCenterPrefs(db(), owner.id)).favorites).toHaveLength(MAX_FAVORITES);
  });
  it('boîte de réception : mentions d’El Zobbot des salons accessibles seulement', async () => {
    await push([ev('MENTION', CH_PUB, MSG), ev('MENTION', CH_PRIV, MSG)]);
    const r = (await (await handleCenterInbox(env.deps, request('/x', o(reader)))).json()) as { items: { channelId: string }[] };
    expect(r.items.map((i) => i.channelId)).toEqual([CH_PUB]);
    expect((await handleCenterInbox(env.deps, request('/x', {}))).status).toBe(401);
  });
  it('la vue d’ensemble annonce l’état du temps réel et les préférences', async () => {
    const ov = async () =>
      (await (await handleCenterOverview(env.deps, request('/x', o(reader)))).json()) as {
        realtime: { live: boolean };
        prefs: { favorites: string[] };
      };
    expect((await ov()).realtime.live).toBe(false);
    await push([ev('PING', null)]);
    expect((await ov()).realtime.live).toBe(true);
  });
});
