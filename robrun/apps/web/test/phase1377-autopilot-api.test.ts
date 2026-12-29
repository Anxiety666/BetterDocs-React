import { beforeEach, describe, expect, it } from 'vitest';
import { handleAutopilot } from '@/server/handlers/autopilot';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, login, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';

/** PHASE 13.7.7 — SMART AUTOPILOT : garde des routes, droits distincts lecture/écriture, validation d'entrée, chaîne complète via l'API. */
const R_VIEW = '760000000000000031';
const R_MANAGE = '760000000000000032';
const R_NONE = '760000000000000033';
const R_BOT = '760000000000000034';
const db = () => testPrisma();
let env: Env;
let viewer: LoginResult;
let manager: LoginResult;
let none: LoginResult;
let owner: LoginResult;
let seq = 0;
const key = () => `k${String(++seq).padStart(6, '0')}abcdefghij`;
const o = (s: LoginResult, extra: Record<string, unknown> = {}) => ({ cookie: s.cookie!, csrf: s.csrf!, ...extra });
const get = (s: LoginResult, path: string[]) => handleAutopilot(env.deps, request('/x', o(s)), path);
const post = (s: LoginResult, path: string[], body: unknown, extra: Record<string, unknown> = {}) =>
  handleAutopilot(env.deps, request('/x', o(s, { method: 'POST', body, ...extra })), path);
const json = async <T = Record<string, unknown>>(r: Response) => (await r.json()) as T;

async function role(id: string, perms: string[]) {
  env.fake.addRole(id, `R${id.slice(-2)}`, 20);
  await db().discordRole.create({ data: { id, name: `R${id.slice(-2)}`, position: 20 } });
  await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
}

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  env.fake.guildOwnerId = OWNER_ID;
  env.fake.addRole(R_BOT, 'El Zobbot', 10, {
    permissions: String((1n << 4n) | (1n << 10n) | (1n << 11n) | (1n << 14n) | (1n << 16n)),
    managed: true,
    tags: { bot_id: '990000000000000001' },
  });
  env.fake.botRoles = [R_BOT];
  await role(R_VIEW, ['admin.access', 'automation.view', 'discord.channels.manage']);
  await role(R_MANAGE, ['admin.access', 'automation.view', 'automation.manage', 'discord.channels.manage']);
  await role(R_NONE, ['admin.access']);
  viewer = (await member(env, 'lecteur', [R_VIEW])).session;
  manager = (await member(env, 'gestionnaire', [R_MANAGE])).session;
  none = (await member(env, 'rien', [R_NONE])).session;
  owner = await login(env, OWNER_ID);
});

describe('garde des routes SMART AUTOPILOT', () => {
  it('401 sans session, 403 sans permission, 404 action inconnue, 405 mauvaise méthode', async () => {
    expect((await handleAutopilot(env.deps, request('/x'), ['dashboard'])).status).toBe(401);
    expect((await get(none, ['dashboard'])).status).toBe(403);
    expect((await get(viewer, ['nimporte'])).status).toBe(404);
    expect((await post(manager, ['dashboard'], {})).status).toBe(405);
  });

  it('un lecteur consulte et analyse mais n’applique, ne suspend ni ne restaure (403)', async () => {
    expect((await get(viewer, ['dashboard'])).status).toBe(200);
    expect((await post(viewer, ['analyze'], { mode: 'BALANCED' })).status).toBe(200);
    for (const [path, body] of [
      [['apply'], { mode: 'BALANCED', optionalSlots: [], activate: true, planHash: 'a'.repeat(32), idempotencyKey: key() }],
      [['suspend'], { confirm: true }],
      [['repair'], {}],
      [['settings'], { autonomy: 'CONTROLLED' }],
      [['snapshot', 'create'], { label: 'essai manuel' }],
    ] as const)
      expect((await post(viewer, [...path], body)).status, path.join('/')).toBe(403);
  });

  it('les écritures exigent CSRF, même origine et un corps strictement valide', async () => {
    expect((await post(manager, ['settings'], { autonomy: 'CONTROLLED' }, { csrf: 'faux' })).status).toBe(403);
    expect((await post(manager, ['settings'], { autonomy: 'CONTROLLED' }, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await post(manager, ['settings'], { autonomy: 'TOUT' })).status).toBe(400);
    expect((await post(manager, ['settings'], { autonomy: 'CONTROLLED', extra: 1 })).status).toBe(400);
    expect((await post(manager, ['suspend'], { confirm: false })).status).toBe(400);
    expect((await post(manager, ['apply'], { mode: 'BALANCED', activate: true, planHash: 'zz', idempotencyKey: 'court' })).status).toBe(
      400,
    );
  });

  it('un gestionnaire enregistre le mode et l’autonomie (audités) ; la valeur est relue par le tableau de bord', async () => {
    expect((await post(manager, ['settings'], { mode: 'COMPLETE', autonomy: 'CONTROLLED' })).status).toBe(200);
    const d = await json<{ settings: { mode: string; autonomy: string } }>(await get(viewer, ['dashboard']));
    expect(d.settings).toMatchObject({ mode: 'COMPLETE', autonomy: 'CONTROLLED' });
  });

  it('chaîne complète : analyse → écriture fermée refusée → ouverte → application → seconde application sans doublon', async () => {
    const a = await json<{ plan: { hash: string; totals: { createChannels: number } } }>(
      await post(manager, ['analyze'], { mode: 'ESSENTIAL' }),
    );
    expect(a.plan.totals.createChannels).toBeGreaterThan(0);
    const body = (hash: string) => ({ mode: 'ESSENTIAL', optionalSlots: [], activate: true, planHash: hash, idempotencyKey: key() });
    // Le gestionnaire du site n'a pas « Gérer les salons » sur Discord : refus (le bot ne fait jamais ce que l'acteur ne peut pas faire).
    const noDiscordRight = await post(manager, ['apply'], body(a.plan.hash));
    expect(noDiscordRight.status).toBe(403);
    const closed = await post(owner, ['apply'], body(a.plan.hash));
    expect(closed.status).toBe(409);
    expect((await json<{ erreur: string }>(closed)).erreur).toBe('ecritures_desactivees');
    await db().managerSettings.upsert({
      where: { id: 'manager' },
      update: { writeEnabled: true },
      create: { id: 'manager', writeEnabled: true },
    });
    // L'administrateur principal détient tout le catalogue : il crée les salons et active (mentions et textes inclus).
    const a2 = await json<{ plan: { hash: string } }>(await post(owner, ['analyze'], { mode: 'ESSENTIAL' }));
    const ok = await post(owner, ['apply'], body(a2.plan.hash));
    expect(ok.status).toBe(200);
    const before = env.fake.channels.size;
    const a3 = await json<{ plan: { hash: string; totals: { createChannels: number } } }>(
      await post(owner, ['analyze'], { mode: 'ESSENTIAL' }),
    );
    expect(a3.plan.totals.createChannels).toBe(0);
    expect((await post(owner, ['apply'], body(a3.plan.hash))).status).toBe(200);
    expect(env.fake.channels.size).toBe(before);
    // Suspension puis restauration depuis le tableau de bord.
    expect((await post(manager, ['suspend'], { confirm: true })).status).toBe(200);
    const dash = await json<{ snapshots: { id: string; kind: string }[]; totals: { active: number } }>(await get(viewer, ['dashboard']));
    expect(dash.totals.active).toBe(0);
    const pre = dash.snapshots.find((s) => s.kind === 'PRE_SUSPEND')!;
    expect((await post(manager, ['snapshot', 'restore'], { snapshotId: pre.id, confirm: true })).status).toBe(200);
    expect((await json<{ totals: { active: number } }>(await get(viewer, ['dashboard']))).totals.active).toBeGreaterThan(0);
  });

  it('la réponse ne contient jamais de jeton ni de secret', async () => {
    const text = await (await get(viewer, ['dashboard'])).text();
    expect(text).not.toMatch(/token|secret|password/i);
  });
});

describe('installation progressive et rapport de fonctionnement (API)', () => {
  it('l’analyse propose les vagues ; une vague inconnue est refusée (400) ; le rapport est en lecture seule pour un lecteur', async () => {
    const a = await json<{ waves: { id: string; ready: string[] }[] }>(await post(viewer, ['analyze'], { mode: 'COMPLETE' }));
    expect(Array.isArray(a.waves)).toBe(true);
    expect(a.waves.length).toBeGreaterThan(2);
    const bad = await post(manager, ['apply'], {
      mode: 'COMPLETE',
      optionalSlots: [],
      activate: true,
      waves: ['inconnue'],
      planHash: 'a'.repeat(32),
      idempotencyKey: key(),
    });
    expect(bad.status).toBe(400);
    const r = await get(viewer, ['report']);
    expect(r.status).toBe(200);
    const body = await json<{ report: { verdict: string; active: number }; text: string }>(r);
    expect(body.report.active).toBe(0);
    expect(body.text).toContain('Rapport de fonctionnement');
    expect((await get(none, ['report'])).status).toBe(403);
    expect((await post(viewer, ['report'], {})).status).toBe(405);
  });

  it('un administrateur active la première vague seulement ; les suivantes attendent leur tour', async () => {
    await db().managerSettings.upsert({
      where: { id: 'manager' },
      update: { writeEnabled: true },
      create: { id: 'manager', writeEnabled: true },
    });
    const a = await json<{ plan: { hash: string }; waves: { id: string; ready: string[] }[] }>(
      await post(owner, ['analyze'], { mode: 'COMPLETE' }),
    );
    const first = a.waves.find((w) => w.ready.length > 0)!;
    const ok = await post(owner, ['apply'], {
      mode: 'COMPLETE',
      optionalSlots: [],
      activate: true,
      waves: [first.id],
      planHash: a.plan.hash,
      idempotencyKey: key(),
    });
    expect(ok.status).toBe(200);
    const dash = await json<{ rows: { key: string; enabled: boolean; slot: string | null }[] }>(await get(viewer, ['dashboard']));
    const enabled = dash.rows.filter((r) => r.enabled);
    expect(enabled.length).toBeGreaterThan(0);
    expect(enabled.length).toBeLessThanOrEqual(first.ready.length);
    const again = await json<{ waves: { id: string; deferred: string[]; active: string[] }[] }>(
      await post(owner, ['analyze'], { mode: 'COMPLETE' }),
    );
    expect(again.waves.find((w) => w.id === first.id)!.active.length).toBeGreaterThan(0);
    expect(again.waves.some((w) => w.id !== first.id && w.deferred.length > 0)).toBe(true);
    const rep = await json<{ report: { active: number; verdict: string } }>(await get(viewer, ['report']));
    expect(rep.report.active).toBe(enabled.length);
    expect(rep.report.verdict).not.toBe('ok'); // aucune publication encore
  });
});
