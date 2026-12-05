import { beforeEach, describe, expect, it } from 'vitest';
import {
  handleListAudit,
  handleListRoles,
  handleSearchUsers,
  handleSetRolePermissions,
  handleSyncRoles,
  handleUserPermissions,
} from '@/server/handlers/admin';
import {
  ROLE_ADMIN,
  ROLE_AUDIT,
  ROLE_MANAGER,
  ROLE_MEMBER,
  U_ADMIN,
  U_MANAGER,
  U_MEMBER,
  U_MULTI,
  login,
  request,
  seedMembers,
  setup,
  type Env,
  type LoginResult,
} from './helpers';

let env: Env;
beforeEach(async () => {
  env = await setup();
  seedMembers(env);
});

const put = (roleId: string, s: LoginResult | null, body: unknown, extra: Parameters<typeof request>[1] = {}) =>
  handleSetRolePermissions(
    env.deps,
    request(`/api/admin/roles/${roleId}/permissions`, {
      method: 'PUT',
      cookie: s?.cookie ?? undefined,
      csrf: s?.csrf ?? undefined,
      body,
      ...extra,
    }),
    roleId,
  );
const perms = async (roleId: string) =>
  (await env.deps.prisma.rolePermission.findMany({ where: { roleId } })).map((p) => p.permission).sort();
interface RoleJson {
  id: string;
  name: string;
  permissions: string[];
}
interface UserPermJson {
  key: string;
  roleNames: string[];
}
interface AuditJson {
  id: string;
  category: string;
}
interface ApiJson {
  erreur?: string;
  roles: RoleJson[];
  user: { permissions: UserPermJson[] };
  entries: AuditJson[];
  nextCursor: string | null;
  [k: string]: unknown;
}
const json = async (r: Response) => (await r.json()) as ApiJson;

describe('protection des routes API', () => {
  it('non connecté : 401 sur toutes les routes admin', async () => {
    const d = env.deps;
    expect((await handleListRoles(d, request('/api/admin/roles'))).status).toBe(401);
    expect((await handleSearchUsers(d, request('/api/admin/users?q=a'))).status).toBe(401);
    expect((await handleListAudit(d, request('/api/admin/audit'))).status).toBe(401);
    expect((await handleUserPermissions(d, request(`/api/admin/users/${U_ADMIN}/permissions`), U_ADMIN)).status).toBe(401);
    expect((await handleSyncRoles(d, request('/api/admin/roles/sync', { method: 'POST' }))).status).toBe(401);
    expect((await put(ROLE_MEMBER, null, { permissions: ['admin.access'] })).status).toBe(401);
    expect(await perms(ROLE_MEMBER)).toEqual(['dashboard.view', 'profile.view']);
  });

  it('simple membre : 403 partout (accès direct aux URL interdites)', async () => {
    const s = await login(env, U_MEMBER);
    const d = env.deps;
    const get = (_: string) => ({ cookie: s.cookie! });
    expect((await handleListRoles(d, request('/api/admin/roles', get('')))).status).toBe(403);
    expect((await handleSearchUsers(d, request('/api/admin/users?q=a', get('')))).status).toBe(403);
    expect((await handleListAudit(d, request('/api/admin/audit', get('')))).status).toBe(403);
    expect((await handleUserPermissions(d, request(`/api/admin/users/${U_ADMIN}/permissions`, get('')), U_ADMIN)).status).toBe(403);
    expect((await put(ROLE_MEMBER, s, { permissions: ['admin.access', 'permissions.manage'] })).status).toBe(403);
    expect(await perms(ROLE_MEMBER)).toEqual(['dashboard.view', 'profile.view']);
  });

  it("le journal d'audit exige audit.view en plus d'admin.access", async () => {
    const mgr = await login(env, U_MANAGER); // admin.access + permissions.manage, pas audit.view
    expect((await handleListAudit(env.deps, request('/api/admin/audit', { cookie: mgr.cookie! }))).status).toBe(403);
    const adm = await login(env, U_ADMIN);
    expect((await handleListAudit(env.deps, request('/api/admin/audit', { cookie: adm.cookie! }))).status).toBe(200);
  });

  it('une permission seule ne suffit pas : permissions.manage sans admin.access est refusé', async () => {
    await env.deps.prisma.rolePermission.deleteMany({ where: { roleId: ROLE_MANAGER, permission: 'admin.access' } });
    const s = await login(env, U_MANAGER);
    expect((await handleListRoles(env.deps, request('/api/admin/roles', { cookie: s.cookie! }))).status).toBe(403);
  });
});

describe('modification des permissions (administrateur)', () => {
  it('accorde et retire des permissions, journalise chaque changement avec l’auteur', async () => {
    const s = await login(env, U_ADMIN);
    const res = await put(ROLE_AUDIT, s, { permissions: ['audit.view', 'profile.view'] });
    expect(res.status).toBe(200);
    expect(await perms(ROLE_AUDIT)).toEqual(['audit.view', 'profile.view']);
    const res2 = await put(ROLE_AUDIT, s, { permissions: ['profile.view'] });
    expect(res2.status).toBe(200);
    expect(await perms(ROLE_AUDIT)).toEqual(['profile.view']);
    const logs = await env.deps.prisma.auditLog.findMany({ where: { category: 'PERMISSIONS' }, orderBy: { createdAt: 'asc' } });
    expect(logs.map((l) => l.action)).toEqual(['permission.granted', 'permission.revoked']);
    expect(logs[0]).toMatchObject({ actorDiscordId: U_ADMIN, targetType: 'role', targetId: ROLE_AUDIT });
  });

  it('est idempotent (aucune écriture ni entrée d’audit si rien ne change)', async () => {
    const s = await login(env, U_ADMIN);
    await put(ROLE_MEMBER, s, { permissions: ['dashboard.view', 'profile.view'] });
    expect(await env.deps.prisma.auditLog.count({ where: { category: 'PERMISSIONS' } })).toBe(0);
  });

  it('permission effective immédiatement pour les membres du rôle', async () => {
    const admin = await login(env, U_ADMIN);
    const member = await login(env, U_MEMBER);
    expect((await handleListRoles(env.deps, request('/api/admin/roles', { cookie: member.cookie! }))).status).toBe(403);
    await put(ROLE_MEMBER, admin, { permissions: ['dashboard.view', 'admin.access', 'permissions.manage'] });
    expect((await handleListRoles(env.deps, request('/api/admin/roles', { cookie: member.cookie! }))).status).toBe(200);
  });
});

describe("tentatives d'élévation de privilèges", () => {
  it("un gestionnaire ne peut pas accorder une permission qu'il ne détient pas (audit.view)", async () => {
    const s = await login(env, U_MANAGER);
    const res = await put(ROLE_MEMBER, s, { permissions: ['dashboard.view', 'profile.view', 'audit.view'] });
    expect(res.status).toBe(403);
    expect((await json(res)).erreur).toBe('elevation_interdite');
    expect(await perms(ROLE_MEMBER)).toEqual(['dashboard.view', 'profile.view']);
    const blocked = await env.deps.prisma.auditLog.findFirst({ where: { action: 'permission.escalation_blocked' } });
    expect(blocked).toMatchObject({ actorDiscordId: U_MANAGER, targetId: ROLE_MEMBER });
  });

  it("…ni l'accorder à un autre rôle, ni retirer une permission supérieure aux siennes", async () => {
    const s = await login(env, U_MANAGER);
    expect((await put(ROLE_MEMBER, s, { permissions: ['dashboard.view', 'profile.view', 'audit.view'] })).status).toBe(403);
    expect((await put(ROLE_AUDIT, s, { permissions: [] })).status).toBe(403); // retirer audit.view qu'il ne détient pas
    expect(await perms(ROLE_AUDIT)).toEqual(['audit.view']);
  });

  it("peut déléguer ce qu'il détient", async () => {
    const s = await login(env, U_MANAGER);
    expect((await put(ROLE_MEMBER, s, { permissions: ['dashboard.view', 'profile.view', 'admin.access'] })).status).toBe(200);
  });

  it("s'attribuer une permission en changeant de rôle cible est impossible : le rôle doit exister sur le serveur", async () => {
    const s = await login(env, U_ADMIN);
    expect((await put('999999999999999999', s, { permissions: ['audit.view'] })).status).toBe(404);
    await env.deps.prisma.discordRole.update({ where: { id: ROLE_MEMBER }, data: { deletedAt: new Date() } });
    expect((await put(ROLE_MEMBER, s, { permissions: ['audit.view'] })).status).toBe(404);
  });

  it('refuse un nom de rôle comme identifiant (seuls les snowflakes sont acceptés)', async () => {
    const s = await login(env, U_ADMIN);
    expect((await put('Admin', s, { permissions: [] })).status).toBe(400);
    expect((await put('../../users', s, { permissions: [] })).status).toBe(400);
  });

  it('rejette les permissions inconnues sans rien écrire', async () => {
    const s = await login(env, U_ADMIN);
    const res = await put(ROLE_MEMBER, s, { permissions: ['dashboard.view', 'super.admin'] });
    expect(res.status).toBe(422);
    expect(await perms(ROLE_MEMBER)).toEqual(['dashboard.view', 'profile.view']);
  });

  it('valide strictement le corps (type, champs inconnus, taille, content-type)', async () => {
    const s = await login(env, U_ADMIN);
    expect((await put(ROLE_MEMBER, s, { permissions: 'admin.access' })).status).toBe(400);
    expect((await put(ROLE_MEMBER, s, { permissions: [], extra: 1 })).status).toBe(400);
    expect((await put(ROLE_MEMBER, s, '{pas du json')).status).toBe(400);
    expect((await put(ROLE_MEMBER, s, { permissions: Array(300).fill('dashboard.view') })).status).toBe(400);
    expect((await put(ROLE_MEMBER, s, { permissions: ['x'.repeat(20_000)] })).status).toBe(413);
    expect((await put(ROLE_MEMBER, s, { permissions: ['x'.repeat(100)] })).status).toBe(400);
    expect((await put(ROLE_MEMBER, s, { permissions: [] }, { contentType: 'text/plain' })).status).toBe(415);
  });

  it('exige le jeton CSRF et une origine valide pour toute modification', async () => {
    const s = await login(env, U_ADMIN);
    const body = { permissions: ['dashboard.view'] };
    expect((await put(ROLE_MEMBER, s, body, { csrf: 'faux' })).status).toBe(403);
    expect((await put(ROLE_MEMBER, { ...s, csrf: null }, body)).status).toBe(403);
    expect((await put(ROLE_MEMBER, s, body, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await put(ROLE_MEMBER, s, body, { origin: null })).status).toBe(403);
    expect(await perms(ROLE_MEMBER)).toEqual(['dashboard.view', 'profile.view']);
    // Le jeton CSRF d'une autre session n'est pas valable.
    const other = await login(env, U_MANAGER);
    expect((await put(ROLE_MEMBER, { ...s, csrf: other.csrf }, body)).status).toBe(403);
    // Et la requête légitime passe.
    expect((await put(ROLE_MEMBER, s, body)).status).toBe(200);
  });

  it('injection : les entrées de recherche sont traitées comme des données', async () => {
    const s = await login(env, U_ADMIN);
    const res = await handleSearchUsers(
      env.deps,
      request(`/api/admin/users?q=${encodeURIComponent('\'; DROP TABLE "User"; --')}`, { cookie: s.cookie! }),
    );
    expect(res.status).toBe(200);
    expect((await json(res)).users).toEqual([]);
    expect(await env.deps.prisma.user.count()).toBeGreaterThan(0);
    expect((await handleSearchUsers(env.deps, request('/api/admin/users?q=' + 'a'.repeat(200), { cookie: s.cookie! }))).status).toBe(400);
    expect((await handleUserPermissions(env.deps, request('/api/admin/users/abc/permissions', { cookie: s.cookie! }), 'abc')).status).toBe(
      400,
    );
    expect((await handleListAudit(env.deps, request('/api/admin/audit?curseur=x%27%20OR%201=1', { cookie: s.cookie! }))).status).toBe(400);
    expect((await handleListAudit(env.deps, request('/api/admin/audit?categorie=INCONNUE', { cookie: s.cookie! }))).status).toBe(400);
  });
});

describe('vérification suffisamment récente pour les actions sensibles', () => {
  it('une écriture de permissions revérifie Discord si le cache a plus de 60 s, et refuse après retrait du rôle', async () => {
    const s = await login(env, U_ADMIN);
    env.fake.members.get(U_ADMIN)!.roles = []; // rôle retiré, aucun événement reçu
    env.advance(120_000);
    const res = await put(ROLE_MEMBER, s, { permissions: ['dashboard.view'] });
    expect(res.status).toBe(403);
    expect(await perms(ROLE_MEMBER)).toEqual(['dashboard.view', 'profile.view']);
  });

  it("Discord indisponible : l'écriture est refusée (503) et rien n'est modifié", async () => {
    const s = await login(env, U_ADMIN);
    env.advance(120_000);
    env.fake.down = true;
    const res = await put(ROLE_MEMBER, s, { permissions: ['dashboard.view'] });
    expect(res.status).toBe(503);
    expect((await json(res)).erreur).toBe('verification_impossible');
    expect(await perms(ROLE_MEMBER)).toEqual(['dashboard.view', 'profile.view']);
    expect((await handleListRoles(env.deps, request('/api/admin/roles', { cookie: s.cookie! }))).status).toBe(503);
  });
});

describe('consultation', () => {
  it('liste les rôles avec leurs permissions et synchronise depuis Discord', async () => {
    const s = await login(env, U_ADMIN);
    const list = await json(await handleListRoles(env.deps, request('/api/admin/roles', { cookie: s.cookie! })));
    expect(list.roles.find((r) => r.id === ROLE_ADMIN)?.permissions).toContain('permissions.manage');
    env.fake.addRole('700000000000000009', 'Nouveau rôle');
    env.fake.roles.get(ROLE_MEMBER)!.name = 'Membre renommé';
    const sync = await handleSyncRoles(env.deps, request('/api/admin/roles/sync', { method: 'POST', cookie: s.cookie!, csrf: s.csrf! }));
    expect(sync.status).toBe(200);
    const after = await json(sync);
    expect(after.roles.some((r) => r.name === 'Nouveau rôle')).toBe(true);
    expect(after.roles.find((r) => r.id === ROLE_MEMBER)?.name).toBe('Membre renommé');
  });

  it('la synchronisation manuelle est limitée en débit', async () => {
    const s = await login(env, U_ADMIN);
    const call = () => handleSyncRoles(env.deps, request('/api/admin/roles/sync', { method: 'POST', cookie: s.cookie!, csrf: s.csrf! }));
    for (let i = 0; i < 3; i++) expect((await call()).status).toBe(200);
    const limited = await call();
    expect(limited.status).toBe(429);
    expect(limited.headers.get('retry-after')).toBeTruthy();
  });

  it("affiche les permissions effectives d'un membre à plusieurs rôles, avec l'origine de chaque permission", async () => {
    const s = await login(env, U_ADMIN);
    await login(env, U_MULTI);
    const res = await json(
      await handleUserPermissions(env.deps, request(`/api/admin/users/${U_MULTI}/permissions`, { cookie: s.cookie! }), U_MULTI),
    );
    const keys = res.user.permissions.map((p) => p.key).sort();
    expect(keys).toEqual(['audit.view', 'dashboard.view', 'profile.view']);
    expect(res.user.permissions.find((p) => p.key === 'audit.view')?.roleNames).toEqual(['Auditeur']);
    const none = await handleUserPermissions(
      env.deps,
      request('/api/admin/users/999999999999999999/permissions', { cookie: s.cookie! }),
      '999999999999999999',
    );
    expect(none.status).toBe(404);
  });

  it("le journal d'audit liste les modifications, pagine et filtre par catégorie", async () => {
    const s = await login(env, U_ADMIN);
    for (const p of [['audit.view'], [], ['audit.view']]) await put(ROLE_AUDIT, s, { permissions: p });
    const all = await json(await handleListAudit(env.deps, request('/api/admin/audit?categorie=PERMISSIONS', { cookie: s.cookie! })));
    expect(all.entries.length).toBe(2);
    expect(all.entries.every((e) => e.category === 'PERMISSIONS')).toBe(true);
    await env.deps.prisma.auditLog.createMany({ data: Array.from({ length: 35 }, () => ({ category: 'SYSTEM', action: 'test' })) });
    const p1 = await json(await handleListAudit(env.deps, request('/api/admin/audit', { cookie: s.cookie! })));
    expect(p1.entries.length).toBe(30);
    const p2 = await json(await handleListAudit(env.deps, request(`/api/admin/audit?curseur=${p1.nextCursor}`, { cookie: s.cookie! })));
    expect(p2.entries.length).toBeGreaterThan(0);
    expect(new Set([...p1.entries, ...p2.entries].map((e) => e.id)).size).toBe(p1.entries.length + p2.entries.length);
  });

  it('les réponses API ne sont jamais mises en cache', async () => {
    const s = await login(env, U_ADMIN);
    expect((await handleListRoles(env.deps, request('/api/admin/roles', { cookie: s.cookie! }))).headers.get('cache-control')).toBe(
      'no-store',
    );
  });
});
