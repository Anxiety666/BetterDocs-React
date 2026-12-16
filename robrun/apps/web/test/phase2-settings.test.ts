import { beforeEach, describe, expect, it } from 'vitest';
import { handleGetLogo, handleGetSettings, handleSetLogo, handleUpdateSettings } from '@/server/handlers/settings';
import { R, call, json, member, request, setupPhase2, type Env, type LoginResult } from './phase2-helpers';

let env: Env;
beforeEach(async () => {
  env = await setupPhase2();
});

interface SettingsJson {
  settings: {
    displayName: string;
    primaryColor: string;
    welcomeMessage: string;
    serverDescription: string;
    version: number;
    hasLogo: boolean;
    logoVersion: number;
  };
  canManage?: boolean;
}
const get = (s: LoginResult | null) => handleGetSettings(env.deps, request('/api/settings', { cookie: s?.cookie ?? undefined }));
const patch = (s: LoginResult | null, body: unknown, extra: Parameters<typeof request>[1] = {}) =>
  handleUpdateSettings(env.deps, request('/api/settings', { method: 'PATCH', ...(s ? call(s) : {}), body, ...extra }));
const putLogo = (s: LoginResult, body: unknown) =>
  handleSetLogo(env.deps, request('/api/settings/logo', { method: 'PUT', ...call(s), body }));
const publicLogo = (headers: Record<string, string> = {}) =>
  handleGetLogo(env.deps, new Request('http://localhost:3000/api/site/logo', { headers }));

/** PNG minimal valide pour la validation d'en-tête (signature + IHDR). */
function png(w: number, h: number, extra = 0): Buffer {
  const b = Buffer.alloc(33 + extra);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
}
const b64 = (b: Buffer) => b.toString('base64');

describe('réglages du site — permissions', () => {
  it('lecture : settings.view ; écriture : settings.manage (la lecture seule ne suffit pas)', async () => {
    const viewer = await member(env, 'lecteur', [R.SETTINGS_VIEW]);
    const manager = await member(env, 'gestionnaire', [R.SETTINGS_MANAGE]);
    const nobody = await member(env, 'rien', [R.PROFILE, R.BOT]);
    expect((await get(null)).status).toBe(401);
    expect((await get(nobody.session)).status).toBe(403);
    expect((await get(viewer.session)).status).toBe(200);
    expect((await json<SettingsJson>(await get(viewer.session))).canManage).toBe(false);
    expect((await patch(viewer.session, { expectedVersion: 1, displayName: 'Piraté' })).status).toBe(403);
    expect((await putLogo(viewer.session, { expectedVersion: 1, data: null })).status).toBe(403);
    expect((await patch(manager.session, { expectedVersion: 1, displayName: 'Légitime' })).status).toBe(200);
    expect((await env.deps.prisma.siteSettings.findUniqueOrThrow({ where: { id: 'site' } })).displayName).toBe('Légitime');
  });

  it('CSRF, origine et corps sont contrôlés ; aucun secret ni réglage d’infrastructure n’est modifiable ni exposé', async () => {
    const m = await member(env, 'gestionnaire', [R.SETTINGS_MANAGE]);
    expect((await patch(m.session, { expectedVersion: 1, displayName: 'x' }, { csrf: 'faux' })).status).toBe(403);
    expect((await patch(m.session, { expectedVersion: 1, displayName: 'x' }, { origin: 'https://evil.example' })).status).toBe(403);
    for (const field of [
      'sessionSecret',
      'botToken',
      'DISCORD_BOT_TOKEN',
      'databaseUrl',
      'guildId',
      'adminDiscordUserId',
      'appOrigin',
      'DATABASE_URL',
    ]) {
      expect((await patch(m.session, { expectedVersion: 1, [field]: 'x' })).status, field).toBe(400);
    }
    const text = await (await get(m.session)).text();
    for (const secret of [env.config.botToken, env.config.sessionSecret, env.config.clientSecret, process.env.TEST_DATABASE_URL!]) {
      expect(text).not.toContain(secret);
    }
    expect(Object.keys((JSON.parse(text) as SettingsJson).settings).sort()).toEqual(
      [
        'assistantName',
        'botName',
        'communityUrl',
        'footerText',
        'helpUrl',
        'mascotName',
        'platformName',
        'secondaryColor',
        'tagline',
        'displayName',
        'hasLogo',
        'logoVersion',
        'primaryColor',
        'serverDescription',
        'updatedAt',
        'updatedBy',
        'version',
        'welcomeMessage',
      ].sort(),
    );
  });
});

describe('réglages du site — validation et concurrence', () => {
  it('valide nom, couleur (hexadécimal, contraste suffisant sur le fond sombre) et textes', async () => {
    const m = await member(env, 'gestionnaire', [R.SETTINGS_MANAGE]);
    const bad: Record<string, unknown>[] = [
      { displayName: '' },
      { displayName: 'x'.repeat(41) },
      { displayName: 'Nom‮inversé' },
      { primaryColor: 'red' },
      { primaryColor: '#fff' },
      { primaryColor: '#c0392b;background:url(//evil)' },
      { primaryColor: 'url(javascript:alert(1))' },
      { primaryColor: '#101010' }, // trop sombre pour le fond
      { welcomeMessage: 'x'.repeat(501) },
      { serverDescription: 'x'.repeat(1001) },
    ];
    for (const body of bad) {
      // 400 (schéma : champ démesuré) ou 422 (règle métier) : dans les deux cas, refusé et rien n'est écrit.
      expect([400, 422], JSON.stringify(body)).toContain((await patch(m.session, { expectedVersion: 1, ...body })).status);
    }
    expect(await env.deps.prisma.siteSettings.count()).toBe(0);
    expect((await patch(m.session, { expectedVersion: 1 })).status).toBe(400);
    const ok = await patch(m.session, {
      expectedVersion: 1,
      displayName: ' Mon  Clan ',
      primaryColor: '#1ABC9C',
      welcomeMessage: 'Bienvenue\r\nà bord',
      serverDescription: 'Un serveur.',
    });
    expect(ok.status).toBe(200);
    expect((await json<SettingsJson>(ok)).settings).toMatchObject({
      displayName: 'Mon Clan',
      primaryColor: '#1abc9c',
      welcomeMessage: 'Bienvenue\nà bord',
      version: 2,
    });
  });

  it('une version périmée est refusée avec l’état courant ; deux modifications simultanées : un seul gagnant', async () => {
    const m = await member(env, 'gestionnaire', [R.SETTINGS_MANAGE]);
    expect((await patch(m.session, { expectedVersion: 1, displayName: 'A' })).status).toBe(200);
    const stale = await patch(m.session, { expectedVersion: 1, displayName: 'B' });
    expect(stale.status).toBe(409);
    expect(await json<{ current: SettingsJson['settings'] }>(stale)).toMatchObject({ current: { displayName: 'A', version: 2 } });
    const results = await Promise.all(['C', 'D', 'E'].map((n) => patch(m.session, { expectedVersion: 2, displayName: n })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
  });

  it('fonctionne sur une base sans ligne de réglages (valeurs d’origine) et la crée à la première écriture', async () => {
    const m = await member(env, 'gestionnaire', [R.SETTINGS_MANAGE]);
    expect(await env.deps.prisma.siteSettings.count()).toBe(0);
    expect((await json<SettingsJson>(await get(m.session))).settings).toMatchObject({
      displayName: 'ROB RUN',
      primaryColor: '#c0392b',
      version: 1,
    });
    expect((await patch(m.session, { expectedVersion: 1, welcomeMessage: 'Salut' })).status).toBe(200);
    expect(await env.deps.prisma.siteSettings.count()).toBe(1);
  });

  it('journalise les changements (noms des champs, ancienne et nouvelle couleur) sans copier les textes', async () => {
    const m = await member(env, 'gestionnaire', [R.SETTINGS_MANAGE]);
    await patch(m.session, { expectedVersion: 1, primaryColor: '#1abc9c', welcomeMessage: 'Message interne' });
    const e = await env.deps.prisma.auditLog.findFirstOrThrow({ where: { action: 'settings.updated' } });
    expect(e.details).toEqual({ changed: { primaryColor: { from: '#c0392b', to: '#1abc9c' }, welcomeMessage: true } });
    expect(JSON.stringify(e)).not.toContain('Message interne');
  });
});

describe('logo du site', () => {
  it('accepte un PNG valide, le sert publiquement avec des en-têtes restrictifs, ETag et 304', async () => {
    const m = await member(env, 'gestionnaire', [R.SETTINGS_MANAGE]);
    expect((await publicLogo()).status).toBe(404);
    const res = await putLogo(m.session, { expectedVersion: 1, data: b64(png(64, 64, 200)) });
    expect(res.status).toBe(200);
    expect((await json<SettingsJson>(res)).settings).toMatchObject({ hasLogo: true, logoVersion: 1, version: 2 });
    const served = await publicLogo();
    expect(served.status).toBe(200);
    expect(served.headers.get('content-type')).toBe('image/png');
    expect(served.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(Buffer.from(await served.arrayBuffer()).equals(png(64, 64, 200))).toBe(true);
    const etag = served.headers.get('etag')!;
    expect((await publicLogo({ 'if-none-match': etag })).status).toBe(304);
  });

  it('refuse SVG, GIF, HTML, fichiers vides, trop grands, dimensions hors bornes, base64 invalide', async () => {
    const m = await member(env, 'gestionnaire', [R.SETTINGS_MANAGE]);
    // (le contrôle fin des formats/dimensions est testé unitairement dans packages/core/test/phase2.test.ts ; ici : bout en bout,
    // en restant sous la limite de débit de 6 téléversements par minute)
    const attempts: [string, unknown][] = [
      ['svg', b64(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'))],
      ['gif', b64(Buffer.from('GIF89a' + 'x'.repeat(60)))],
      ['png trop grand (dimensions)', b64(png(4000, 100))],
      ['png trop lourd', b64(png(64, 64, 300 * 1024))],
    ];
    for (const [name, data] of attempts)
      expect((await putLogo(m.session, { expectedVersion: 1, data })).status, name).toBeGreaterThanOrEqual(400);
    expect((await putLogo(m.session, { expectedVersion: 1, data: '***pas-du-base64***' })).status).toBe(400);
    expect((await publicLogo()).status).toBe(404);
    expect((await env.deps.prisma.siteSettings.findUnique({ where: { id: 'site' } }))?.logoData ?? null).toBeNull();
  });

  it('le type annoncé ne fait pas foi : un fichier HTML déguisé en PNG est refusé, un JPEG et un WebP valides sont reconnus', async () => {
    const m = await member(env, 'gestionnaire', [R.SETTINGS_MANAGE]);
    expect((await putLogo(m.session, { expectedVersion: 1, data: b64(Buffer.from('<script>alert(1)</script>')) })).status).toBe(422);
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x40, 0x00, 0x40, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const j = await putLogo(m.session, { expectedVersion: 1, data: b64(jpeg) });
    expect(j.status, await j.clone().text()).toBe(200);
    expect((await publicLogo()).headers.get('content-type')).toBe('image/jpeg');
    const webp = Buffer.alloc(40);
    webp.write('RIFF', 0);
    webp.write('WEBP', 8);
    webp.write('VP8X', 12);
    webp.writeUIntLE(63, 24, 3);
    webp.writeUIntLE(63, 27, 3);
    expect((await putLogo(m.session, { expectedVersion: 2, data: b64(webp) })).status).toBe(200);
    expect((await publicLogo()).headers.get('content-type')).toBe('image/webp');
  });

  it('retrait du logo, concurrence et audit', async () => {
    const m = await member(env, 'gestionnaire', [R.SETTINGS_MANAGE]);
    await putLogo(m.session, { expectedVersion: 1, data: b64(png(32, 32)) });
    expect((await putLogo(m.session, { expectedVersion: 1, data: null })).status).toBe(409);
    expect((await putLogo(m.session, { expectedVersion: 2, data: null })).status).toBe(200);
    expect((await publicLogo()).status).toBe(404);
    const actions = (await env.deps.prisma.auditLog.findMany({ where: { targetType: 'settings' }, orderBy: { createdAt: 'asc' } })).map(
      (a) => a.action,
    );
    expect(actions).toEqual(['settings.logo_set', 'settings.logo_removed']);
  });
});
