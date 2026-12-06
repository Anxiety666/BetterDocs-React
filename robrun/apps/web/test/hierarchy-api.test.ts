import { beforeEach, describe, expect, it } from 'vitest';
import { handleRoleDeleted } from '@robrun/core';
import { handleListRoles, handleSetRolePermissions } from '@/server/handlers/admin';
import {
  ROLE_ADMIN,
  ROLE_AUDIT,
  ROLE_MANAGER,
  ROLE_MEMBER,
  OWNER_ID,
  U_ADMIN,
  U_MANAGER,
  login,
  request,
  seedMembers,
  setup,
  type Env,
  type LoginResult,
} from './helpers';

/**
 * Hiérarchie des rôles, auto-modification, administrateur principal et concurrence.
 * Positions de la fixture : Admin (4) > Gestionnaire (3) > Auditeur (2) > Membre (1).
 */
let env: Env;
beforeEach(async () => {
  env = await setup();
  seedMembers(env);
});

const put = (roleId: string, s: LoginResult, permissions: string[]) =>
  handleSetRolePermissions(
    env.deps,
    request(`/api/admin/roles/${roleId}/permissions`, { method: 'PUT', cookie: s.cookie!, csrf: s.csrf!, body: { permissions } }),
    roleId,
  );
const perms = async (roleId: string) =>
  (await env.deps.prisma.rolePermission.findMany({ where: { roleId } })).map((p) => p.permission).sort();
const code = async (r: Response) => ((await r.json()) as { erreur?: string }).erreur;
const auditActions = async () => (await env.deps.prisma.auditLog.findMany({ orderBy: { createdAt: 'asc' } })).map((a) => a.action);

describe('hiérarchie des rôles', () => {
  it('un gestionnaire ne peut pas modifier un rôle de niveau ÉGAL au sien', async () => {
    const s = await login(env, U_MANAGER);
    const before = await perms(ROLE_MANAGER);
    const res = await put(ROLE_MANAGER, s, ['dashboard.view']);
    expect(res.status).toBe(403);
    expect(await code(res)).toBe('hierarchie_interdite');
    expect(await perms(ROLE_MANAGER)).toEqual(before);
    expect(await auditActions()).toContain('permission.hierarchy_blocked');
  });

  it('…ni un rôle de niveau SUPÉRIEUR (même pour une demande sans effet)', async () => {
    const s = await login(env, U_MANAGER);
    const before = await perms(ROLE_ADMIN);
    const res = await put(ROLE_ADMIN, s, ['dashboard.view', 'admin.access', 'permissions.manage', 'audit.view', 'profile.view']); // identique à l'existant
    expect(res.status).toBe(403);
    expect(await code(res)).toBe('hierarchie_interdite');
    expect((await put(ROLE_ADMIN, s, ['dashboard.view'])).status).toBe(403); // tentative de retrait
    expect(await perms(ROLE_ADMIN)).toEqual(before);
  });

  it('peut modifier un rôle strictement inférieur', async () => {
    const s = await login(env, U_MANAGER);
    expect((await put(ROLE_AUDIT, s, [])).status).toBe(403); // inférieur mais contient audit.view que le gestionnaire ne détient pas (élévation)
    expect((await put(ROLE_MEMBER, s, ['dashboard.view', 'profile.view', 'admin.access'])).status).toBe(200);
    expect(await perms(ROLE_MEMBER)).toEqual(['admin.access', 'dashboard.view', 'profile.view']);
  });

  it('deux rôles de même position : refus (égalité = pas de supériorité)', async () => {
    env.fake.roles.get(ROLE_MEMBER)!.position = 3; // même niveau que le gestionnaire sur Discord
    const s = await login(env, U_MANAGER);
    const res = await put(ROLE_MEMBER, s, ['dashboard.view']);
    expect(res.status).toBe(403);
    expect(await code(res)).toBe('hierarchie_interdite');
  });

  it('la hiérarchie vient de Discord EN DIRECT, pas du cache : rôle remonté sur Discord => refus immédiat', async () => {
    const s = await login(env, U_MANAGER);
    // Le cache de la base dit toujours « Membre = 1 », mais sur Discord le rôle a été placé au-dessus du gestionnaire.
    env.fake.roles.get(ROLE_MEMBER)!.position = 9;
    const res = await put(ROLE_MEMBER, s, ['dashboard.view']);
    expect(res.status).toBe(403);
    expect(await code(res)).toBe('hierarchie_interdite');
  });

  it('…et inversement : le rôle du gestionnaire abaissé sur Discord (cache inchangé) => refus ; rétabli => accepté et cache resynchronisé', async () => {
    const s = await login(env, U_MANAGER);
    const same = ['dashboard.view', 'profile.view'];
    env.fake.roles.get(ROLE_MANAGER)!.position = 0; // sous « Membre » (1) sur Discord ; la base croit encore 3
    const denied = await put(ROLE_MEMBER, s, same);
    expect(denied.status).toBe(403);
    expect(await code(denied)).toBe('hierarchie_interdite');
    env.fake.roles.get(ROLE_MANAGER)!.position = 3;
    await env.deps.prisma.discordRole.update({ where: { id: ROLE_MEMBER }, data: { position: 7 } }); // cache périmé
    expect((await put(ROLE_MEMBER, s, [...same, 'admin.access'])).status).toBe(200);
    expect((await env.deps.prisma.discordRole.findUniqueOrThrow({ where: { id: ROLE_MEMBER } })).position).toBe(1);
  });

  it('Discord injoignable : aucune modification (503), rien n’est écrit', async () => {
    const s = await login(env, U_MANAGER);
    env.fake.down = true;
    const res = await put(ROLE_MEMBER, s, ['dashboard.view']);
    expect(res.status).toBe(503);
    expect(await perms(ROLE_MEMBER)).toEqual(['dashboard.view', 'profile.view']);
  });

  it("le rôle d'un acteur retiré sur Discord est pris en compte IMMÉDIATEMENT (vérification en direct avant toute écriture)", async () => {
    const s = await login(env, U_MANAGER);
    env.fake.members.get(U_MANAGER)!.roles = []; // retrait sans événement du bot (cache de la base inchangé)
    const res = await put(ROLE_MEMBER, s, ['dashboard.view']);
    expect(res.status).toBe(403);
    expect(await perms(ROLE_MEMBER)).toEqual(['dashboard.view', 'profile.view']);
  });
});

describe('auto-modification des privilèges', () => {
  const U_DOUBLE = '800000000000000020';
  beforeEach(() => {
    env.fake.addMember({ id: U_DOUBLE, username: 'double', roles: [ROLE_MANAGER, ROLE_MEMBER] });
  });

  it('refuse de retirer, via un rôle inférieur qu’on détient, une permission dont on dépend', async () => {
    const s = await login(env, U_DOUBLE);
    // profile.view n'est détenue que via « Membre » : la retirer à « Membre » retirerait ce privilège à l'acteur lui-même.
    const res = await put(ROLE_MEMBER, s, ['dashboard.view']);
    expect(res.status).toBe(403);
    expect(await code(res)).toBe('auto_modification_interdite');
    expect(await perms(ROLE_MEMBER)).toEqual(['dashboard.view', 'profile.view']);
    expect(await auditActions()).toContain('permission.self_modification_blocked');
  });

  it('autorise le retrait sans incidence (permission aussi détenue par un autre rôle de l’acteur)', async () => {
    const s = await login(env, U_DOUBLE);
    // dashboard.view reste détenue via « Gestionnaire » : aucune perte pour l'acteur.
    expect((await put(ROLE_MEMBER, s, ['profile.view'])).status).toBe(200);
    expect(await perms(ROLE_MEMBER)).toEqual(['profile.view']);
  });

  it("ne peut jamais s'accorder un privilège qu'il ne détient pas, même indirectement (rôle inférieur détenu)", async () => {
    const s = await login(env, U_DOUBLE);
    const res = await put(ROLE_MEMBER, s, ['dashboard.view', 'profile.view', 'audit.view']);
    expect(res.status).toBe(403);
    expect(await code(res)).toBe('elevation_interdite');
  });
});

describe('administrateur principal (récupération)', () => {
  it('peut modifier n’importe quel rôle, y compris le plus élevé, tant qu’il est membre du serveur', async () => {
    env.fake.addMember({ id: OWNER_ID, username: 'owner', roles: [] });
    const s = await login(env, OWNER_ID);
    expect(s.cookie).not.toBeNull();
    expect((await put(ROLE_ADMIN, s, ['dashboard.view', 'admin.access', 'permissions.manage', 'audit.view'])).status).toBe(200);
    expect(await perms(ROLE_ADMIN)).toEqual(['admin.access', 'audit.view', 'dashboard.view', 'permissions.manage']);
  });

  it('récupération : peut rétablir les permissions d’un rôle administrateur vidé par erreur', async () => {
    env.fake.addMember({ id: OWNER_ID, username: 'owner', roles: [] });
    await env.deps.prisma.rolePermission.deleteMany({ where: { roleId: ROLE_ADMIN } });
    const s = await login(env, OWNER_ID);
    expect((await put(ROLE_ADMIN, s, ['dashboard.view', 'admin.access', 'permissions.manage'])).status).toBe(200);
    // et un ancien administrateur retrouve l'accès
    const a = await login(env, U_ADMIN);
    expect(a.cookie).not.toBeNull();
  });

  it('hors du serveur Discord, il perd tout accès (pas de contournement par configuration)', async () => {
    env.fake.addMember({ id: OWNER_ID, username: 'owner', roles: [] });
    const s = await login(env, OWNER_ID);
    env.fake.members.delete(OWNER_ID);
    env.advance(120_000);
    const res = await put(ROLE_MEMBER, s, ['dashboard.view']);
    expect(res.status).toBe(403);
    expect(await perms(ROLE_MEMBER)).toEqual(['dashboard.view', 'profile.view']);
    expect(await env.deps.prisma.session.count()).toBe(0); // sessions révoquées
    const again = await login(env, OWNER_ID);
    expect(again.cookie).toBeNull();
  });
});

describe('affichage : rôles modifiables', () => {
  it("l'API indique les rôles en lecture seule pour l'acteur", async () => {
    const s = await login(env, U_MANAGER);
    const res = await handleListRoles(env.deps, request('/api/admin/roles', { cookie: s.cookie! }));
    const { roles } = (await res.json()) as { roles: { id: string; editable: boolean }[] };
    const editable = Object.fromEntries(roles.map((r) => [r.id, r.editable]));
    expect(editable).toEqual({ [ROLE_ADMIN]: false, [ROLE_MANAGER]: false, [ROLE_AUDIT]: true, [ROLE_MEMBER]: true });
  });
});

describe('concurrence des modifications', () => {
  it('requêtes simultanées sur un même rôle : l’état final est celui d’UNE requête (jamais un mélange) et le journal rejoue la transition', async () => {
    const s = await login(env, U_ADMIN);
    const prisma = env.deps.prisma;
    // Départ : {dashboard.view, profile.view}. Sans exclusion mutuelle, chaque requête retirerait « l'autre » permission
    // d'après un état périmé, et le résultat serait vide (un état que personne n'a demandé).
    for (let round = 0; round < 6; round++) {
      await prisma.rolePermission.deleteMany({ where: { roleId: ROLE_AUDIT } });
      await prisma.rolePermission.createMany({
        data: ['dashboard.view', 'profile.view'].map((permission) => ({ roleId: ROLE_AUDIT, permission })),
      });
      const seen = new Set((await prisma.auditLog.findMany({ select: { id: true } })).map((e) => e.id)); // le journal est en ajout seul : on isole les nouvelles lignes

      const results = await Promise.all([
        put(ROLE_AUDIT, s, ['profile.view']),
        put(ROLE_AUDIT, s, ['dashboard.view']),
        put(ROLE_AUDIT, s, ['profile.view']),
        put(ROLE_AUDIT, s, ['dashboard.view']),
      ]);
      expect(results.every((r) => r.status === 200)).toBe(true);
      const final = await perms(ROLE_AUDIT);
      expect(['profile.view', 'dashboard.view']).toContain(final.join()); // exactement UNE permission, jamais [] ni les deux

      // Le journal rejoue exactement la transition : état de départ + accordées − retirées = état final.
      const entries = (
        await prisma.auditLog.findMany({
          where: { targetId: ROLE_AUDIT, action: { in: ['permission.granted', 'permission.revoked'] } },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        })
      ).filter((e) => !seen.has(e.id));
      const replay = new Set(['dashboard.view', 'profile.view']);
      for (const e of entries) {
        const permission = (e.details as { permission: string }).permission;
        if (e.action === 'permission.granted') replay.add(permission);
        else replay.delete(permission);
      }
      expect([...replay].sort()).toEqual(final);
    }
  });

  it('modification simultanée d’un rôle et de sa suppression : jamais d’octroi résiduel sur un rôle supprimé', async () => {
    const s = await login(env, U_ADMIN);
    for (let i = 0; i < 5; i++) {
      await env.deps.prisma.discordRole.update({ where: { id: ROLE_AUDIT }, data: { deletedAt: null } });
      await Promise.all([put(ROLE_AUDIT, s, ['profile.view', 'dashboard.view']), handleRoleDeleted(env.deps.prisma, ROLE_AUDIT)]);
      const role = await env.deps.prisma.discordRole.findUniqueOrThrow({ where: { id: ROLE_AUDIT } });
      expect(role.deletedAt).not.toBeNull();
      expect(await perms(ROLE_AUDIT)).toEqual([]);
      await env.deps.prisma.rolePermission.deleteMany({ where: { roleId: ROLE_AUDIT } });
    }
  });
});
