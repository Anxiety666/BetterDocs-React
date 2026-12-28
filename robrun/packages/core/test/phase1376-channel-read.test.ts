import { describe, expect, it } from 'vitest';
import { noSleep } from '../../../test-support/noop';
import { DiscordApiError, DiscordClient, DiscordUnavailableError, describeDiscordFailure } from '../src';

const GUILD = '111111111111111111';
const A = '222222222222222221';
const B = '222222222222222222';

function make(responses: (Response | Error)[]) {
  let i = 0;
  return new DiscordClient({
    apiBase: 'https://discord.test/api/v10',
    botToken: 'bot-token',
    fetch: () => {
      const r = responses[Math.min(i++, responses.length - 1)]!;
      return r instanceof Error ? Promise.reject(r) : Promise.resolve(r.clone());
    },
    sleep: noSleep,
    maxRetries: 0,
  });
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });

describe('13.7.6 — lecture des salons : une entrée inattendue ne fait plus échouer toute la liste', () => {
  it('écarte les entrées illisibles, garde les salons valides, et compte ce qui a été écarté', async () => {
    const client = make([
      json([
        { id: A, name: 'général', type: 0, position: 1, permission_overwrites: [] },
        { id: 'pas-un-id', name: 'cassé', type: 0 },
        { id: B, name: 'annonces', type: 5, position: 2, permission_overwrites: [{ id: A, type: 0, allow: '1024', deny: '0' }] },
        { id: '333333333333333333', type: 2 }, // vocal sans nom : ignoré, sans effet sur la liste
        null,
      ]),
    ]);
    const list = await client.listGuildTextChannels(GUILD);
    expect(list.map((c) => c.id)).toEqual([A, B]);
    expect(client.lastChannelListSkipped).toBe(1);
  });
  it('un salon dont une surcharge est illisible est ÉCARTÉ (jamais présumé public)', async () => {
    const client = make([
      json([
        { id: A, name: 'secret', type: 0, permission_overwrites: [{ id: 'x', type: 9, allow: '0', deny: '1024' }] },
        { id: B, name: 'ok', type: 0, permission_overwrites: [] },
      ]),
    ]);
    const list = await client.listGuildTextChannels(GUILD);
    expect(list.map((c) => c.id)).toEqual([B]);
    expect(client.lastChannelListSkipped).toBe(1);
  });
  it('une réponse qui n’est pas une liste reste une panne explicite', async () => {
    await expect(make([json({ message: 'x' })]).listGuildTextChannels(GUILD)).rejects.toBeInstanceOf(DiscordUnavailableError);
  });
});

describe('13.7.6 — classement des échecs (jamais « injoignable » générique)', () => {
  it('réseau', async () => {
    const e = await make([new Error('ECONNRESET')])
      .listGuildTextChannels(GUILD)
      .catch((x: unknown) => x);
    const f = describeDiscordFailure(e);
    expect(f.kind).toBe('network');
    expect(f.route).toBe(`GET /guilds/${GUILD}/channels`);
    expect(f.retryable).toBe(true);
  });
  it('401 : configuration (jeton) ; 404 : configuration (serveur) ; 403 : permissions', async () => {
    for (const [status, code, kind] of [
      [401, undefined, 'configuration'],
      [404, 10004, 'configuration'],
      [403, 50001, 'permissions'],
    ] as const) {
      const e = await make([json({ code, message: 'm' }, status)])
        .listGuildTextChannels(GUILD)
        .catch((x: unknown) => x);
      expect(e).toBeInstanceOf(DiscordApiError);
      const f = describeDiscordFailure(e);
      expect(f.kind).toBe(kind);
      expect(f.status).toBe(status);
      expect(f.how.length).toBeGreaterThan(10);
    }
  });
  it('5xx et 429 long : indisponibilité temporaire, avec le statut', async () => {
    const e5 = await make([json({}, 503)])
      .listGuildTextChannels(GUILD)
      .catch((x: unknown) => x);
    expect(describeDiscordFailure(e5)).toMatchObject({ kind: 'temporary', status: 503 });
    const e4 = await make([new Response('{}', { status: 429, headers: { 'retry-after': '3600' } })])
      .listGuildTextChannels(GUILD)
      .catch((x: unknown) => x);
    expect(describeDiscordFailure(e4)).toMatchObject({ kind: 'temporary', status: 429 });
  });
  it('réponse illisible : réponse inattendue', async () => {
    const e = await make([new Response('<html>', { status: 200 })])
      .listGuildTextChannels(GUILD)
      .catch((x: unknown) => x);
    expect(describeDiscordFailure(e).kind).toBe('invalid_response');
  });
});
