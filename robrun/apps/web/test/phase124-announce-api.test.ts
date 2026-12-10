import { beforeEach, describe, expect, it } from 'vitest';
import { processEventDiscordQueue } from '@robrun/core';
import { handleAnnounceDeparture, handleGetDepartures, handlePlanDeparture } from '@/server/handlers/departures';
import { call, json, member, request, setupPhase2, type Env, type LoginResult } from './phase2-helpers';

/** `POST /api/departures/{id}/announce` : aperçu (aucune écriture) puis publication d'un départ déjà créé ; statut, relance, aucun doublon. */
let env: Env;
const ROLE_PLAN = '730000000000000201';
const ROLE_OPS = '730000000000000202';
const CH = '830000000000000201';
const db = () => env.deps.prisma;
const future = () => `${new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10)}T20:30`;

beforeEach(async () => {
  env = await setupPhase2();
  for (const [id, perms] of [
    [ROLE_PLAN, ['departures.plan', 'events.view']],
    [ROLE_OPS, ['events.view', 'events.create', 'events.update', 'events.manage']],
  ] as const) {
    env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 30);
    await db().discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 30 } });
    await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
  env.fake.addChannel(CH, 'departs');
});

const announce = (s: LoginResult | null, id: string, body: unknown, extra: Parameters<typeof request>[1] = {}) =>
  handleAnnounceDeparture(
    env.deps,
    request(`/api/departures/${id}/announce`, { method: 'POST', ...(s ? call(s) : {}), body, ...extra }),
    id,
  );
async function planned(s: LoginResult) {
  const res = await handlePlanDeparture(
    env.deps,
    request('/api/departures', { method: 'POST', ...call(s), body: { startsAtLocal: future() } }),
  );
  expect(res.status).toBe(201);
  return (await json<{ departure: { eventId: string; version: number } }>(res)).departure;
}
const syncEnv = () => ({
  prisma: env.deps.prisma,
  discord: env.deps.discord,
  guildId: env.config.guildId,
  siteUrl: null,
  now: env.deps.now,
});

describe('annonce du départ (API)', () => {
  it('401, 403 (même avec events.*), CSRF, origine, schéma strict', async () => {
    const planner = await member(env, 'planner', [ROLE_PLAN]);
    const ops = await member(env, 'ops', [ROLE_OPS]);
    const d = await planned(planner.session);
    const body = { expectedVersion: d.version, channelId: CH, confirm: false };
    expect((await announce(null, d.eventId, body)).status).toBe(401);
    expect((await announce(ops.session, d.eventId, body)).status).toBe(403);
    expect((await announce(planner.session, d.eventId, body, { csrf: 'faux' })).status).toBe(403);
    expect((await announce(planner.session, d.eventId, body, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await announce(planner.session, d.eventId, { ...body, inconnu: 1 })).status).toBe(400);
    expect((await announce(planner.session, d.eventId, { ...body, channelId: 'x' })).status).toBe(400);
    expect((await announce(planner.session, 'inconnu', body)).status).toBe(400);
    expect(await db().clanEventDiscord.count()).toBe(0);
  });

  it('aperçu sans écriture, publication, statut et lien, second appel sans doublon, salon refusé', async () => {
    const planner = await member(env, 'planner', [ROLE_PLAN]);
    const d = await planned(planner.session);
    const pre = await announce(planner.session, d.eventId, { expectedVersion: d.version, channelId: CH, confirm: false });
    expect(pre.status).toBe(200);
    expect((await json<{ preview: { channelId: string; alreadyPublished: boolean } }>(pre)).preview).toMatchObject({
      channelId: CH,
      alreadyPublished: false,
    });
    expect(await db().clanEventDiscord.count()).toBe(0);
    // Salon inconnu / non utilisable : refus avant toute écriture.
    expect(
      (await announce(planner.session, d.eventId, { expectedVersion: d.version, channelId: '830000000000009999', confirm: true })).status,
    ).toBe(409);
    // Version périmée.
    expect((await announce(planner.session, d.eventId, { expectedVersion: d.version + 5, channelId: CH, confirm: true })).status).toBe(409);
    expect(await db().clanEventDiscord.count()).toBe(0);
    const ok = await announce(planner.session, d.eventId, { expectedVersion: d.version, channelId: CH, confirm: true });
    expect(ok.status).toBe(202);
    expect((await json<{ action: string; publication: { state: string } }>(ok)).publication.state).toBe('PENDING');
    await processEventDiscordQueue(syncEnv());
    const list = await json<{ next: { publication: { state: string; messageId: string } }; guildId: string }>(
      await handleGetDepartures(env.deps, request('/api/departures', { cookie: planner.session.cookie! })),
    );
    expect(list.next.publication.state).toBe('PUBLISHED');
    expect(env.fake.messagesIn(CH)).toHaveLength(1);
    const again = await announce(planner.session, d.eventId, { expectedVersion: d.version, channelId: CH, confirm: true });
    expect(again.status).toBe(200);
    expect((await json<{ action: string; link: string }>(again)).action).toBe('already_published');
    await processEventDiscordQueue(syncEnv());
    expect(env.fake.messagesIn(CH)).toHaveLength(1);
    expect(await db().clanEventDiscord.count()).toBe(1);
  });
});
