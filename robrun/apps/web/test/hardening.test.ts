import { beforeEach, describe, expect, it } from 'vitest';
import { createPrisma } from '@robrun/db';
import { handleCallback, handleLogin } from '@/server/handlers/auth';
import { handleListRoles, handleSetRolePermissions } from '@/server/handlers/admin';
import { authenticate } from '@/server/guard';
import { resetRateLimits } from '@/server/rate-limit';
import { parseCookies } from '@/server/security';
import { STATE_COOKIE } from '@/lib/constants';
import { APP, ROLE_MEMBER, U_ADMIN, U_MANAGER, login, request, seedMembers, setup, type Env } from './helpers';

let env: Env;
beforeEach(async () => {
  env = await setup();
  seedMembers(env);
});

describe('cookies', () => {
  it('un cookie nommé __proto__ / constructor ne pollue pas et ne masque rien', () => {
    const c = parseCookies('__proto__=x; constructor=y; a=b; a=z');
    expect(Object.getPrototypeOf(c)).toBeNull();
    expect(Object.keys(c).sort()).toEqual(['__proto__', 'a', 'constructor']);
    expect(c.a).toBe('b'); // le premier gagne
    expect(({} as Record<string, unknown>).x).toBeUndefined(); // Object.prototype intact
  });

  it("un cookie de session nommé comme une propriété d'Object.prototype n'est pas pris pour le cookie de session", async () => {
    expect((await authenticate(env.deps, 'toString=abc; hasOwnProperty=def', [])).status).toBe('unauthenticated');
  });
});

describe('flux OAuth2 — durcissements', () => {
  it('les redirections du flux interdisent l’en-tête Referer (le code et le state ne fuient pas)', async () => {
    const start = await handleLogin(env.deps, request('/api/auth/login'));
    expect(start.headers.get('referrer-policy')).toBe('no-referrer');
    const bad = await handleCallback(env.deps, request('/api/auth/callback?code=x&state=faux'));
    expect(bad.headers.get('referrer-policy')).toBe('no-referrer');
    const ok = await login(env, U_ADMIN);
    expect(ok.response.headers.get('referrer-policy')).toBe('no-referrer');
  });

  it("un flot de retours avec un state invalide ne remplit pas le journal d'audit", async () => {
    const trusted = await setup({ TRUST_PROXY: 'true' });
    const hit = () =>
      handleCallback(
        trusted.deps,
        new Request(`${APP}/api/auth/callback?code=x&state=faux`, {
          headers: { 'x-forwarded-for': '203.0.113.50', cookie: `${STATE_COOKIE}=autre` },
        }),
      );
    for (let i = 0; i < 15; i++) await hit();
    const logged = await trusted.deps.prisma.auditLog.count({ where: { action: 'login.state_invalid' } });
    expect(logged).toBeGreaterThanOrEqual(1);
    expect(logged).toBeLessThanOrEqual(3);
  });
});

describe('limitation de débit partagée entre instances (bout en bout)', () => {
  it('deux instances du site (deux connexions, deux mémoires) partagent le quota de connexion par IP', async () => {
    const trusted = await setup({ TRUST_PROXY: 'true' });
    const secondPrisma = createPrisma(process.env.TEST_DATABASE_URL!);
    try {
      const instances = [trusted.deps, { ...trusted.deps, prisma: secondPrisma }];
      let denied = 0;
      for (let i = 0; i < 30; i++) {
        resetRateLimits(); // chaque instance a sa propre mémoire locale : seul PostgreSQL relie les deux
        const res = await handleLogin(
          instances[i % 2]!,
          new Request(`${APP}/api/auth/login`, { headers: { 'x-forwarded-for': '203.0.113.77' } }),
        );
        if ((res.headers.get('location') ?? '').includes('trop-de-requetes')) denied++;
      }
      expect(denied).toBe(10); // 20 autorisées au total (et non 20 par instance)
    } finally {
      await secondPrisma.$disconnect();
    }
  });
});

describe('vérification fraîche avant action sensible', () => {
  const memberCalls = () => env.fake.calls.filter((c) => c.path.includes('/members/')).length;

  it('une modification de permissions revérifie TOUJOURS le rôle de l’acteur auprès de Discord, même avec un cache de 1 s', async () => {
    const s = await login(env, U_MANAGER);
    env.advance(1_000);
    const before = memberCalls();
    const res = await handleSetRolePermissions(
      env.deps,
      request(`/api/admin/roles/${ROLE_MEMBER}/permissions`, {
        method: 'PUT',
        cookie: s.cookie!,
        csrf: s.csrf!,
        body: { permissions: ['dashboard.view', 'profile.view'] },
      }),
      ROLE_MEMBER,
    );
    expect(res.status).toBe(200);
    expect(memberCalls()).toBe(before + 1);
  });

  it('une lecture sensible profite du cache de 10 s, puis revérifie', async () => {
    const s = await login(env, U_MANAGER);
    const list = () => handleListRoles(env.deps, request('/api/admin/roles', { cookie: s.cookie! }));
    const before = memberCalls();
    env.advance(5_000);
    expect((await list()).status).toBe(200);
    expect(memberCalls()).toBe(before);
    env.advance(6_000);
    expect((await list()).status).toBe(200);
    expect(memberCalls()).toBe(before + 1);
  });

  it('rôle retiré sur Discord : la modification suivante est refusée sans attendre aucune expiration de cache', async () => {
    const s = await login(env, U_MANAGER);
    env.fake.members.get(U_MANAGER)!.roles = [];
    const res = await handleSetRolePermissions(
      env.deps,
      request(`/api/admin/roles/${ROLE_MEMBER}/permissions`, {
        method: 'PUT',
        cookie: s.cookie!,
        csrf: s.csrf!,
        body: { permissions: ['dashboard.view'] },
      }),
      ROLE_MEMBER,
    );
    expect(res.status).toBe(403);
  });

  it('Discord injoignable pendant une modification : 503, rien n’est modifié', async () => {
    const s = await login(env, U_MANAGER);
    env.fake.down = true;
    const res = await handleSetRolePermissions(
      env.deps,
      request(`/api/admin/roles/${ROLE_MEMBER}/permissions`, {
        method: 'PUT',
        cookie: s.cookie!,
        csrf: s.csrf!,
        body: { permissions: [] },
      }),
      ROLE_MEMBER,
    );
    expect(res.status).toBe(503);
    expect(await env.deps.prisma.rolePermission.count({ where: { roleId: ROLE_MEMBER } })).toBe(2);
  });

  it('disjoncteur : pendant une panne, les requêtes ne marteleront pas Discord', async () => {
    const s = await login(env, U_MANAGER);
    env.advance(11_000);
    env.fake.down = true;
    const before = env.fake.calls.length;
    for (let i = 0; i < 10; i++) expect((await authenticate(env.deps, s.cookie, ['admin.access'])).status).toBe('unavailable');
    expect(env.fake.calls.length - before).toBe(3); // 3 échecs puis disjoncteur ouvert : aucun appel pour les 7 suivantes
  });
});

describe('sonde de santé', () => {
  it('répond 200 « ok » sans rien révéler ; 503 si la base est injoignable', async () => {
    const { handleHealth } = await import('@/server/handlers/health');
    const res = await handleHealth(env.deps, request('/api/health'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
    const broken = { ...env.deps, prisma: { $queryRaw: () => Promise.reject(new Error('mot de passe: secret')) } as never };
    const bad = await handleHealth(broken, request('/api/health'));
    expect(bad.status).toBe(503);
    expect(JSON.stringify(await bad.json())).not.toMatch(/secret|mot de passe/);
  });
});
