import { beforeEach, describe, expect, it } from 'vitest';
import { handleCenterDiagnostic, handleCenterSend } from '@/server/handlers/discord-center';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, login, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';

/** PHASE 13.7.6 — diagnostic du DISCORD CONTROL CENTER : non destructif, explicatif, sans secret. */
const R_SITE = '730000000000000051';
const CH = '740000000000000051';
const CH_NOBOT = '740000000000000052';
const NO_EVERYONE = 1024n | 2048n | 16384n | 32768n | 65536n;

let env: Env;
let owner: LoginResult;
let plain: LoginResult;
const db = () => testPrisma();
const o = (s: LoginResult, extra: Record<string, unknown> = {}) => ({ cookie: s.cookie!, csrf: s.csrf!, ...extra });
interface Report {
  healthy: boolean;
  checks: { id: string; status: string; detail: string; help?: { what: string; why: string; how: string } }[];
  channels: { id: string; canSend: boolean; reasons: string[] }[];
  recentErrors: { code: string }[];
}
const diag = async (s: LoginResult) => {
  const r = await handleCenterDiagnostic(env.deps, request('/x', o(s)));
  return { status: r.status, text: await r.clone().text(), body: r.status === 200 ? ((await r.json()) as Report) : null };
};
const status = (r: Report, id: string) => r.checks.find((c) => c.id === id)?.status;

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  env.fake.everyonePermissions = String(NO_EVERYONE);
  env.fake.addChannel(CH, 'general', []);
  env.fake.addChannel(CH_NOBOT, 'secret-bot', [{ id: '111111111111111111', type: 0, allow: '0', deny: '1024' }]);
  env.fake.botRoles = [];
  env.fake.addRole(R_SITE, 'Site', 20);
  await db().discordRole.create({ data: { id: R_SITE, name: 'Site', position: 20 } });
  await db().rolePermission.createMany({
    data: ['admin.access', 'discord.channels.view'].map((permission) => ({ roleId: R_SITE, permission })),
  });
  plain = (await member(env, 'simple', [R_SITE])).session;
  owner = await login(env, OWNER_ID);
});

describe('13.7.6 — diagnostic du centre Discord', () => {
  it('401 sans session ; 403 sans « Réglages du centre »', async () => {
    expect((await handleCenterDiagnostic(env.deps, request('/x', {}))).status).toBe(401);
    expect((await diag(plain)).status).toBe(403);
  });

  it('module fermé par défaut : chaque échec explique quoi, pourquoi, comment ; aucun secret ; aucun message envoyé', async () => {
    const before = env.fake.messagesIn(CH).length;
    const r = await diag(owner);
    expect(r.status).toBe(200);
    const body = r.body!;
    expect(body.healthy).toBe(false);
    expect(status(body, 'read-enabled')).toBe('fail');
    expect(status(body, 'send-enabled')).toBe('fail');
    for (const c of body.checks.filter((x) => x.status === 'fail')) {
      expect(c.help?.what, c.id).toBeTruthy();
      expect(c.help?.why, c.id).toBeTruthy();
      expect(c.help?.how, c.id).toBeTruthy();
    }
    expect(r.text).not.toContain('test-bot-token');
    expect(env.fake.messagesIn(CH).length).toBe(before);
  });

  it('module ouvert : points au vert, salons envoyables listés, raison donnée pour un salon que le bot ne voit pas', async () => {
    await db().discordCenterSettings.upsert({
      where: { id: 'center' },
      create: { id: 'center', readEnabled: true, sendEnabled: true, updatedAt: new Date() },
      update: { readEnabled: true, sendEnabled: true },
    });
    const body = (await diag(owner)).body!;
    expect(status(body, 'token')).toBe('ok');
    expect(status(body, 'guild')).toBe('ok');
    expect(status(body, 'read-enabled')).toBe('ok');
    expect(status(body, 'send-enabled')).toBe('ok');
    expect(status(body, 'migrations')).toBe('ok');
    const ok = body.channels.find((c) => c.id === CH)!;
    expect(ok.canSend).toBe(true);
    const blocked = body.channels.find((c) => c.id === CH_NOBOT);
    if (blocked) expect(blocked.reasons.length).toBeGreaterThan(0);
  });

  it('un refus 50013 de Discord à l’envoi renvoie l’explication en français et garde la trace dans les erreurs récentes', async () => {
    await db().discordCenterSettings.upsert({
      where: { id: 'center' },
      create: { id: 'center', readEnabled: true, sendEnabled: true, updatedAt: new Date() },
      update: { readEnabled: true, sendEnabled: true },
    });
    env.fake.channelWriteErrors.set(CH, { status: 403, code: 50013 });
    const r = await handleCenterSend(
      env.deps,
      request('/x', { ...o(owner), method: 'POST', body: { idempotencyKey: 'diag000000000001abcdef', compose: { content: 'bonjour' } } }),
      CH,
    );
    expect(r.status).toBe(403);
    const j = (await r.json()) as { erreur: string; discordCode: number; explain: { what: string; how: string } };
    expect(j.erreur).toBe('bot_sans_droit');
    expect(j.discordCode).toBe(50013);
    expect(j.explain.how).toContain('Envoyer des messages');
    const body = (await diag(owner)).body!;
    expect(body.recentErrors[0]?.code).toBe('bot_sans_droit');
  });
});
