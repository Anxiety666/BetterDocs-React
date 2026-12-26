import { beforeEach, describe, expect, it } from 'vitest';
import {
  handleCenterDraftDelete,
  handleCenterDraftSave,
  handleCenterDrafts,
  handleCenterLog,
  handleCenterSend,
} from '@/server/handlers/discord-center';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';

/** PHASE 13.7.4 — corrections issues de la revue de sécurité indépendante (faux Discord). */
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
  plain = (await member(env, 'simple', [R_PLAIN])).session;
  await enable();
});

const send = (s: LoginResult, body: Record<string, unknown>, ch = CH_PUB) =>
  handleCenterSend(env.deps, request('/x', o(s, { method: 'POST', body: { idempotencyKey: key(), ...body } })), ch);
const refusal = async (r: Response) => (await json<{ erreur: string }>(r)).erreur;

describe('revue 13.7.4 — droits Discord de l’administrateur', () => {
  it('mention collective, sondage : refusés sans le droit Discord de l’administrateur (même si le bot l’a)', async () => {
    const withPerm = { compose: { content: '@everyone réunion', everyone: true }, confirm: { collective: 'CONFIRMER MENTION COLLECTIVE' } };
    const r1 = await send(plain, withPerm);
    expect(r1.status).toBe(403);
    expect(await refusal(r1)).toBe('droit_discord_manquant');
    expect(env.fake.messagesIn(CH_PUB)).toHaveLength(0);
    expect((await send(mod, withPerm)).status).toBe(201);
    const poll = { question: 'Quelle heure ?', answers: ['20 h', '21 h'], durationHours: 24, multiselect: false };
    const r2 = await send(plain, { compose: { content: '' }, poll });
    expect(r2.status).toBe(403);
    expect(await refusal(r2)).toBe('droit_discord_manquant');
    expect((await send(mod, { compose: { content: '' }, poll })).status).toBe(201);
  });
});

describe('revue 13.7.4 — brouillons et modèles cloisonnés', () => {
  const save = (s: LoginResult, b: Record<string, unknown>) =>
    handleCenterDraftSave(env.deps, request('/x', o(s, { method: 'POST', body: { channelId: CH_PUB, compose: { content: 'a' }, ...b } })));
  const list = async (s: LoginResult) =>
    (await json<{ drafts: { id: string; name: string; kind: string }[] }>(await handleCenterDrafts(env.deps, request('/x', o(s))))).drafts;
  it('un brouillon est privé à son auteur ; un modèle est partagé mais modifiable par son seul auteur', async () => {
    const d = await json<{ draft: { id: string } }>(await save(mod, { kind: 'DRAFT', name: 'secret' }));
    const t = await json<{ draft: { id: string } }>(await save(mod, { kind: 'TEMPLATE', name: 'modèle' }));
    expect((await list(plain)).map((x) => x.name)).toEqual(['modèle']);
    expect((await list(mod)).map((x) => x.name).sort()).toEqual(['modèle', 'secret']);
    expect((await save(plain, { kind: 'DRAFT', name: 'pirate', id: d.draft.id })).status).toBe(404);
    expect((await save(plain, { kind: 'TEMPLATE', name: 'pirate', id: t.draft.id })).status).toBe(404);
    const del = (s: LoginResult, id: string) => handleCenterDraftDelete(env.deps, request(`/x?id=${id}`, o(s, { method: 'DELETE' })));
    expect((await del(plain, d.draft.id)).status).toBe(404);
    expect((await del(plain, t.draft.id)).status).toBe(404);
    expect((await db().discordCenterDraft.count()).valueOf()).toBe(2);
    expect((await del(mod, d.draft.id)).status).toBe(200);
  });
});

describe('revue 13.7.4 — journal d’administration cloisonné par salon', () => {
  it('un salon invisible ou exclu n’apparaît pas dans le journal', async () => {
    await db().rolePermission.createMany({
      data: [{ roleId: R_PLAIN, permission: 'discord.audit.view' }],
      skipDuplicates: true,
    });
    const plainRow = await db().user.findFirstOrThrow({ where: { username: 'simple' } });
    const mk = (channelId: string) =>
      db().discordCenterMessage.create({
        data: { action: 'SEND', channelId, actorUserId: plainRow.id, idempotencyKey: key(), status: 'SENT', attachments: 0 },
      });
    await mk(CH_PUB);
    await mk(CH_PRIV);
    const r = await handleCenterLog(env.deps, request('/x', o(plain)));
    expect(r.status).toBe(200);
    const entries = (await json<{ entries: { channelId: string | null }[] }>(r)).entries;
    expect(entries.filter((e) => e.channelId === CH_PRIV)).toHaveLength(0);
    expect(entries.filter((e) => e.channelId === CH_PUB)).toHaveLength(1);
  });
});

describe('revue 13.7.4 — plafond d’envois sous concurrence', () => {
  it('14 envois simultanés (clés différentes) : jamais plus de 10 par salon et par minute', async () => {
    const rs = await Promise.all(Array.from({ length: 14 }, (_, i) => send(mod, { compose: { content: `message ${i}` } })));
    const ok = rs.filter((r) => r.status === 201).length;
    const limited = rs.filter((r) => r.status === 429).length;
    expect(ok).toBe(10);
    expect(limited).toBe(4);
    expect(env.fake.messagesIn(CH_PUB)).toHaveLength(10);
  });
});

describe('revue 13.7.4 — droits PostgreSQL des notifications temps réel', () => {
  it('le rôle applicatif peut écrire et purger DiscordCenterEvent, sans UPDATE ni droit hors table', async () => {
    const roles = await db().$queryRaw<{ rolname: string }[]>`SELECT rolname FROM pg_roles WHERE rolname = 'robrun_app'`;
    if (roles.length === 0) return; // rôle absent de la base de test locale : couvert par le job CI « rôle restreint »
    const priv = async (p: string) =>
      (
        await db().$queryRawUnsafe<{ ok: boolean }[]>(
          `SELECT has_table_privilege('robrun_app', 'public."DiscordCenterEvent"', '${p}') AS ok`,
        )
      )[0]!.ok;
    expect(await priv('SELECT')).toBe(true);
    expect(await priv('INSERT')).toBe(true);
    expect(await priv('DELETE')).toBe(true);
    expect(await priv('UPDATE')).toBe(false);
  });
});
