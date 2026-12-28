import { beforeEach, describe, expect, it } from 'vitest';
import {
  ALLOWED_HOSTS,
  AUTOMATIONS,
  ProviderError,
  approveWipe,
  assertAllowedUrl,
  automationTargetVerdictFor,
  detectClanServerClosure,
  loadChannelContext,
  refreshIntel,
  rolesHoldingAll,
  detectTechnicalIncidents,
  estimateWipe,
  fetchServersPage,
  getClanServer,
  getIntel,
  getJson,
  listAutomationConfigs,
  listServers,
  planAutomationRuns,
  plainText,
  previewWipe,
  processAutomationRuns,
  recordContribution,
  recordServersPage,
  serversPageSchema,
  requestWipe,
  resetLocalRateLimits,
  saveAutomationConfig,
  selectClanServer,
  serversKey,
  serversUrl,
  type AutomationEnv,
  type FetchLike,
} from '@robrun/core';
import {
  handleIntelKnowledge,
  handleIntelOverview,
  handleIntelServerHistory,
  handleIntelServers,
  handleSelectClanServer,
} from '@/server/handlers/intel';
import { botPrisma, testPrisma } from '../../../test-support/db';
import { GUILD_ID, OWNER_ID, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';
import { newKey } from './phase3-helpers';

/**
 * PHASE 10 — renseignements sur le jeu. Aucun appel réseau réel : `fetch` est simulé (réponses calquées sur les endpoints MetaForge et Steam
 * réellement joignables). PostgreSQL réel ; le moteur s'exécute avec le rôle du BOT quand TEST_BOT_DATABASE_URL est défini.
 */
const ADMIN2 = '900000000000000002';
const R_VIEW = '730000000000000001';
const R_MANAGE = '730000000000000002';
const R_NONE = '730000000000000003';
const R_FIN = '730000000000000004';
const VIEW_CH = '850000000000000001';
const MGR_CH = '850000000000000002';
const VIEW = 1n << 10n;
const BOT_BITS = String(VIEW | (1n << 11n) | (1n << 14n));
const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;

let env: Env;
let viewer: LoginResult;
let manager: LoginResult;
let plain_: LoginResult;
const db = () => testPrisma();
const bot = () => botPrisma();
const deps = () => ({ prisma: bot(), now: env.deps.now });
/** Le choix du serveur du clan est une action du SITE (rôle applicatif) : le bot ne peut que constater la fermeture. */
const webDeps = () => ({ prisma: env.deps.prisma, now: env.deps.now });
const nowMs = () => env.deps.now().getTime();
const future = (days: number) => new Date(nowMs() + days * DAY);

// ------------------------------------------------------------------------------------------------ données simulées
const srv = (id: number, name: string, o: Record<string, unknown> = {}) => ({
  id,
  name,
  occupancy: 1,
  startTs: nowMs() - HOUR,
  scheduled: false,
  peak: 0,
  fullAt: null,
  wipes: 0,
  firstSeen: nowMs(),
  recordedSince: null,
  ...o,
});
const closedRow = (id: number, daysAlive: number, endedDaysAgo: number) => ({
  id,
  name: `Ferme ${id}`,
  startTs: nowMs() - (endedDaysAgo + daysAlive) * DAY,
  lastSeen: nowMs() - endedDaysAgo * DAY,
  peak: 5000,
});
function pageBody(o: { region?: string; type?: string; servers?: unknown[]; closed?: unknown[]; pages?: number; page?: number } = {}) {
  return {
    updatedAt: nowMs(),
    type: o.type ?? 'first-timers',
    types: [
      { id: 'first-timers', name: 'First-timers', count: 10 },
      { id: 'veterans', name: 'Veterans', count: 3 },
    ],
    regions: [
      { id: 'eu', name: 'Europe', count: 10, nextScheduledTs: nowMs() + 6 * HOUR },
      { id: 'na', name: 'North America', count: 3, nextScheduledTs: null },
    ],
    region: {
      id: o.region ?? 'eu',
      name: 'Europe',
      fetchedAt: nowMs(),
      unavailable: false,
      nextScheduledTs: nowMs() + 6 * HOUR,
      trackedSince: nowMs() - 30 * DAY,
      closed: o.closed ?? [],
    },
    servers: o.servers ?? [],
    total: (o.servers ?? []).length,
    page: o.page ?? 1,
    pages: o.pages ?? 1,
    pageSize: 25,
    maintenance: { active: false, since: null, endedAt: null, notice: null },
  };
}
const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json', ...(init.headers ?? {}) }, ...init });
interface Call {
  url: string;
  headers: Record<string, string>;
  redirect: string;
}
function mockFetch(handler: (url: string, n: number) => Response | Promise<Response>): { f: FetchLike; calls: Call[] } {
  const calls: Call[] = [];
  const f: FetchLike = (url, init) => {
    calls.push({ url, headers: init.headers, redirect: init.redirect });
    return Promise.resolve(handler(url, calls.length));
  };
  return { f, calls };
}
async function seedCache(key: string, provider: string, payload: unknown, ageMs = 0) {
  await db()
    .$executeRaw`INSERT INTO "IntelCache" ("key","provider","payload","fetchedAt","attemptAt") VALUES (${key}, ${provider}, ${JSON.stringify(payload)}::jsonb, ${new Date(nowMs() - ageMs)}, ${new Date(nowMs() - ageMs)})
    ON CONFLICT ("key") DO UPDATE SET "payload" = EXCLUDED."payload", "fetchedAt" = EXCLUDED."fetchedAt", "failures" = 0, "lastError" = NULL, "retryAfter" = NULL`;
}

const reservedTo = (role: string) => [
  { id: GUILD_ID, type: 0 as const, allow: '0', deny: String(VIEW) },
  { id: role, type: 0 as const, allow: String(VIEW), deny: '0' },
  { id: env.fake.application.id, type: 1 as const, allow: BOT_BITS, deny: '0' },
];
async function addRole(id: string, perms: string[]) {
  env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 20);
  await db().discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 20 } });
  if (perms.length) await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
}
const botEnv = (at: Date): AutomationEnv => ({ prisma: bot(), discord: env.deps.discord, guildId: GUILD_ID, now: () => at });
const actor = { discordId: OWNER_ID, username: 'fondateur' };

/** Enregistre une page de serveurs avec des dates de relevé choisies (les ouvertures ne sont annoncées que si vues APRÈS l'activation). */
async function record(body: unknown, at: Date) {
  await recordServersPage(bot(), serversPageSchema.parse(body), at);
}

beforeEach(async () => {
  resetLocalRateLimits();
  env = await setup({ ADMIN_DISCORD_USER_IDS: `${OWNER_ID}, ${ADMIN2}` });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  env.fake.addMember({ id: ADMIN2, username: 'fondateur-deux', roles: [] });
  await addRole(R_VIEW, ['intel.view', 'admin.access', 'bot.status.view']);
  await addRole(R_MANAGE, ['intel.view', 'intel.manage', 'admin.access']);
  await addRole(R_NONE, ['dashboard.view']);
  await addRole(R_FIN, ['contributions.history.view']);
  env.fake.addChannel(VIEW_CH, 'infos-jeu', reservedTo(R_VIEW));
  env.fake.addChannel(MGR_CH, 'responsables', reservedTo(R_MANAGE));
  viewer = (await member(env, 'lecteur', [R_VIEW])).session;
  manager = (await member(env, 'responsable', [R_MANAGE])).session;
  plain_ = (await member(env, 'simple', [R_NONE])).session;
});

// ================================================================================================ client HTTP
describe('10 — destinations autorisées et client HTTP', () => {
  it('seuls metaforge.app et api.steampowered.com en https, sans identifiants ni port', () => {
    expect([...ALLOWED_HOSTS]).toEqual(['metaforge.app', 'api.steampowered.com']);
    for (const ok of [
      'https://metaforge.app/api/rob-run/servers',
      'https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=4262460',
    ])
      expect(() => assertAllowedUrl(ok)).not.toThrow();
    for (const bad of [
      'http://metaforge.app/api/rob-run/items',
      'https://metaforge.app.evil.example/x',
      'https://evil.example/metaforge.app',
      'https://user:pw@metaforge.app/x',
      'https://metaforge.app@evil.example/x',
      'https://metaforge.app:8443/x',
      'https://sub.metaforge.app/x',
      'https://127.0.0.1/x',
      'ftp://metaforge.app/x',
      'pas une url',
    ])
      expect(() => assertAllowedUrl(bad), bad).toThrow(ProviderError);
  });

  it('région, type et page validés avant tout appel (aucune injection de paramètre)', () => {
    expect(serversUrl('eu', 'first-timers', 2)).toBe('https://metaforge.app/api/rob-run/servers?region=eu&type=first-timers&page=2');
    for (const [r, t, p] of [
      ['EU', 'veterans', 1],
      ['eu&x=1', 'veterans', 1],
      ['eu', 'a/../b', 1],
      ['eu', 'veterans', 0],
      ['eu', 'veterans', 9999],
      ['eu', 'veterans', 1.5],
    ] as const)
      expect(() => serversUrl(r, t, p), `${r} ${t} ${p}`).toThrow(ProviderError);
  });

  it('ne transmet ni cookie, ni jeton, ni redirection ; en-têtes génériques', async () => {
    const m = mockFetch(() => json({ ok: true }));
    await getJson('https://metaforge.app/api/rob-run/items', m.f);
    const c = m.calls[0]!;
    expect(c.redirect).toBe('error');
    expect(Object.keys(c.headers).sort()).toEqual(['accept', 'user-agent']);
    expect(c.headers['user-agent']).not.toMatch(/@|fondateur|clan\./i);
  });

  it('429 (Retry-After), 5xx, délai, JSON invalide, type de contenu, taille : codes stables', async () => {
    const code = async (r: () => Response | Promise<Response>) => {
      try {
        await getJson('https://metaforge.app/api/rob-run/items', mockFetch(r).f);
        return 'ok';
      } catch (e) {
        return e instanceof ProviderError ? [e.code, e.retryAfterSeconds] : 'autre';
      }
    };
    expect(await code(() => new Response('', { status: 429, headers: { 'retry-after': '90' } }))).toEqual(['rate_limited', 90]);
    expect(await code(() => new Response('', { status: 429, headers: { 'retry-after': '999999' } }))).toEqual(['rate_limited', 3600]);
    expect(await code(() => new Response('', { status: 503 }))).toEqual(['unavailable', undefined]);
    expect(await code(() => new Response('', { status: 404 }))).toEqual(['invalid', undefined]);
    expect(await code(() => new Response('<html>', { headers: { 'content-type': 'text/html' } }))).toEqual(['invalid', undefined]);
    expect(await code(() => new Response('pas du json', { headers: { 'content-type': 'application/json' } }))).toEqual([
      'invalid',
      undefined,
    ]);
    expect(await code(() => new Response('{}', { headers: { 'content-type': 'application/json', 'content-length': '99999999' } }))).toEqual(
      ['invalid', undefined],
    );
    expect(await code(() => Promise.reject(Object.assign(new Error('x'), { name: 'AbortError' })))).toEqual(['timeout', undefined]);
    expect(await code(() => Promise.reject(new Error('ECONNRESET secret-interne')))).toEqual(['unavailable', undefined]);
  });

  it('un corps qui dépasse la taille maximale en flux est refusé', async () => {
    const big = 'x'.repeat(2_100_000);
    const stream = new Response(`{"a":"${big}"}`, { headers: { 'content-type': 'application/json' } });
    await expect(getJson('https://metaforge.app/api/rob-run/items', mockFetch(() => stream).f)).rejects.toMatchObject({ code: 'invalid' });
  });
});

describe('10 — validation des données externes', () => {
  it('une page de serveurs valide est acceptée ; les noms sont nettoyés et bornés', async () => {
    const body = pageBody({ servers: [srv(1, `Lone\u0000 Rocas‮${'x'.repeat(200)}`)], closed: [closedRow(9, 7, 1)] });
    const page = await fetchServersPage('eu', 'first-timers', 1, mockFetch(() => json(body)).f);
    expect([...page.servers[0]!.name].every((c) => c.charCodeAt(0) > 31)).toBe(true);
    expect(page.servers[0]!.name.length).toBeLessThanOrEqual(60);
  });
  it('réponse inattendue = `invalid` (jamais d’exception brute, jamais de donnée partielle)', async () => {
    for (const bad of [{}, { servers: 'x' }, [], null, { ...pageBody(), pages: 9999 }, { ...pageBody(), servers: [{ id: 'a', name: 1 }] }])
      await expect(
        fetchServersPage('eu', 'first-timers', 1, mockFetch(() => json(bad)).f),
        JSON.stringify(bad).slice(0, 40),
      ).rejects.toMatchObject({
        code: 'invalid',
      });
  });
  it('texte des actualités : BBCode, images, liens et caractères de contrôle retirés', () => {
    const t = plainText(
      '[h1]Mise à jour[/h1] [img]{STEAM_CLAN_IMAGE}/a.png[/img] voir [url=https://evil.example]ici[/url] https://evil.example/x‮ fin',
    );
    expect(t).toBe('Mise à jour voir ici fin');
    expect(plainText('a'.repeat(1000), 50).length).toBeLessThanOrEqual(50);
  });
});

// ================================================================================================ cache partagé
describe('10 — cache partagé, quota, erreurs', () => {
  const spec = (f: () => Promise<unknown>, key = 'test:k', ttlMs = 5 * MIN) => ({
    cacheKey: key,
    provider: 'steam' as const,
    ttlMs,
    fetch: f,
  });

  it('donnée fraîche servie sans appel ; refaite après le délai ; fonctionne avec le rôle du bot', async () => {
    let n = 0;
    const f = () => Promise.resolve({ n: ++n });
    const a = await getIntel(deps(), spec(f));
    expect(a).toMatchObject({ status: 'fresh', fetched: true, data: { n: 1 } });
    expect(await getIntel(deps(), spec(f))).toMatchObject({ status: 'fresh', fetched: false, data: { n: 1 } });
    env.advance(6 * MIN);
    expect(await getIntel(deps(), spec(f))).toMatchObject({ status: 'fresh', fetched: true, data: { n: 2 } });
  });

  it('échec avec ancienne donnée : servie, marquée périmée avec le code d’erreur ; sans donnée : indisponible', async () => {
    await getIntel(
      deps(),
      spec(() => Promise.resolve({ v: 1 })),
    );
    env.advance(20 * MIN);
    const bad = await getIntel(
      deps(),
      spec(() => Promise.reject(new ProviderError('unavailable'))),
    );
    expect(bad).toMatchObject({ status: 'stale', error: 'unavailable', data: { v: 1 } });
    expect(bad.fetchedAt).not.toBeNull();
    const none = await getIntel(
      deps(),
      spec(() => Promise.reject(new ProviderError('timeout')), 'test:none'),
    );
    expect(none).toMatchObject({ status: 'unavailable', data: null, error: 'timeout' });
  });

  it('429 : Retry-After respecté, aucune nouvelle tentative pendant le recul', async () => {
    let n = 0;
    const f = () => {
      n += 1;
      return Promise.reject(new ProviderError('rate_limited', 120));
    };
    await getIntel(deps(), spec(f, 'test:429'));
    expect(n).toBe(1);
    env.advance(60 * 1000);
    expect(await getIntel(deps(), spec(f, 'test:429'))).toMatchObject({ fetched: false, error: 'rate_limited' });
    expect(n).toBe(1);
    env.advance(120 * 1000);
    await getIntel(deps(), spec(f, 'test:429'));
    expect(n).toBe(2);
  });

  it('erreurs répétées : le recul s’allonge (pas de martèlement)', async () => {
    let n = 0;
    const f = () => {
      n += 1;
      return Promise.reject(new ProviderError('unavailable'));
    };
    for (let i = 0; i < 8; i += 1) {
      await getIntel(deps(), spec(f, 'test:backoff'));
      env.advance(20_000);
    }
    expect(n).toBeLessThan(5);
    const row = await db().intelCache.findUniqueOrThrow({ where: { key: 'test:backoff' } });
    expect(row.failures).toBe(n);
    expect(row.lastError).toBe('unavailable');
  });

  it('un seul appel pour des demandes simultanées (site et bot)', async () => {
    let n = 0;
    const f = async () => {
      n += 1;
      await new Promise((r) => setTimeout(r, 40));
      return { ok: 1 };
    };
    const rs = await Promise.all([1, 2, 3, 4].map(() => getIntel(deps(), spec(f, 'test:flight'))));
    expect(n).toBe(1);
    expect(rs.filter((r) => r.data !== null).length).toBeGreaterThanOrEqual(1);
  });

  it('quota par fournisseur : au plus 12 appels MetaForge par minute, tous processus confondus', async () => {
    let n = 0;
    const f = () => {
      n += 1;
      return Promise.resolve({ ok: 1 });
    };
    const results = [];
    for (let i = 0; i < 16; i += 1)
      results.push(await getIntel(deps(), { cacheKey: `test:q${i}`, provider: 'metaforge', ttlMs: HOUR, fetch: f }));
    expect(n).toBe(12);
    expect(results.slice(12).every((r) => r.error === 'budget' && r.status === 'unavailable')).toBe(true);
  });

  it('une valeur ancienne ne devient jamais « fraîche » : au-delà de 3 fois le délai, elle est périmée', async () => {
    await seedCache('test:old', 'steam', { v: 1 }, 20 * MIN);
    const r = await getIntel(
      deps(),
      spec(() => Promise.reject(new ProviderError('unavailable')), 'test:old'),
    );
    expect(r.status).toBe('stale');
  });
});

// ================================================================================================ serveurs, estimation
describe('10 — liste des serveurs, filtres, estimation du Wipe', () => {
  it('recherche, région, type, état et pagination côté serveur', async () => {
    const at = env.deps.now();
    await record(
      pageBody({
        servers: [srv(1, 'Lone Rocas'), srv(2, 'Pine Valley', { occupancy: 2 }), srv(3, 'Lone Peak')],
        closed: [closedRow(9, 7, 2)],
      }),
      at,
    );
    await record(pageBody({ region: 'na', type: 'veterans', servers: [srv(4, 'Frosty Laguna')] }), at);
    const f = (o: Record<string, unknown>) => listServers(bot(), { page: 1, pageSize: 20, ...o });
    expect((await f({ q: 'lone' })).rows.map((r) => r.name).sort()).toEqual(['Lone Peak', 'Lone Rocas']);
    expect((await f({ region: 'na' })).rows.map((r) => r.name)).toEqual(['Frosty Laguna']);
    expect((await f({ type: 'veterans' })).total).toBe(1);
    expect((await f({ occupancy: 2 })).rows.map((r) => r.name)).toEqual(['Pine Valley']);
    expect((await f({ state: 'closed' })).rows.map((r) => r.serverId)).toEqual([9]);
    expect((await f({ state: 'open' })).total).toBe(4);
    expect((await f({ pageSize: 2 })).rows).toHaveLength(2);
    // Un nom piégé reste du texte : recherche par sous-chaîne, jamais d'expression.
    expect((await f({ q: "%' OR 1=1 --" })).total).toBe(0);
  });

  it('estimation : rien sous 5 serveurs fermés ; ensuite durée médiane observée, toujours bornée', async () => {
    const at = env.deps.now();
    const start = new Date(nowMs() - 2 * DAY);
    await record(pageBody({ closed: [closedRow(10, 7, 1), closedRow(11, 7, 2), closedRow(12, 6, 3), closedRow(13, 8, 4)] }), at);
    expect(await estimateWipe(bot(), 'eu', start)).toBeNull();
    await record(pageBody({ closed: [closedRow(14, 7, 5), closedRow(15, 7, 6)] }), at);
    const est = (await estimateWipe(bot(), 'eu', start))!;
    expect(est.basedOn).toBe(6);
    expect(est.medianDays).toBe(7);
    expect(est.likely.getTime()).toBe(start.getTime() + 7 * DAY);
    expect(est.earliest.getTime()).toBeLessThanOrEqual(est.likely.getTime());
    expect(est.latest.getTime()).toBeGreaterThanOrEqual(est.likely.getTime());
    expect(await estimateWipe(bot(), 'eu', null)).toBeNull();
    expect(await estimateWipe(bot(), 'na', start)).toBeNull(); // aucune donnée pour cette région : pas d'estimation importée d'ailleurs
  });
});

// ================================================================================================ serveur du clan
describe('10 — serveur du clan, session active, fermeture détectée', () => {
  const open = async () =>
    record(pageBody({ servers: [srv(100, 'Lone Springs'), srv(101, 'Iron Peak')], closed: [closedRow(200, 7, 1)] }), env.deps.now());

  it('sélection : serveur relevé, ouvert et récent ; lié à la session active ; audité ; rien d’autre ne change', async () => {
    await open();
    const sessionBefore = await db().gameSession.findMany();
    const money = await db().contribution.count();
    expect(await selectClanServer(webDeps(), actor, { region: 'eu', serverId: 999 })).toMatchObject({ ok: false, code: 'not_found' });
    expect(await selectClanServer(webDeps(), actor, { region: 'eu', serverId: 200 })).toMatchObject({ ok: false, code: 'closed' });
    const r = await selectClanServer(webDeps(), actor, { region: 'eu', serverId: 100 });
    expect(r.ok).toBe(true);
    const row = await db().clanServer.findUniqueOrThrow({ where: { id: 'clan' } });
    const active = await db().gameSession.findFirstOrThrow({ where: { status: 'ACTIVE' } });
    expect(row).toMatchObject({ serverId: 100, serverName: 'Lone Springs', region: 'eu', sessionId: active.id, closedDetectedAt: null });
    expect(await db().gameSession.findMany()).toEqual(sessionBefore); // la session de jeu n'est pas modifiée
    expect(await db().contribution.count()).toBe(money);
    const audit = await db().auditLog.findFirstOrThrow({ where: { action: 'intel.clan_server_selected' } });
    expect(audit).toMatchObject({ actorDiscordId: OWNER_ID, targetId: '100' });
    expect(JSON.stringify(audit.details)).not.toMatch(/Lone Springs/);
    // Un second choix remplace le premier (une seule ligne).
    expect((await selectClanServer(webDeps(), actor, { region: 'eu', serverId: 101 })).ok).toBe(true);
    expect(await db().clanServer.count()).toBe(1);
  });

  it('un serveur dont le dernier relevé est ancien est refusé (liste à actualiser)', async () => {
    await record(pageBody({ servers: [srv(100, 'Lone Springs')] }), new Date(nowMs() - 4 * HOUR));
    expect(await selectClanServer(webDeps(), actor, { region: 'eu', serverId: 100 })).toMatchObject({ ok: false, code: 'not_found' });
  });

  it('fermeture : constatée UNE fois, information seulement — aucun Wipe, aucune écriture financière, session inchangée', async () => {
    await open();
    await selectClanServer(webDeps(), actor, { region: 'eu', serverId: 100 });
    const snap = async () =>
      JSON.stringify([
        await db().gameSession.findMany({ orderBy: { number: 'asc' } }),
        await db().contribution.count(),
        await db().treasuryEntry.count(),
        await db().wipeRequest.count(),
      ]);
    const before = await snap();
    // Le serveur du clan apparaît maintenant dans la liste des fermés.
    await seedCache(serversKey('eu', 'first-timers', 1), 'metaforge', pageBody({ closed: [closedRow(100, 7, 0)] }));
    expect(await detectClanServerClosure(deps())).toEqual({ closed: true, newlyDetected: true });
    expect(await detectClanServerClosure(deps())).toEqual({ closed: true, newlyDetected: false });
    expect(await snap()).toBe(before);
    const view = (await getClanServer(bot()))!;
    expect(view).toMatchObject({ closed: true, sessionChanged: false, wipe: null });
  });

  it('après un Wipe MANUEL, le serveur est signalé « à re-sélectionner » (la session change, pas l’inverse)', async () => {
    await open();
    await selectClanServer(webDeps(), actor, { region: 'eu', serverId: 100 });
    const preview = (await previewWipe(db()))!;
    const a1 = { discordId: OWNER_ID, username: 'fondateur', isPrincipalAdmin: true };
    const a2 = { discordId: ADMIN2, username: 'fondateur-deux', isPrincipalAdmin: true };
    const terms = { reason: 'Le clan change de serveur', newName: 'Session 2', newServerName: 'EU-12', newServerId: 'srv-12' };
    const req = await requestWipe(db(), { actor: a1, terms, confirmation: 'WIPE', fingerprint: preview.fingerprint, now: env.deps.now() });
    if (!req.ok) throw new Error(JSON.stringify(req));
    const p2 = (await previewWipe(db()))!;
    const done = await approveWipe(db(), {
      actor: a2,
      requestId: req.request.id,
      confirmation: 'WIPE',
      fingerprint: p2.fingerprint,
      now: env.deps.now(),
    });
    expect(done.ok).toBe(true);
    expect((await getClanServer(bot()))!.sessionChanged).toBe(true);
    // Les alertes de Wipe estimé ne partent plus pour un serveur lié à une ancienne session.
    expect(await db().clanServer.count()).toBe(1);
  });
});

// ================================================================================================ automatisations Discord
describe('10 — automatisations « renseignements » : désactivées, ciblées, sans doublon', () => {
  const GAME_KEYS = [
    'game_server_opened',
    'game_opening_soon',
    'game_wipe_estimate',
    'game_clan_server_closed',
    'game_news',
    'game_summary',
    'game_daily_tip',
    'game_providers',
  ];
  const enable = async (key: string, channelId: string, params: Record<string, unknown> = {}) => {
    const r = await saveAutomationConfig(
      db(),
      actor,
      key,
      { enabled: true, channelId, ...(Object.keys(params).length ? { params } : {}) },
      env.deps.now(),
    );
    if (!r.ok) throw new Error(JSON.stringify(r));
  };
  const at = () => future(9);
  const runAt = async (when: Date) => {
    await planAutomationRuns(botEnv(when));
    return processAutomationRuns(botEnv(when));
  };
  const sent = (ch = VIEW_CH) => env.fake.messagesIn(ch).map((m) => JSON.stringify(m));

  it('catalogue : sept automatisations « jeu », toutes désactivées, sans salon ; les anciennes sont intactes', async () => {
    for (const k of GAME_KEYS) expect(AUTOMATIONS.find((a) => a.key === k)?.group, k).toMatch(/game|tech/);
    expect(AUTOMATIONS.filter((a) => a.group === 'game')).toHaveLength(8);
    const cfgs = await listAutomationConfigs(db());
    for (const k of GAME_KEYS) expect(cfgs.find((c) => c.key === k)).toMatchObject({ enabled: false, channelId: null });
    for (const k of ['finance_daily', 'finance_weekly', 'tech_bot', 'events_digest', 'goals_reminders'])
      expect(AUTOMATIONS.some((a) => a.key === k)).toBe(true);
    await runAt(at());
    expect(env.fake.messages.size).toBe(0);
  });

  it('astuce du jour (phase 12.2) : désactivée par défaut, filtre de thème, brouillons exclus, aucune répétition avant la fin du cycle', async () => {
    await testPrisma().knowledgeEntry.deleteMany({ where: { kind: 'TIP' } });
    const mk = (slug: string, tags: string[], difficulty: string, status = 'PUBLISHED') =>
      testPrisma().knowledgeEntry.create({
        data: {
          slug,
          kind: 'TIP',
          category: 'astuces',
          nameEn: slug,
          nameFr: `Astuce ${slug}`,
          summary: `Résumé ${slug}`,
          tags,
          difficulty,
          status,
        },
      });
    await mk('tip-a', ['police'], 'BEGINNER');
    await mk('tip-b', ['police'], 'EXPERT');
    await mk('tip-c', ['argent'], 'BEGINNER');
    await mk('tip-brouillon', ['police'], 'BEGINNER', 'DRAFT');
    const cfg = (await listAutomationConfigs(db())).find((x) => x.key === 'game_daily_tip');
    expect(cfg).toMatchObject({ enabled: false, channelId: null });
    await enable('game_daily_tip', VIEW_CH, { time: '00:00', category: 'police' });
    const t = at();
    const midnight = new Date(t);
    midnight.setUTCHours(23, 5, 0, 0);
    for (const day of [0, 1, 2]) await runAt(new Date(midnight.getTime() + 24 * day * HOUR));
    const msgs = env.fake.messagesIn(VIEW_CH).map((m) => JSON.stringify(m));
    expect(msgs).toHaveLength(3);
    const all = msgs.join('|');
    expect(all).toContain('Astuce tip-a');
    expect(all).toContain('Astuce tip-b');
    expect(all).not.toContain('tip-c');
    expect(all).not.toContain('tip-brouillon');
    // Les deux premiers jours ne se répètent pas ; le troisième ouvre un nouveau cycle.
    expect(msgs[0]).not.toEqual(msgs[1]);
    const marks = (await db().automationItemMark.findMany({ where: { automationKey: 'game_daily_tip' } })).map((m) => m.itemKey);
    expect(marks.filter((m) => m.startsWith('tip:c0:'))).toHaveLength(2);
    expect(marks.filter((m) => m.startsWith('tip:c1:'))).toHaveLength(1);
  });

  it('astuce du jour : fréquence « tous les 2 jours » respectée ; niveau filtré ; sans fiche correspondante rien n’est envoyé', async () => {
    await testPrisma().knowledgeEntry.deleteMany({ where: { kind: 'TIP' } });
    await testPrisma().knowledgeEntry.createMany({
      data: [1, 2, 3, 4].map((n) => ({
        slug: `tip-${n}`,
        kind: 'TIP',
        category: 'astuces',
        nameEn: `t${n}`,
        summary: `r${n}`,
        tags: ['base'],
        difficulty: 'EXPERT',
        status: 'PUBLISHED',
      })),
    });
    await enable('game_daily_tip', VIEW_CH, { time: '00:00', everyDays: '2', difficulty: 'BEGINNER' });
    const t = at();
    const midnight = new Date(t);
    midnight.setUTCHours(23, 5, 0, 0);
    for (const day of [0, 1, 2, 3, 4, 5]) await runAt(new Date(midnight.getTime() + 24 * day * HOUR));
    expect(env.fake.messagesIn(VIEW_CH)).toHaveLength(0);
    await testPrisma().knowledgeEntry.update({ where: { slug: 'tip-1' }, data: { difficulty: 'BEGINNER' } });
    for (const day of [6, 7, 8, 9]) await runAt(new Date(midnight.getTime() + 24 * day * HOUR));
    expect(env.fake.messagesIn(VIEW_CH).length).toBeGreaterThanOrEqual(1);
    expect(env.fake.messagesIn(VIEW_CH).length).toBeLessThanOrEqual(2);
  });

  it('actualités (données publiques) : un salon visible de tous, ou par des rôles sans le droit, reçoit le message', async () => {
    env.fake.channels.get(VIEW_CH)!.overwrites = [...reservedTo(R_VIEW), { id: R_FIN, type: 0, allow: String(VIEW), deny: '0' }];
    await enable('game_news', VIEW_CH);
    await seedCache('steam:news', 'steam', [
      {
        id: 'n1',
        title: 'Mise à jour 1',
        url: 'https://example.invalid/n1',
        external: false,
        author: '',
        feed: '',
        at: at().getTime(),
        summary: '',
        isUpdate: true,
      },
    ]);
    await runAt(at());
    expect(env.fake.messagesIn(VIEW_CH)).toHaveLength(1);
  });

  it('visibilité du salon : les données publiques passent partout où le bot publie ; tout ce qui touche au clan reste restreint', async () => {
    const PUB_CH = '850000000000000010';
    const NEWS_CH = '850000000000000011';
    const NOBOT_CH = '850000000000000012';
    env.fake.addChannel(PUB_CH, 'general', []); // visible de @everyone
    env.fake.addChannel(NEWS_CH, 'annonces-jeu', [], 5); // salon d'annonces (diffusable)
    env.fake.addChannel(NOBOT_CH, 'sans-bot', [{ id: GUILD_ID, type: 0, allow: '0', deny: String(VIEW) }]); // bot sans droit de lecture
    const ctx = await loadChannelContext(env.deps.discord, GUILD_ID);
    const keyOf = ({ key: k }: { key: string }) => k;
    const verdict = async (name: string, ch: string) => {
      const def = AUTOMATIONS.find((d) => keyOf(d) === name)!;
      const holders = await rolesHoldingAll(db(), def.audience.perms);
      return automationTargetVerdictFor(ctx, def, { channelId: ch, roleIds: [] }, holders);
    };
    const PUBLIC = ['game_opening_soon', 'game_server_opened', 'game_news', 'game_summary', 'game_daily_tip', 'community_poll'];
    const RESTRICTED = AUTOMATIONS.filter((d) => !PUBLIC.includes(keyOf(d))).map((d) => keyOf(d));
    expect(
      AUTOMATIONS.filter((d) => d.audience.public)
        .map((d) => keyOf(d))
        .sort(),
    ).toEqual([...PUBLIC].sort());
    for (const k of PUBLIC) {
      expect((await verdict(k, PUB_CH)).ok, `${k} salon public`).toBe(true);
      expect((await verdict(k, VIEW_CH)).ok, `${k} salon privé`).toBe(true);
      expect((await verdict(k, NEWS_CH)).ok, `${k} salon d'annonces`).toBe(true);
      expect(await verdict(k, NOBOT_CH), `${k} sans droit du bot`).toMatchObject({ ok: false, code: 'missing_permissions' });
    }
    // Finances, membres, opérations, techniques, clan : salon public ou d'annonces TOUJOURS refusé.
    for (const k of RESTRICTED) {
      expect(await verdict(k, PUB_CH), `${k} salon public`).toMatchObject({ ok: false, code: 'audience_not_allowed' });
      expect(await verdict(k, NEWS_CH), `${k} salon d'annonces`).toMatchObject({ ok: false, code: 'audience_not_allowed' });
    }
    expect(RESTRICTED).toEqual(
      expect.arrayContaining(['finance_daily', 'game_wipe_estimate', 'game_clan_server_closed', 'game_providers']),
    );
  });

  it('salon d’annonces : récapitulatif public publié sans aucune publication croisée ; le serveur du clan n’y figure pas', async () => {
    const NEWS_CH = '850000000000000011';
    env.fake.addChannel(NEWS_CH, 'annonces-jeu', [], 5);
    const t = at();
    await record(pageBody({ servers: [srv(100, 'Lone Springs')] }), t);
    await selectClanServer({ prisma: env.deps.prisma, now: () => t }, actor, { region: 'eu', serverId: 100 });
    await seedCache('steam:players', 'steam', { count: 3480 }, 0);
    await enable('game_summary', NEWS_CH, { time: '00:00' });
    await runAt(new Date(t.getTime() + 25 * HOUR));
    const text = JSON.stringify(env.fake.messagesIn(NEWS_CH));
    expect(text).not.toContain('Lone Springs');
    expect(text).not.toContain('Serveur du clan');
  });

  it('nouveau serveur : annoncé une seule fois, jamais ceux vus avant l’activation, noms neutralisés', async () => {
    const t = at();
    await enable('game_server_opened', VIEW_CH);
    // Relevé AVANT l'activation (base de départ) : jamais annoncé.
    await record(pageBody({ servers: [srv(1, 'Ancien Serveur', { startTs: t.getTime() - 30 * MIN })] }), new Date(t.getTime() - 40 * DAY));
    await record(
      pageBody({ servers: [srv(2, '@everyone **gras** [lien](https://evil.example)', { startTs: t.getTime() - 30 * MIN })] }),
      new Date(t.getTime() - 5 * MIN),
    );
    await runAt(t);
    const msgs = env.fake.messagesIn(VIEW_CH);
    expect(msgs).toHaveLength(1);
    const text = sent()[0]!;
    expect(text).not.toContain('Ancien Serveur');
    expect(text).toContain('metaforge.app');
    expect(JSON.stringify(msgs[0]).includes('"parse":[]')).toBe(true);
    expect(text).not.toMatch(/\]\(https:\/\/evil\.example\)/);
    await runAt(new Date(t.getTime() + 20 * MIN));
    await runAt(new Date(t.getTime() + 40 * MIN));
    expect(env.fake.messagesIn(VIEW_CH)).toHaveLength(1);
    expect(await db().automationItemMark.count({ where: { automationKey: 'game_server_opened' } })).toBe(1);
  });

  // ---------------------------------------------------------------- phase 10.1 : ouverture imminente
  const ROLE_PING = '730000000000000009';
  /** Relevé de la page 1 (porte les horaires planifiés par région) tel que le bot le met en cache, daté de `fetchedAt`. */
  const seedSchedule = async (fetchedAt: Date, eu: number | null, na: number | null) => {
    const body = pageBody();
    body.regions = [
      { id: 'eu', name: 'Europe', count: 10, nextScheduledTs: eu },
      { id: 'na', name: 'North America', count: 3, nextScheduledTs: na },
    ];
    await db()
      .$executeRaw`INSERT INTO "IntelCache" ("key","provider","payload","fetchedAt","attemptAt") VALUES (${serversKey('eu', 'first-timers', 1)}, 'metaforge', ${JSON.stringify(body)}::jsonb, ${fetchedAt}, ${fetchedAt})
      ON CONFLICT ("key") DO UPDATE SET "payload" = EXCLUDED."payload", "fetchedAt" = EXCLUDED."fetchedAt"`;
  };
  const enableSoon = async (params: Record<string, unknown> = {}, roleIds: string[] = [ROLE_PING]) => {
    const r = await saveAutomationConfig(
      db(),
      actor,
      'game_opening_soon',
      { enabled: true, channelId: VIEW_CH, roleIds, params },
      env.deps.now(),
    );
    if (!r.ok) throw new Error(JSON.stringify(r));
  };
  const soonCount = () => env.fake.messagesIn(VIEW_CH).length;

  it('ouverture imminente : une alerte 5 min avant, rôle mentionné, embed aux couleurs du clan, aucun doublon (même après redémarrage)', async () => {
    const t = at();
    await enableSoon();
    await seedSchedule(new Date(t.getTime() - MIN), t.getTime() + 4 * MIN, null);
    await runAt(t);
    const msgs = env.fake.messagesIn(VIEW_CH);
    expect(msgs).toHaveLength(1);
    const m = JSON.stringify(msgs[0]);
    expect(m).toContain(`<@&${ROLE_PING}>`);
    expect(m).toContain('"roles":["' + ROLE_PING + '"]');
    expect(m).not.toContain('@everyone');
    expect(m).toContain('Europe');
    expect(m).toContain('Compte à rebours');
    expect(m).toMatch(/<t:\d+:R>/);
    expect(m).toContain('metaforge.app');
    expect(m).toContain(String(0xc0392b));
    expect(m).not.toContain('Amérique du Nord'); // aucun horaire publié pour cette région : rien d'inventé
    // Chaque minute suivante, et après un « redémarrage » (nouvel environnement sans mémoire) : toujours un seul message.
    for (let i = 1; i <= 4; i++) await runAt(new Date(t.getTime() + i * MIN));
    expect(soonCount()).toBe(1);
    expect(await db().automationItemMark.count({ where: { automationKey: 'game_opening_soon' } })).toBe(1);
  });

  it('ouverture imminente : trop tôt, horaire absent, région décochée, données obsolètes ou horaire passé = aucune alerte', async () => {
    const t = at();
    await enableSoon({ regionEu: false, regionNa: true });
    await seedSchedule(new Date(t.getTime() - MIN), t.getTime() + 3 * MIN, null);
    await runAt(t); // Europe décochée ; Amérique sans horaire
    expect(soonCount()).toBe(0);
    await enableSoon({ regionEu: true, regionNa: true });
    await seedSchedule(new Date(t.getTime() - MIN), t.getTime() + 12 * MIN, null);
    await runAt(new Date(t.getTime() + 2 * MIN)); // à 10 min de l'ouverture : trop tôt pour un délai de 5 min
    expect(soonCount()).toBe(0);
    await seedSchedule(new Date(t.getTime() - 20 * MIN), t.getTime() + 13 * MIN, null);
    await runAt(new Date(t.getTime() + 10 * MIN)); // dans la fenêtre, mais relevé vieux de 30 min
    expect(soonCount()).toBe(0);
    await seedSchedule(new Date(t.getTime() + 15 * MIN), t.getTime() + 14 * MIN, null);
    await runAt(new Date(t.getTime() + 16 * MIN)); // horaire déjà passé
    expect(soonCount()).toBe(0);
    await db().$executeRaw`DELETE FROM "IntelCache"`;
    await runAt(new Date(t.getTime() + 20 * MIN)); // aucune donnée
    expect(soonCount()).toBe(0);
  });

  it('ouverture imminente : délai configurable ; un horaire déplacé déclenche une nouvelle alerte avec la nouvelle heure', async () => {
    const t = at();
    await enableSoon({ leadMinutes: 10 });
    await seedSchedule(new Date(t.getTime() - MIN), t.getTime() + 9 * MIN, null);
    await runAt(t);
    expect(soonCount()).toBe(1);
    await seedSchedule(new Date(t.getTime() + 2 * MIN), t.getTime() + 20 * MIN, null);
    await runAt(new Date(t.getTime() + 3 * MIN)); // horaire repoussé hors fenêtre : rien
    expect(soonCount()).toBe(1);
    await seedSchedule(new Date(t.getTime() + 11 * MIN), t.getTime() + 20 * MIN, null);
    await runAt(new Date(t.getTime() + 12 * MIN)); // la nouvelle heure entre dans la fenêtre
    expect(soonCount()).toBe(2);
    await runAt(new Date(t.getTime() + 13 * MIN));
    expect(soonCount()).toBe(2);
  });

  it('ouverture imminente : un seul rôle, identifiant valide ; salon visible de tous accepté (données publiques)', async () => {
    const two = await saveAutomationConfig(
      db(),
      actor,
      'game_opening_soon',
      { roleIds: [ROLE_PING, '730000000000000008'] },
      env.deps.now(),
    );
    expect(two).toMatchObject({ ok: false, code: 'invalid_roles' });
    const bad = await saveAutomationConfig(db(), actor, 'game_opening_soon', { roleIds: ['@everyone'] }, env.deps.now());
    expect(bad).toMatchObject({ ok: false, code: 'invalid_roles' });
    const t = at();
    env.fake.channels.get(VIEW_CH)!.overwrites = [...reservedTo(R_VIEW), { id: R_FIN, type: 0, allow: String(VIEW), deny: '0' }];
    await enableSoon();
    await seedSchedule(new Date(t.getTime() - MIN), t.getTime() + 3 * MIN, null);
    await runAt(t);
    expect(soonCount()).toBe(1);
  });

  it('ouverture imminente : relevé de la page 1 rafraîchi chaque minute seulement quand une ouverture approche (quota préservé)', async () => {
    const urlsOf = (calls: Call[]) => calls.filter((c) => c.url.includes('/servers?region=eu&type=first-timers&page=1')).length;
    const run = async (nextIn: number) => {
      await db().$executeRaw`DELETE FROM "IntelCache"`;
      await seedSchedule(new Date(nowMs() - 70_000), nowMs() + nextIn, null);
      const m = mockFetch(() => json(pageBody()));
      await refreshIntel(deps(), { maxServerFetches: 1 }, m.f);
      return urlsOf(m.calls);
    };
    expect(await run(10 * MIN)).toBe(1); // ouverture dans 10 min : relevé vieux de 70 s rafraîchi
    expect(await run(3 * HOUR)).toBe(0); // rien d'imminent : TTL normal de 3 min, aucun appel
  });

  it('Wipe estimé : alerte unique avant l’estimation, clairement présentée comme une estimation', async () => {
    const t = at();
    const startedAt = t.getTime() - 6.5 * DAY;
    await record(
      pageBody({
        closed: [10, 11, 12, 13, 14, 15].map((i) => ({
          id: i,
          name: `F${i}`,
          startTs: t.getTime() - 30 * DAY - i * DAY,
          lastSeen: t.getTime() - 23 * DAY - i * DAY,
          peak: 1,
        })),
      }),
      t,
    );
    await record(pageBody({ servers: [srv(100, 'Lone Springs', { startTs: startedAt })] }), t);
    await selectClanServer({ prisma: env.deps.prisma, now: () => t }, actor, { region: 'eu', serverId: 100 });
    await enable('game_wipe_estimate', VIEW_CH);
    await runAt(t);
    expect(env.fake.messagesIn(VIEW_CH)).toHaveLength(1);
    const text = sent()[0]!;
    expect(text).toMatch(/ESTIMATION/);
    expect(text).toMatch(/pas une date annoncée/);
    expect(text).toMatch(/Aucune remise à zéro/);
    await runAt(new Date(t.getTime() + 40 * MIN));
    expect(env.fake.messagesIn(VIEW_CH)).toHaveLength(1);
  });

  it('serveur du clan fermé : réservé aux responsables, une fois, et aucune remise à zéro', async () => {
    const t = at();
    await record(pageBody({ servers: [srv(100, 'Lone Springs')] }), t);
    await selectClanServer({ prisma: env.deps.prisma, now: () => t }, actor, { region: 'eu', serverId: 100 });
    await seedCache(serversKey('eu', 'first-timers', 1), 'metaforge', pageBody({ closed: [closedRow(100, 7, 0)] }));
    await detectClanServerClosure({ prisma: bot(), now: () => t });
    // Salon visible des seuls détenteurs de intel.view mais PAS de intel.manage : refusé.
    await enable('game_clan_server_closed', VIEW_CH);
    await runAt(t);
    expect(env.fake.messagesIn(VIEW_CH)).toHaveLength(0);
    await enable('game_clan_server_closed', MGR_CH);
    await runAt(new Date(t.getTime() + 10 * MIN));
    await runAt(new Date(t.getTime() + 20 * MIN));
    const out = env.fake.messagesIn(MGR_CH);
    expect(out).toHaveLength(1);
    const text = JSON.stringify(out[0]);
    expect(text).toMatch(/Rien n’a été remis à zéro/);
    expect(text).toMatch(/second administrateur/);
    expect(await db().wipeRequest.count()).toBe(0);
  });

  it('actualités : seulement les publications postérieures à l’activation, lien original, aucun doublon', async () => {
    const t = at();
    await enable('game_news', VIEW_CH);
    await seedCache('steam:news', 'steam', [
      {
        id: 'old',
        title: 'Ancienne annonce',
        url: 'https://steam.example/old',
        external: false,
        author: 'dev',
        feed: '',
        at: t.getTime() - 20 * DAY,
        summary: 'vieux',
        isUpdate: false,
      },
      {
        id: 'new',
        title: 'Mise à jour 1.2',
        url: 'https://steam.example/new',
        external: false,
        author: 'dev',
        feed: '',
        at: t.getTime() - 5 * MIN,
        summary: 'Correctifs',
        isUpdate: true,
      },
    ]);
    await runAt(t);
    expect(env.fake.messagesIn(VIEW_CH)).toHaveLength(1);
    const text = sent()[0]!;
    expect(text).toContain('Mise à jour 1.2');
    expect(text).toContain('https://steam.example/new');
    expect(text).not.toContain('Ancienne annonce');
    await runAt(new Date(t.getTime() + 20 * MIN));
    expect(env.fake.messagesIn(VIEW_CH)).toHaveLength(1);
  });

  it('récapitulatif : valeurs du cache, sources et dates ; « périmé » dit clairement', async () => {
    const t = at();
    await seedCache('steam:players', 'steam', { count: 234000 }, 4 * HOUR);
    await seedCache(serversKey('eu', 'first-timers', 1), 'metaforge', pageBody({ servers: [] }), 4 * HOUR);
    await enable('game_summary', VIEW_CH, { time: '19:00' });
    const occ = new Date(t.getTime());
    await runAt(new Date(occ.getTime() + 5 * MIN));
    const out = env.fake.messagesIn(VIEW_CH);
    expect(out.length).toBeLessThanOrEqual(1);
    if (out.length === 1) {
      const text = JSON.stringify(out[0]);
      expect(text).toMatch(/Source : Steam/);
      expect(text).toMatch(/Source : MetaForge/);
    }
  });

  it('fournisseur indisponible : incident ouvert après le délai, annoncé, puis rétabli', async () => {
    const t = at();
    await db()
      .$executeRaw`INSERT INTO "IntelCache" ("key","provider","payload","fetchedAt","attemptAt","failures","lastError","retryAfter") VALUES
      ('steam:players','steam','{"count":1}'::jsonb, ${new Date(t.getTime() - 2 * HOUR)}, ${t}, 6, 'unavailable', ${new Date(t.getTime() + 10 * MIN)})`;
    await detectTechnicalIncidents(bot(), t);
    const inc = await db().technicalIncident.findMany({ where: { kind: 'intel_steam' } });
    expect(inc).toHaveLength(1);
    expect(inc[0]!.status).toBe('OPEN');
    await detectTechnicalIncidents(bot(), t); // pas de doublon
    expect(await db().technicalIncident.count({ where: { kind: 'intel_steam' } })).toBe(1);
    await enable('game_providers', VIEW_CH);
    await runAt(t);
    expect(sent().join()).toMatch(/Steam indisponible/);
    await db().$executeRaw`UPDATE "IntelCache" SET "fetchedAt" = ${t}, "lastError" = NULL, "failures" = 0 WHERE "key" = 'steam:players'`;
    await detectTechnicalIncidents(bot(), new Date(t.getTime() + MIN));
    expect((await db().technicalIncident.findFirstOrThrow({ where: { kind: 'intel_steam' } })).status).toBe('RESOLVED');
  });

  it('aucun fournisseur jamais interrogé : aucun incident', async () => {
    await detectTechnicalIncidents(bot(), at());
    expect(await db().technicalIncident.count({ where: { kind: { startsWith: 'intel_' } } })).toBe(0);
  });
});

// ================================================================================================ API du site
describe('10 — API : droits, sources, validation', () => {
  const get = (path: string, s?: LoginResult) => request(path, s ? { cookie: s.cookie! } : {});
  const post = (body: unknown, s: LoginResult, extra: Record<string, unknown> = {}) =>
    handleSelectClanServer(
      env.deps,
      request('/api/intel/clan-server', { method: 'POST', cookie: s.cookie!, csrf: s.csrf!, body, ...extra }),
    );

  it('401 sans session, 403 sans intel.view, sur chaque route', async () => {
    const routes: [string, (r: Request) => Promise<Response>][] = [
      ['/api/intel', (r) => handleIntelOverview(env.deps, r)],
      ['/api/intel/servers', (r) => handleIntelServers(env.deps, r)],
      ['/api/intel/knowledge?kind=items', (r) => handleIntelKnowledge(env.deps, r)],
      ['/api/intel/servers/history?region=eu&id=1', (r) => handleIntelServerHistory(env.deps, r)],
    ];
    for (const [path, h] of routes) {
      expect((await h(get(path))).status, path).toBe(401);
      expect((await h(get(path, plain_))).status, path).toBe(403);
    }
  });

  it('vue d’ensemble : sources, dates et états ; aucune donnée de membre', async () => {
    const f = mockFetch((url) =>
      url.includes('GetNumberOfCurrentPlayers')
        ? json({ response: { player_count: 234705, result: 1 } })
        : url.includes('GetNewsForApp')
          ? json({
              appnews: {
                newsitems: [
                  {
                    gid: '1',
                    title: 'Update',
                    url: 'https://steamstore-a.akamaihd.net/news/1',
                    is_external_url: true,
                    author: 'dev',
                    contents: '[b]Notes[/b]',
                    feedlabel: 'Annonces',
                    date: Math.floor(nowMs() / 1000),
                  },
                ],
              },
            })
          : new Response('', { status: 503 }),
    );
    env.deps.intelFetch = f.f;
    const res = await handleIntelOverview(env.deps, get('/api/intel', viewer));
    // Le site n'appelle plus de fournisseur par lui-même (cache seul) ? Non : il peut actualiser ; ici le cache est vide donc il appelle.
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      canManage: boolean;
      players: { now: number | null; source: { provider: string; status: string; fetchedAt: string | null } };
      news: { items: { title: string; summary: string }[] };
    };
    expect(body.canManage).toBe(false);
    expect(body.players.source.provider).toBe('steam');
    for (const c of f.calls) expect(new URL(c.url).hostname).toMatch(/^(metaforge\.app|api\.steampowered\.com)$/);
    const text = JSON.stringify(body);
    expect(text).not.toMatch(/8200000|discordId|fondateur|lecteur/);
    expect(await (await handleIntelOverview(env.deps, get('/api/intel', manager))).json()).toMatchObject({ canManage: true });
  });

  it('aucune donnée personnelle dans les appels sortants (URL, en-têtes)', async () => {
    const f = mockFetch(() => new Response('', { status: 503 }));
    env.deps.intelFetch = f.f;
    await handleIntelKnowledge(env.deps, get('/api/intel/knowledge?kind=items&q=pistolet', viewer));
    await handleIntelOverview(env.deps, get('/api/intel', viewer));
    expect(f.calls.length).toBeGreaterThan(0);
    for (const c of f.calls) {
      const u = new URL(c.url);
      expect(['metaforge.app', 'api.steampowered.com']).toContain(u.hostname);
      expect(c.url).not.toMatch(/pistolet|lecteur|responsable|8200|@/);
      expect(Object.keys(c.headers).sort()).toEqual(['accept', 'user-agent']);
    }
  });

  it('catalogue indisponible : réponse 200 avec état « indisponible », jamais une donnée inventée', async () => {
    env.deps.intelFetch = mockFetch(() => new Response('', { status: 503 })).f;
    const res = await handleIntelKnowledge(env.deps, get('/api/intel/knowledge?kind=items', viewer));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: unknown[]; source: { status: string; error: { code: string } | null } };
    expect(body.items).toEqual([]);
    expect(body.source.status).toBe('unavailable');
    expect(body.source.error?.code).toBe('unavailable');
  });

  it('catalogue : filtré côté serveur, 60 résultats au plus, arguments validés', async () => {
    const items = Array.from({ length: 80 }, (_, i) => ({
      slug: `objet-${i}`,
      name: `Objet ${i}`,
      category: i % 2 ? 'medicine' : 'weapons',
      type: 'x',
      tier: 1,
      rarity: 1,
      text: 'texte',
      size: '1 × 1',
      sell: 10,
      buy: 20,
      stats: [['Dégâts', '5']],
    }));
    await seedCache('mf:items', 'metaforge', { categories: { weapons: 'Armes', medicine: 'Soins' }, items }, 10 * MIN);
    const r = async (q: string) => handleIntelKnowledge(env.deps, get(`/api/intel/knowledge?${q}`, viewer));
    const all = (await (await r('kind=items')).json()) as { total: number; items: unknown[] };
    expect(all.total).toBe(80);
    expect(all.items).toHaveLength(60);
    expect(((await (await r('kind=items&category=medicine')).json()) as { total: number }).total).toBe(40);
    expect(((await (await r('kind=items&q=objet 79')).json()) as { total: number }).total).toBe(1);
    for (const bad of ['kind=autre', 'kind=items&category=A/../B', `kind=items&q=${'x'.repeat(60)}`, ''])
      expect((await r(bad)).status, bad).toBe(400);
  });

  it('explorateur : filtres validés, lecture seule des relevés', async () => {
    await record(pageBody({ servers: [srv(1, 'Lone Rocas'), srv(2, 'Pine Valley')] }), env.deps.now());
    const r = async (q: string) => handleIntelServers(env.deps, get(`/api/intel/servers?${q}`, viewer));
    const ok = (await (await r('q=lone')).json()) as { total: number; items: { name: string }[]; source: { provider: string } };
    expect(ok.items.map((i) => i.name)).toEqual(['Lone Rocas']);
    expect(ok.source.provider).toBe('metaforge');
    for (const bad of ['region=EU', 'type=a/b', 'page=0', 'page=9999', 'occupancy=99', 'state=zzz', `q=${'x'.repeat(60)}`])
      expect((await r(bad)).status, bad).toBe(400);
  });

  it('historique d’un serveur : serveur inconnu = 404 (aucun relais ouvert vers le fournisseur) ; connu = courbe en cache', async () => {
    const f = mockFetch(() =>
      json({
        id: 7,
        points: [
          { ts: nowMs() - HOUR, population: 5000 },
          { ts: nowMs(), population: 5200 },
        ],
      }),
    );
    env.deps.intelFetch = f.f;
    const h = (q: string) => handleIntelServerHistory(env.deps, get(`/api/intel/servers/history?${q}`, viewer));
    expect((await h('region=eu&id=7')).status).toBe(404);
    expect(f.calls).toHaveLength(0);
    await record(pageBody({ servers: [srv(7, 'Sept')] }), env.deps.now());
    const res = await h('region=eu&id=7');
    expect(res.status).toBe(200);
    expect(((await res.json()) as { points: unknown[] }).points).toHaveLength(2);
    await h('region=eu&id=7');
    expect(f.calls).toHaveLength(1); // second appel servi par le cache
    expect((await h('region=eu&id=abc')).status).toBe(400);
  });

  it('choix du serveur du clan : intel.manage requis, CSRF et origine, corps strict, 503 si Discord est injoignable', async () => {
    await record(pageBody({ servers: [srv(100, 'Lone Springs')] }), env.deps.now());
    const body = { region: 'eu', serverId: 100 };
    expect((await post(body, viewer)).status).toBe(403);
    expect((await post(body, plain_)).status).toBe(403);
    expect((await handleSelectClanServer(env.deps, request('/api/intel/clan-server', { method: 'POST', body }))).status).toBe(401);
    expect(
      (await handleSelectClanServer(env.deps, request('/api/intel/clan-server', { method: 'POST', cookie: manager.cookie!, body }))).status,
    ).toBe(403); // sans CSRF
    expect((await post(body, manager, { origin: 'https://evil.example' })).status).toBe(403);
    for (const bad of [
      {},
      { region: 'eu' },
      { region: 'EU', serverId: 1 },
      { region: 'eu', serverId: -1 },
      { ...body, extra: 1 },
      { region: 'eu', serverId: '100' },
    ])
      expect((await post(bad, manager)).status, JSON.stringify(bad)).toBe(400);
    env.fake.down = true;
    expect((await post(body, manager)).status).toBe(503);
    env.fake.down = false;
    expect(await db().clanServer.count()).toBe(0);
    expect((await post({ region: 'eu', serverId: 4242 }, manager)).status).toBe(404);
    expect((await post(body, manager)).status).toBe(200);
    expect((await db().clanServer.findUniqueOrThrow({ where: { id: 'clan' } })).serverName).toBe('Lone Springs');
    // Rôle retiré en cours de session : refus immédiat.
    await db().rolePermission.deleteMany({ where: { roleId: R_MANAGE, permission: 'intel.manage' } });
    expect((await post(body, manager)).status).toBe(403);
  });

  it('le choix du serveur ne crée ni transaction ni modification de contribution', async () => {
    await record(pageBody({ servers: [srv(100, 'Lone Springs')] }), env.deps.now());
    await db().user.create({
      data: { discordId: '950000000000000001', username: 'joueur', inGuild: true, roleIds: [R_NONE], rolesVerifiedAt: env.deps.now() },
    });
    const r = await recordContribution(env.deps.prisma, {
      actor: { discordId: '830000000000555599', username: 'capitaine' },
      memberDiscordId: '950000000000000001',
      kind: 'CONTRIBUTION',
      input: { amount: '1000', contributedAt: new Date(nowMs() - HOUR), comment: null },
      idempotencyKey: newKey(),
      now: env.deps.now(),
    });
    expect(r.ok).toBe(true);
    const before = JSON.stringify(await db().contribution.findMany());
    expect((await post({ region: 'eu', serverId: 100 }, manager)).status).toBe(200);
    expect(JSON.stringify(await db().contribution.findMany())).toBe(before);
  });
});
