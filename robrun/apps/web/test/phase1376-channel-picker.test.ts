import { beforeEach, describe, expect, it } from 'vitest';
import { DiscordClient } from '@robrun/core';
import { handleGetAutomation } from '@/server/handlers/automation';
import { GUILD_ID, OWNER_ID, login, request, setup, type Env, type LoginResult } from './helpers';

/**
 * 13.7.6 — BLOQUANT : « Aucun salon / Discord injoignable » dans SMART AUTOMATION. La liste des salons doit (1) survivre à une entrée
 * inattendue, (2) dire la raison EXACTE d'un échec (famille, statut HTTP, appel), (3) donner la date de dernière lecture.
 */
let env: Env;
let founder: LoginResult;
const opt = (s: LoginResult) => ({ cookie: s.cookie!, csrf: s.csrf! });
const CH = '840000000000000002';

/** Client dont SEULE la liste des salons est remplacée ; tout le reste passe par le faux Discord. */
function withChannelsResponse(make: () => Response | Error): Env['deps'] {
  const discord = new DiscordClient({
    apiBase: env.deps.config.discordApiBase,
    botToken: env.deps.config.botToken,
    sleep: () => Promise.resolve(),
    maxRetries: 0,
    fetch: (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if ((init?.method ?? 'GET') === 'GET' && new RegExp(`/guilds/${GUILD_ID}/channels$`).test(url)) {
        const r = make();
        return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
      }
      return env.fake.fetch(input, init);
    },
  });
  return { ...env.deps, discord };
}
const jsonRes = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  env.fake.addChannel(CH, 'general');
  founder = await login(env, OWNER_ID);
});

const get = async (deps: Env['deps']) => {
  const res = await handleGetAutomation(deps, request('/api/admin/automation', opt(founder)));
  expect(res.status).toBe(200);
  return (await res.json()) as {
    available: boolean;
    channels: { id: string }[];
    roles: unknown[];
    discord: {
      ok: boolean;
      syncedAt: string | null;
      skipped: number;
      failure?: { kind: string; status: number | null; route: string | null; how: string };
    };
  };
};

describe('13.7.6 — sélecteur de salons de SMART AUTOMATION', () => {
  it('chemin sain : salons listés, date de lecture fournie', async () => {
    const body = await get(env.deps);
    expect(body.available).toBe(true);
    expect(body.channels.map((c) => c.id)).toContain(CH);
    expect(body.discord).toMatchObject({ ok: true, skipped: 0 });
    expect(Date.parse(body.discord.syncedAt!)).not.toBeNaN();
  });
  it('une entrée de salon inattendue ne vide plus la liste : elle est écartée et comptée', async () => {
    const body = await get(
      withChannelsResponse(() =>
        jsonRes([
          { id: CH, name: 'general', type: 0, position: 0, permission_overwrites: [] },
          { id: 'x', name: 'cassé', type: 0 },
          { id: '840000000000000009', name: 'secret', type: 0, permission_overwrites: [{ id: 'y', type: 7, allow: '0', deny: '1024' }] },
        ]),
      ),
    );
    expect(body.available).toBe(true);
    expect(body.channels.map((c) => c.id)).toEqual([CH]);
    expect(body.discord.skipped).toBe(2);
  });
  it.each([
    [403, { code: 50001, message: 'Missing Access' }, 'permissions'],
    [401, { message: '401: Unauthorized' }, 'configuration'],
    [404, { code: 10004, message: 'Unknown Guild' }, 'configuration'],
    [503, {}, 'temporary'],
  ] as const)('HTTP %i : la raison exacte est renvoyée (famille %s), pas un « injoignable » générique', async (status, payload, kind) => {
    const body = await get(withChannelsResponse(() => jsonRes(payload, status)));
    expect(body.available).toBe(false);
    expect(body.channels).toEqual([]);
    expect(body.roles).toBeDefined();
    expect(body.discord.ok).toBe(false);
    expect(body.discord.failure).toMatchObject({ kind, status });
    expect(body.discord.failure!.route).toContain(`/guilds/${GUILD_ID}/channels`);
    expect(body.discord.failure!.how.length).toBeGreaterThan(10);
  });
  it('coupure réseau : famille « réseau », nouvelle tentative possible', async () => {
    const body = await get(withChannelsResponse(() => new TypeError('fetch failed')));
    expect(body.discord.failure).toMatchObject({ kind: 'network' });
  });
});
