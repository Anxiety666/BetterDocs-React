import { describe, expect, it } from 'vitest';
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
    fetch: (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      const r = responses[Math.min(i++, responses.length - 1)]!;
      if (r instanceof Error) throw r;
      return r.clone();
    }) as unknown as typeof fetch,
    sleep: async (ms) => { sleeps.push(ms); },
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
    const { client, sleeps } = make([
      json(member(), 200, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset-after': '2' }),
      json(member()),
    ], { now: () => 1_000_000 });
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
      fetch: (async () => {
        active++; maxActive = Math.max(maxActive, active);
        await new Promise((r) => setTimeout(r, 5));
        active--;
        return json(member());
      }) as unknown as typeof fetch,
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
    expect(String(calls[0]!.init!.body)).toContain('grant_type=authorization_code');
  });
  it('construit une URL d’avatar sûre', () => {
    expect(avatarUrl(USER, 'a'.repeat(32))).toContain(`/avatars/${USER}/${'a'.repeat(32)}.png`);
    expect(avatarUrl(USER, 'a_' + 'b'.repeat(32))).toContain('.gif');
    expect(avatarUrl(USER, '../../evil"><script>')).toContain('/embed/avatars/');
    expect(avatarUrl(USER, null)).toContain('/embed/avatars/');
  });
});
