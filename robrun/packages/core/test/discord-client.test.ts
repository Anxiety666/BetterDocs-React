import { describe, expect, it } from 'vitest';
import { noSleep } from '../../../test-support/noop';
import { DiscordApiError, DiscordClient, DiscordUnavailableError, avatarUrl } from '../src';

const GUILD = '111111111111111111';
const USER = '222222222222222222';

function make(responses: (Response | Error)[], extra: Partial<ConstructorParameters<typeof DiscordClient>[0]> = {}) {
  const sleeps: number[] = [];
  const calls: { url: string; init?: RequestInit }[] = [];
  let i = 0;
  const client = new DiscordClient({
    apiBase: 'https://discord.test/api/v10',
    botToken: 'bot-token',
    fetch: ((url: string, init?: RequestInit) => {
      calls.push({ url, init });
      const r = responses[Math.min(i++, responses.length - 1)]!;
      return r instanceof Error ? Promise.reject(r) : Promise.resolve(r.clone());
    }) as unknown as typeof fetch,
    sleep: (ms) => {
      sleeps.push(ms);
      return Promise.resolve();
    },
    ...extra,
  });
  return { client, sleeps, calls };
}
const json = (b: unknown, status = 200, h: Record<string, string> = {}) =>
  new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json', ...h } });
const member = (roles: string[] = []) => ({ user: { id: USER, username: 'u' }, roles });

describe('client Discord', () => {
  it('envoie le jeton du bot et renvoie le membre', async () => {
    const { client, calls } = make([json(member(['333333333333333333']))]);
    const m = await client.getGuildMember(GUILD, USER);
    expect(m?.roles).toEqual(['333333333333333333']);
    expect((calls[0]!.init!.headers as Record<string, string>).Authorization).toBe('Bot bot-token');
  });
  it('renvoie null quand le membre est inconnu (404 / 10007)', async () => {
    const { client } = make([json({ code: 10007, message: 'Unknown Member' }, 404)]);
    expect(await client.getGuildMember(GUILD, USER)).toBeNull();
  });
  it('attend Retry-After sur 429 puis réessaie', async () => {
    const { client, sleeps } = make([json({ retry_after: 1.5 }, 429, { 'retry-after': '1.5' }), json(member())]);
    expect(await client.getGuildMember(GUILD, USER)).not.toBeNull();
    expect(sleeps.some((s) => s >= 1500)).toBe(true);
  });
  it("renonce (indisponible) si l'attente demandée dépasse la limite tolérée", async () => {
    const { client } = make([json({ retry_after: 120 }, 429, { 'retry-after': '120' })]);
    await expect(client.getGuildMember(GUILD, USER)).rejects.toBeInstanceOf(DiscordUnavailableError);
  });
  it('respecte X-RateLimit-Remaining=0 avant la requête suivante du même seau', async () => {
    const { client, sleeps } = make(
      [json(member(), 200, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset-after': '2' }), json(member())],
      { now: () => 1_000_000 },
    );
    await client.getGuildMember(GUILD, USER);
    await client.getGuildMember(GUILD, USER);
    expect(sleeps).toContain(2000);
  });
  it('sérialise les requêtes concurrentes d’un même seau', async () => {
    let active = 0;
    let maxActive = 0;
    const client = new DiscordClient({
      apiBase: 'https://discord.test',
      botToken: 't',
      fetch: async () => {
        active++;
        maxActive = Math.max(maxActive, active);
        await new Promise((r) => setTimeout(r, 5));
        active--;
        return json(member());
      },
    });
    await Promise.all([1, 2, 3, 4].map(() => client.getGuildMember(GUILD, USER)));
    expect(maxActive).toBe(1);
  });
  it('signale « indisponible » sur erreur réseau après les nouvelles tentatives', async () => {
    const { client, calls } = make([new TypeError('fetch failed')]);
    await expect(client.getGuildMember(GUILD, USER)).rejects.toBeInstanceOf(DiscordUnavailableError);
    expect(calls.length).toBe(3); // 1 essai + 2 nouvelles tentatives
  });
  it('signale « indisponible » sur 5xx persistant', async () => {
    const { client } = make([json({}, 503)]);
    await expect(client.getGuildMember(GUILD, USER)).rejects.toBeInstanceOf(DiscordUnavailableError);
  });
  it('ne réessaie jamais sur 401/403', async () => {
    const { client, calls } = make([json({ message: '401: Unauthorized', code: 0 }, 401)]);
    await expect(client.getGuildMember(GUILD, USER)).rejects.toBeInstanceOf(DiscordApiError);
    expect(calls.length).toBe(1);
  });
  it('rejette une réponse structurellement invalide', async () => {
    const { client } = make([json({ user: { id: 'x' }, roles: 'admin' })]);
    await expect(client.getGuildMember(GUILD, USER)).rejects.toBeInstanceOf(DiscordUnavailableError);
  });
  it("refuse tout identifiant qui n'est pas un snowflake (injection de chemin)", async () => {
    const { client, calls } = make([json(member())]);
    await expect(client.getGuildMember(GUILD, '../../users/@me')).rejects.toThrow();
    await expect(client.getGuildMember('1/../2', USER)).rejects.toThrow();
    expect(calls.length).toBe(0);
  });
  it("échange le code OAuth2 en formulaire et n'expose pas le secret dans l'URL", async () => {
    const { client, calls } = make([json({ access_token: 'tok', token_type: 'Bearer', expires_in: 1, scope: 'identify' })]);
    const t = await client.exchangeCode({ clientId: '1', clientSecret: 'sss', code: 'c', redirectUri: 'http://x/cb' });
    expect(t.access_token).toBe('tok');
    expect(calls[0]!.url).not.toContain('sss');
    expect(String(calls[0]!.init!.body as URLSearchParams | string)).toContain('grant_type=authorization_code');
  });
  it('construit une URL d’avatar sûre', () => {
    expect(avatarUrl(USER, 'a'.repeat(32))).toContain(`/avatars/${USER}/${'a'.repeat(32)}.png`);
    expect(avatarUrl(USER, 'a_' + 'b'.repeat(32))).toContain('.gif');
    expect(avatarUrl(USER, '../../evil"><script>')).toContain('/embed/avatars/');
    expect(avatarUrl(USER, null)).toContain('/embed/avatars/');
  });
});

describe('client Discord — protections de la phase 1.1', () => {
  it('file d’attente bornée par seau : au-delà, refus immédiat (pas de croissance sans limite)', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const client = new DiscordClient({
      apiBase: 'https://discord.test/api/v10',
      botToken: 'bot-token',
      maxQueuePerBucket: 3,
      fetch: async () => {
        await gate;
        return json(member());
      },
      sleep: noSleep,
    });
    const pending = Array.from({ length: 3 }, () => client.getGuildMember(GUILD, USER));
    await expect(client.getGuildMember(GUILD, USER)).rejects.toBeInstanceOf(DiscordUnavailableError);
    release();
    expect((await Promise.all(pending)).every((m) => m !== null)).toBe(true);
    // La file s'est vidée : de nouvelles requêtes sont de nouveau acceptées.
    await expect(client.getGuildMember(GUILD, USER)).resolves.not.toBeNull();
  });

  it('probeClientCredentials : 400 invalid_grant = secret accepté ; 401 invalid_client = refusé', async () => {
    const ok = make([json({ error: 'invalid_grant' }, 400)]);
    expect(await ok.client.probeClientCredentials({ clientId: USER, clientSecret: 's', redirectUri: 'http://x/cb' })).toBe('valid');
    const bad = make([json({ error: 'invalid_client' }, 401)]);
    expect(await bad.client.probeClientCredentials({ clientId: USER, clientSecret: 's', redirectUri: 'http://x/cb' })).toBe('invalid');
  });

  it('getBotApplication : 401 => null (jeton refusé) ; réponse valide => drapeaux et URI de redirection facultatives', async () => {
    expect(await make([json({ message: '401: Unauthorized' }, 401)]).client.getBotApplication()).toBeNull();
    const app = await make([json({ id: USER, name: 'x', flags: 1 << 14 })]).client.getBotApplication();
    expect(app).toMatchObject({ id: USER, flags: 1 << 14, redirectUris: null });
  });

  it('getGuildInfo : 403 / 404 => null (le bot n’est pas sur le serveur)', async () => {
    expect(await make([json({ code: 50001, message: 'Missing Access' }, 403)]).client.getGuildInfo(GUILD)).toBeNull();
    expect(await make([json({ code: 10004, message: 'Unknown Guild' }, 404)]).client.getGuildInfo(GUILD)).toBeNull();
  });
});
