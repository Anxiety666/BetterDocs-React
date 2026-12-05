import { beforeEach, describe, expect, it } from 'vitest';
import { applyMemberState, markMemberLeft } from '@robrun/core';
import { authenticate } from '@/server/guard';
import { handleLogin, handleLogout, handleCallback } from '@/server/handlers/auth';
import { STATE_COOKIE } from '@/lib/constants';
import {
  APP,
  GUILD_ID,
  OWNER_ID,
  ROLE_ADMIN,
  ROLE_MEMBER,
  U_ADMIN,
  U_MEMBER,
  U_MULTI,
  U_NOROLE,
  U_OUTSIDER,
  cookiesOf,
  login,
  request,
  seedMembers,
  setup,
  type Env,
} from './helpers';

let env: Env;
beforeEach(async () => {
  env = await setup();
  seedMembers(env);
});

const outcome = (cookie: string | null, required: Parameters<typeof authenticate>[2]) => authenticate(env.deps, cookie, required);

describe('flux OAuth2 (Authorization Code)', () => {
  it('redirige vers Discord avec les seuls scopes nécessaires et un state lié au navigateur', async () => {
    const res = await handleLogin(env.deps, request('/api/auth/login'));
    expect(res.status).toBe(303);
    const url = new URL(res.headers.get('location')!);
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('scope')).toBe('identify guilds.members.read');
    expect(url.searchParams.get('client_id')).toBe('222222222222222222');
    expect(url.searchParams.get('redirect_uri')).toBe(`${APP}/api/auth/callback`);
    const state = url.searchParams.get('state')!;
    expect(state.length).toBeGreaterThanOrEqual(40);
    expect(cookiesOf(res)[STATE_COOKIE]).toBe(state);
    const setCookie = res.headers.getSetCookie()[0]!;
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/SameSite=Lax/);
    expect(res.headers.get('location')).not.toContain(env.config.clientSecret);
  });

  it('génère un state différent à chaque tentative', async () => {
    const a = new URL((await handleLogin(env.deps, request('/api/auth/login'))).headers.get('location')!).searchParams.get('state');
    const b = new URL((await handleLogin(env.deps, request('/api/auth/login'))).headers.get('location')!).searchParams.get('state');
    expect(a).not.toBe(b);
  });

  it('refuse un callback sans cookie de state, sans state, ou avec un state falsifié', async () => {
    const code = env.fake.issueCode(U_MEMBER);
    const noCookie = await handleCallback(env.deps, request(`/api/auth/callback?code=${code}&state=abc`));
    expect(noCookie.headers.get('location')).toContain('erreur=state-invalide');
    expect((await login(env, U_MEMBER, { state: null })).location).toContain('erreur=state-invalide');
    expect((await login(env, U_MEMBER, { state: 'falsifie' })).location).toContain('erreur=state-invalide');
    expect(await env.deps.prisma.session.count()).toBe(0);
    // le code Discord n'a même pas été échangé
    expect(env.fake.calls.some((c) => c.path === '/oauth2/token')).toBe(false);
  });

  it('connecte un membre autorisé : cookie HttpOnly/SameSite, session en base, aucun jeton OAuth conservé, jeton révoqué', async () => {
    const r = await login(env, U_MEMBER);
    expect(r.location).toBe(`${APP}/`);
    const cookie = r.response.headers.getSetCookie().find((c) => c.startsWith('rr_session='))!;
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Path=\//);
    // Le cookie ne contient qu'un jeton aléatoire opaque, et la base n'en garde que l'empreinte.
    const s = await env.deps.prisma.session.findFirstOrThrow();
    expect(s.tokenHash).not.toBe(r.sessionToken);
    const dump = JSON.stringify({
      sessions: await env.deps.prisma.session.findMany(),
      users: await env.deps.prisma.user.findMany(),
      audit: await env.deps.prisma.auditLog.findMany(),
    });
    expect(dump).not.toContain(r.sessionToken!);
    expect(dump).not.toContain('access-');
    await new Promise((res) => setTimeout(res, 10));
    expect(env.fake.revoked.length).toBe(1); // jeton révoqué
    expect(env.fake.calls.find((c) => c.path.startsWith('/users/@me/guilds'))).toBeTruthy();
    const user = await env.deps.prisma.user.findUniqueOrThrow({ where: { discordId: U_MEMBER } });
    expect(user).toMatchObject({ inGuild: true, roleIds: [ROLE_MEMBER], username: 'membre' });
  });

  it('marque le cookie Secure en production', async () => {
    const prod = await setup({ NODE_ENV: 'production', DISCORD_REDIRECT_URI: 'https://rob.example.org/api/auth/callback' });
    seedMembers(prod);
    const r = await login(prod, U_MEMBER);
    expect(r.response.headers.getSetCookie().find((c) => c.includes('rr_session='))).toMatch(/; Secure/);
    expect(r.location).toBe('https://rob.example.org/');
  });

  it("l'authentification échoue proprement si le code est invalide", async () => {
    const start = await handleLogin(env.deps, request('/api/auth/login'));
    const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
    const res = await handleCallback(
      env.deps,
      request(`/api/auth/callback?code=invalide&state=${state}`, { cookie: `${STATE_COOKIE}=${state}` }),
    );
    expect(res.headers.get('location')).toContain('erreur=echec-connexion');
    expect(await env.deps.prisma.session.count()).toBe(0);
  });

  it("annulation par l'utilisateur (error=access_denied)", async () => {
    const start = await handleLogin(env.deps, request('/api/auth/login'));
    const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
    const res = await handleCallback(
      env.deps,
      request(`/api/auth/callback?error=access_denied&state=${state}`, { cookie: `${STATE_COOKIE}=${state}` }),
    );
    expect(res.headers.get('location')).toContain('erreur=annule');
  });

  it('limite le débit des tentatives de connexion, par IP (proxy de confiance)', async () => {
    const trusted = await setup({ TRUST_PROXY: 'true' });
    const from = (ip: string) => handleLogin(trusted.deps, new Request(`${APP}/api/auth/login`, { headers: { 'x-forwarded-for': ip } }));
    let last = '';
    for (let i = 0; i < 25; i++) last = (await from('203.0.113.7')).headers.get('location') ?? '';
    expect(last).toContain('erreur=trop-de-requetes');
    // Un autre client n'est pas pénalisé.
    expect((await from('203.0.113.8')).headers.get('location')).toContain('/oauth2/authorize');
  });

  it('ignore une IP forgée en début de X-Forwarded-For (seule la dernière entrée, ajoutée par le proxy, compte)', async () => {
    const trusted = await setup({ TRUST_PROXY: 'true' });
    const attempt = (spoof: string) =>
      handleLogin(trusted.deps, new Request(`${APP}/api/auth/login`, { headers: { 'x-forwarded-for': `${spoof}, 198.51.100.9` } }));
    let last = '';
    for (let i = 0; i < 25; i++) last = (await attempt(`10.0.0.${i}`)).headers.get('location') ?? '';
    expect(last).toContain('erreur=trop-de-requetes'); // la même IP réelle, malgré des IP forgées différentes
  });

  it('sans proxy de confiance, X-Forwarded-For est ignoré et un seul client ne peut pas épuiser le quota global rapidement', async () => {
    let last = '';
    for (let i = 0; i < 25; i++)
      last =
        (await handleLogin(env.deps, new Request(`${APP}/api/auth/login`, { headers: { 'x-forwarded-for': `10.0.0.${i}` } }))).headers.get(
          'location',
        ) ?? '';
    expect(last).toContain('/oauth2/authorize'); // plafond x10 quand l'IP est inconnue
  });
});

describe("scénarios d'accès", () => {
  it('utilisateur non connecté : aucune session, aucun accès', async () => {
    expect((await outcome(null, ['dashboard.view'])).status).toBe('unauthenticated');
    expect((await outcome('rr_session=devine', ['dashboard.view'])).status).toBe('unauthenticated');
    expect((await outcome('rr_session=' + 'a'.repeat(500), [])).status).toBe('unauthenticated');
  });

  it('utilisateur extérieur au serveur : refusé, aucune session, aucun compte privilégié', async () => {
    const r = await login(env, U_OUTSIDER);
    expect(r.location).toBe(`${APP}/acces-refuse?raison=hors-serveur`);
    expect(r.cookie).toBeNull();
    expect(await env.deps.prisma.session.count()).toBe(0);
    expect(await env.deps.prisma.user.count({ where: { discordId: U_OUTSIDER, inGuild: true } })).toBe(0);
    expect(await env.deps.prisma.auditLog.count({ where: { action: 'login.denied' } })).toBe(1);
  });

  it('membre du serveur sans permission : refusé, aucune session', async () => {
    const r = await login(env, U_NOROLE);
    expect(r.location).toBe(`${APP}/acces-refuse?raison=aucune-permission`);
    expect(r.cookie).toBeNull();
    expect(await env.deps.prisma.session.count()).toBe(0);
  });

  it('utilisateur à plusieurs rôles : cumul des permissions', async () => {
    const r = await login(env, U_MULTI);
    const o = await outcome(r.cookie, []);
    expect(o.status === 'ok' && [...o.ctx.permissions].sort()).toEqual(['audit.view', 'dashboard.view', 'profile.view']);
  });

  it('accès direct à une route interdite : refus côté serveur même avec une session valide', async () => {
    const r = await login(env, U_MEMBER);
    const o = await outcome(r.cookie, ['admin.access']);
    expect(o).toMatchObject({ status: 'forbidden', reason: 'permission-insuffisante' });
    const both = await outcome(r.cookie, ['admin.access', 'permissions.manage']);
    expect(both.status).toBe('forbidden');
  });

  it("l'administrateur principal obtient toutes les permissions sans rôle, à condition d'être membre", async () => {
    env.fake.addMember({ id: OWNER_ID, username: 'proprio', roles: [] });
    const r = await login(env, OWNER_ID);
    const o = await outcome(r.cookie, ['admin.access', 'permissions.manage', 'audit.view']);
    expect(o.status === 'ok' && o.ctx.isOwner).toBe(true);
    // Même identifiant mais hors serveur : rien.
    env.fake.members.delete(OWNER_ID);
    expect((await login(env, OWNER_ID)).location).toContain('hors-serveur');
  });

  it("un autre compte ne peut pas devenir administrateur principal (seul l'ID configuré compte)", async () => {
    env.fake.addMember({ id: '800000000000000099', username: OWNER_ID, roles: [] }); // pseudo = ID de l'admin
    const r = await login(env, '800000000000000099');
    expect(r.location).toContain('aucune-permission');
  });
});

describe('synchronisation pendant une session active', () => {
  it("retrait d'un rôle (événement du bot) : effet immédiat à la requête suivante", async () => {
    const r = await login(env, U_ADMIN);
    expect((await outcome(r.cookie, ['admin.access', 'permissions.manage'])).status).toBe('ok');
    await applyMemberState(env.deps.prisma, { discordId: U_ADMIN, username: 'admin', roleIds: [] }, { guildId: GUILD_ID });
    expect((await outcome(r.cookie, ['admin.access'])).status).toBe('forbidden');
  });

  it("retrait d'un rôle sans événement (bot hors ligne) : détecté par la revérification Discord pour le sensible", async () => {
    const r = await login(env, U_ADMIN);
    env.fake.members.get(U_ADMIN)!.roles = [];
    // Cache encore frais (< 10 s, seuil « sensible ») : pas encore de revérification.
    env.fake.calls.length = 0;
    expect((await outcome(r.cookie, ['admin.access'])).status).toBe('ok');
    expect(env.fake.calls.length).toBe(0);
    // Au-delà de la fraîcheur « sensible » (10 s) : revérification en direct, droits retirés.
    env.advance(90_000);
    expect((await outcome(r.cookie, ['admin.access'])).status).toBe('forbidden');
    expect(env.fake.calls.length).toBe(1);
  });

  it('départ du serveur pendant la session (événement) : session révoquée', async () => {
    const r = await login(env, U_MEMBER);
    await markMemberLeft(env.deps.prisma, U_MEMBER, 'test');
    expect((await outcome(r.cookie, ['dashboard.view'])).status).toBe('unauthenticated');
  });

  it('départ du serveur sans événement : détecté en direct, droits refusés et sessions supprimées', async () => {
    const r = await login(env, U_ADMIN);
    env.fake.members.delete(U_ADMIN);
    env.advance(90_000);
    expect(await outcome(r.cookie, ['admin.access'])).toMatchObject({ status: 'forbidden', reason: 'hors-serveur' });
    expect(await env.deps.prisma.session.count()).toBe(0);
    expect((await outcome(r.cookie, [])).status).toBe('unauthenticated');
  });

  it('suppression du rôle : permissions retirées immédiatement', async () => {
    const r = await login(env, U_ADMIN);
    const { handleRoleDeleted } = await import('@robrun/core');
    await handleRoleDeleted(env.deps.prisma, ROLE_ADMIN);
    expect((await outcome(r.cookie, ['dashboard.view'])).status).toBe('forbidden');
  });
});

describe('sessions', () => {
  it("expiration absolue : la session n'est plus acceptée et est supprimée", async () => {
    const r = await login(env, U_MEMBER);
    expect((await outcome(r.cookie, ['dashboard.view'])).status).toBe('ok');
    env.advance(25 * 3_600_000);
    expect((await outcome(r.cookie, ['dashboard.view'])).status).toBe('unauthenticated');
    expect(await env.deps.prisma.session.count()).toBe(0);
  });

  it('expiration absolue même si la session reste active en permanence', async () => {
    const r = await login(env, U_MEMBER);
    for (let h = 1; h <= 23; h++) {
      env.advance(3_600_000); // une requête par heure : jamais d'inactivité prolongée
      expect((await outcome(r.cookie, ['dashboard.view'])).status).toBe('ok');
    }
    env.advance(3_600_000 + 60_000); // 24 h + 1 min depuis la connexion
    expect((await outcome(r.cookie, ['dashboard.view'])).status).toBe('unauthenticated');
  });

  it('expiration par inactivité', async () => {
    const r = await login(env, U_MEMBER);
    env.advance(3 * 3_600_000); // > 2 h d'inactivité, < 24 h
    expect((await outcome(r.cookie, ['dashboard.view'])).status).toBe('unauthenticated');
  });

  it('une nouvelle connexion émet un nouveau jeton (pas de fixation de session)', async () => {
    const a = await login(env, U_MEMBER);
    const b = await login(env, U_MEMBER);
    expect(a.sessionToken).not.toBe(b.sessionToken);
  });

  it('déconnexion : CSRF obligatoire, session détruite, cookie effacé, jeton inutilisable ensuite', async () => {
    const r = await login(env, U_MEMBER);
    const form = (csrf: string) =>
      new Request(`${APP}/api/auth/logout`, {
        method: 'POST',
        headers: { cookie: r.cookie!, origin: APP, 'content-type': 'application/x-www-form-urlencoded' },
        body: `csrf=${csrf}`,
      });
    expect((await handleLogout(env.deps, form('faux'))).status).toBe(403);
    expect(await env.deps.prisma.session.count()).toBe(1);
    const crossSite = new Request(`${APP}/api/auth/logout`, {
      method: 'POST',
      headers: { cookie: r.cookie!, origin: 'https://evil.example', 'content-type': 'application/x-www-form-urlencoded' },
      body: `csrf=${r.csrf}`,
    });
    expect((await handleLogout(env.deps, crossSite)).status).toBe(403);
    const ok = await handleLogout(env.deps, form(r.csrf!));
    expect(ok.status).toBe(303);
    expect(ok.headers.getSetCookie()[0]).toMatch(/rr_session=;.*Max-Age=0/);
    expect(await env.deps.prisma.session.count()).toBe(0);
    expect((await outcome(r.cookie, [])).status).toBe('unauthenticated');
  });
});

describe('Discord indisponible', () => {
  it('connexion impossible (aucune session créée, message dédié)', async () => {
    const start = await handleLogin(env.deps, request('/api/auth/login'));
    const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
    const code = env.fake.issueCode(U_MEMBER);
    env.fake.down = true;
    const res = await handleCallback(
      env.deps,
      request(`/api/auth/callback?code=${code}&state=${state}`, { cookie: `${STATE_COOKIE}=${state}` }),
    );
    expect(res.headers.get('location')).toContain('erreur=discord-indisponible');
    expect(await env.deps.prisma.session.count()).toBe(0);
  });

  it("permission sensible : aucun privilège non vérifié ('unavailable')", async () => {
    const r = await login(env, U_ADMIN);
    env.advance(90_000);
    env.fake.down = true;
    expect((await outcome(r.cookie, ['admin.access'])).status).toBe('unavailable');
  });

  it('permission ordinaire : plus aucune tolérance — cache > 60 s et Discord indisponible => refus', async () => {
    const r = await login(env, U_MEMBER);
    env.advance(30_000);
    env.fake.down = true;
    expect((await outcome(r.cookie, ['dashboard.view'])).status).toBe('ok'); // cache de 30 s : encore valable, aucun appel nécessaire
    env.advance(40_000); // 70 s depuis la dernière vérification
    expect((await outcome(r.cookie, ['dashboard.view'])).status).toBe('unavailable');
    env.advance(50 * 60_000); // l'ancienne « grâce d'une heure » n'existe plus
    expect((await outcome(r.cookie, ['dashboard.view'])).status).toBe('unavailable');
  });

  it('jeton du bot révoqué (401) : jamais interprété comme une autorisation', async () => {
    const r = await login(env, U_ADMIN);
    env.advance(90_000);
    env.fake.forceStatus = 401;
    expect((await outcome(r.cookie, ['admin.access'])).status).toBe('unavailable');
  });
});
