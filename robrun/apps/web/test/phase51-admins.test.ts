import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { PERMISSION_KEYS } from '@robrun/core';
import { handleSetRolePermissions, handleUserPermissions } from '@/server/handlers/admin';
import { handleGetMember } from '@/server/handlers/members';
import { handleGetSettings, handleUpdateSettings } from '@/server/handlers/settings';
import { handleInitialize, handleRecordEntry } from '@/server/handlers/treasury';
import { guardApi } from '@/server/guard';
import { testPrisma } from '../../../test-support/db';
import {
  ROLE_ADMIN,
  ROLE_MEMBER,
  OWNER_ID,
  U_MANAGER,
  U_NOROLE,
  login,
  request,
  seedMembers,
  setup,
  type Env,
  type LoginResult,
} from './helpers';
import { click, slash } from './phase4-helpers';
import { CAPITAINE, DAY, FOUNDER, ago, call, initCaisse, iso, newKey, person, setupTreasury, type Ctx } from './phase5-helpers';

/**
 * PHASE 5.1 — PLUSIEURS administrateurs principaux (ADMIN_DISCORD_USER_IDS), vérifiés de bout en bout avec le faux Discord :
 * droits complets, appartenance OBLIGATOIRE au serveur, hiérarchie, trésorerie, commandes Discord, liste non modifiable depuis
 * le site, traçabilité individuelle. Rien ici n'a été vérifié avec un vrai Discord.
 */
const ADMIN2 = '900000000000000002';
const ADMIN3 = '900000000000000003';
const LIST = `${OWNER_ID}, ${ADMIN2}`;

async function loginOk(env: Env, id: string): Promise<LoginResult> {
  const s = await login(env, id);
  if (!s.cookie) throw new Error(`connexion refusée pour ${id} : ${s.location}`);
  return s;
}

describe('site — plusieurs administrateurs principaux', () => {
  let env: Env;
  beforeEach(async () => {
    env = await setup({ ADMIN_DISCORD_USER_IDS: LIST });
    seedMembers(env);
    env.fake.addMember({ id: OWNER_ID, username: 'fondateur-un', roles: [] });
    env.fake.addMember({ id: ADMIN2, username: 'fondateur-deux', roles: [] });
  });

  const put = (roleId: string, s: LoginResult, permissions: string[]) =>
    handleSetRolePermissions(
      env.deps,
      request(`/api/admin/roles/${roleId}/permissions`, { method: 'PUT', cookie: s.cookie!, csrf: s.csrf!, body: { permissions } }),
      roleId,
    );
  const perms = async (roleId: string) =>
    (await env.deps.prisma.rolePermission.findMany({ where: { roleId } })).map((p) => p.permission).sort();

  it('la configuration chargée porte bien la liste (ADMIN_DISCORD_USER_IDS prime sur l’ancienne variable de l’environnement de test)', () => {
    expect(env.config.adminDiscordUserIds).toEqual([OWNER_ID, ADMIN2]);
  });

  it('chacun des administrateurs principaux se connecte SANS aucun rôle et détient TOUTES les permissions', async () => {
    for (const id of [OWNER_ID, ADMIN2]) {
      const s = await loginOk(env, id);
      const g = await guardApi(env.deps, request('/api/admin/roles', { cookie: s.cookie! }), { required: [...PERMISSION_KEYS] });
      expect(g.ok, id).toBe(true);
      if (g.ok) {
        expect(g.ctx.isOwner).toBe(true);
        expect(g.ctx.permissions.size).toBe(PERMISSION_KEYS.length);
        expect(g.ctx.user.discordId).toBe(id);
      }
    }
  });

  it('un compte NON listé, sans rôle, n’obtient aucun droit (pas d’accès par proximité de la liste)', async () => {
    const s = await login(env, U_NOROLE);
    expect(s.cookie).toBeNull();
    env.fake.addMember({ id: ADMIN3, username: 'presque', roles: [] });
    expect((await login(env, ADMIN3)).cookie).toBeNull();
    // identifiant voisin d'un administrateur : jamais confondu
    const near = `${ADMIN2.slice(0, -1)}9`;
    env.fake.addMember({ id: near, username: 'voisin', roles: [] });
    expect((await login(env, near)).cookie).toBeNull();
  });

  it('APPARTENANCE OBLIGATOIRE : un administrateur listé qui n’est pas sur le serveur est refusé à la connexion', async () => {
    env.fake.members.delete(ADMIN2);
    const s = await login(env, ADMIN2);
    expect(s.cookie).toBeNull();
    expect(s.location).toContain('hors-serveur');
    // l'autre administrateur n'est pas affecté
    expect((await login(env, OWNER_ID)).cookie).not.toBeNull();
  });

  it('APPARTENANCE OBLIGATOIRE EN COURS DE SESSION : un administrateur qui quitte le serveur perd tout, l’autre garde ses droits', async () => {
    const s1 = await loginOk(env, OWNER_ID);
    const s2 = await loginOk(env, ADMIN2);
    env.fake.members.delete(ADMIN2);
    env.advance(120_000);
    const before = await perms(ROLE_MEMBER);
    expect((await put(ROLE_MEMBER, s2, ['dashboard.view'])).status).toBe(403);
    expect(await perms(ROLE_MEMBER)).toEqual(before);
    expect((await put(ROLE_MEMBER, s1, ['dashboard.view', 'profile.view', 'members.view'])).status).toBe(200);
  });

  it('Discord injoignable : AUCUN privilège, même pour un administrateur listé (échec fermé, rien d’écrit)', async () => {
    const s = await loginOk(env, ADMIN2);
    env.fake.down = true;
    const before = await perms(ROLE_MEMBER);
    const res = await put(ROLE_MEMBER, s, ['dashboard.view']);
    expect([401, 403, 503]).toContain(res.status);
    expect(await perms(ROLE_MEMBER)).toEqual(before);
  });

  it('hors hiérarchie : chaque administrateur peut modifier le rôle le plus haut ; un gestionnaire ne le peut pas', async () => {
    const all = ['dashboard.view', 'admin.access', 'permissions.manage', 'audit.view', 'profile.view'];
    for (const id of [OWNER_ID, ADMIN2]) {
      const s = await loginOk(env, id);
      expect((await put(ROLE_ADMIN, s, all)).status, id).toBe(200);
    }
    const m = await loginOk(env, U_MANAGER);
    expect((await put(ROLE_ADMIN, m, ['dashboard.view'])).status).toBe(403);
  });

  it('TRAÇABILITÉ INDIVIDUELLE : chaque modification est journalisée au nom de SON auteur (jamais « un administrateur » anonyme)', async () => {
    const s1 = await loginOk(env, OWNER_ID);
    const s2 = await loginOk(env, ADMIN2);
    expect((await put(ROLE_MEMBER, s1, ['dashboard.view', 'profile.view', 'members.view'])).status).toBe(200);
    expect((await put(ROLE_MEMBER, s2, ['dashboard.view', 'profile.view', 'members.view', 'announcements.view'])).status).toBe(200);
    const granted = await env.deps.prisma.auditLog.findMany({ where: { action: 'permission.granted' }, orderBy: { createdAt: 'asc' } });
    const by = (id: string) => granted.filter((a) => a.actorDiscordId === id);
    expect(by(OWNER_ID).map((a) => a.actorName)).toEqual(['fondateur-un']);
    expect(by(ADMIN2).map((a) => a.actorName)).toEqual(['fondateur-deux']);
    expect(by(OWNER_ID)).toHaveLength(1);
    expect(by(ADMIN2)).toHaveLength(1);
  });

  it('les connexions des deux administrateurs sont journalisées chacune avec leur propre identifiant', async () => {
    await loginOk(env, OWNER_ID);
    await loginOk(env, ADMIN2);
    const logins = await env.deps.prisma.auditLog.findMany({ where: { category: 'AUTH' } });
    const actors = new Set(logins.map((l) => l.actorDiscordId));
    expect(actors.has(OWNER_ID)).toBe(true);
    expect(actors.has(ADMIN2)).toBe(true);
  });

  it('la vue des permissions d’un membre marque « administrateur principal » uniquement pour un compte listé ET présent sur le serveur', async () => {
    const viewer = await loginOk(env, OWNER_ID);
    const view = async (id: string) =>
      (
        (await (
          await handleUserPermissions(env.deps, request(`/api/admin/users/${id}/permissions`, { cookie: viewer.cookie! }), id)
        ).json()) as {
          user?: { isOwner: boolean; permissions: { viaOwner: boolean }[] };
        }
      ).user;
    await loginOk(env, ADMIN2);
    const a2 = await view(ADMIN2);
    expect(a2?.isOwner).toBe(true);
    expect(a2?.permissions.length).toBe(PERMISSION_KEYS.length);
    expect(a2?.permissions.every((p) => p.viaOwner)).toBe(true);
    await loginOk(env, U_MANAGER); // connu de la base
    const manager = await view(U_MANAGER);
    expect(manager?.isOwner).toBe(false);
    // listé mais parti du serveur : plus administrateur
    env.fake.members.delete(ADMIN2);
    await env.deps.prisma.user.update({ where: { discordId: ADMIN2 }, data: { inGuild: false, roleIds: [] } });
    expect((await view(ADMIN2))?.isOwner).toBe(false);
  });
  it('la fiche détaillée d’un membre (members.details.view) montre les droits « principal » du second administrateur, et seulement présent sur le serveur', async () => {
    const viewer = await loginOk(env, OWNER_ID);
    await loginOk(env, ADMIN2);
    const detail = async (discordId: string) => {
      const u = await env.deps.prisma.user.findUniqueOrThrow({ where: { discordId } });
      const res = await handleGetMember(env.deps, request(`/api/members/${u.id}`, { cookie: viewer.cookie! }), u.id);
      return ((await res.json()) as { member: { permissions?: { viaOwner: boolean }[] } }).member.permissions ?? [];
    };
    const p2 = await detail(ADMIN2);
    expect(p2).toHaveLength(PERMISSION_KEYS.length);
    expect(p2.every((p) => p.viaOwner)).toBe(true);
    await loginOk(env, U_MANAGER);
    expect((await detail(U_MANAGER)).some((p) => p.viaOwner)).toBe(false);
    await env.deps.prisma.user.update({ where: { discordId: ADMIN2 }, data: { inGuild: false, roleIds: [] } });
    expect(await detail(ADMIN2)).toEqual([]);
  });
});

describe('compatibilité avec l’ancienne variable ADMIN_DISCORD_USER_ID', () => {
  it('ancienne variable SEULE : fonctionne comme avant (un seul administrateur)', async () => {
    const env = await setup({ ADMIN_DISCORD_USER_ID: ADMIN2 });
    expect(env.config.adminDiscordUserIds).toEqual([ADMIN2]);
    env.fake.addMember({ id: ADMIN2, username: 'ancien', roles: [] });
    env.fake.addMember({ id: OWNER_ID, username: 'autre', roles: [] });
    expect((await login(env, ADMIN2)).cookie).not.toBeNull();
    expect((await login(env, OWNER_ID)).cookie).toBeNull();
  });

  it('les DEUX variables : la liste fait foi, l’ancienne identité n’a AUCUN droit (retirer de la liste suffit)', async () => {
    const env = await setup({ ADMIN_DISCORD_USER_IDS: ADMIN2, ADMIN_DISCORD_USER_ID: OWNER_ID });
    env.fake.addMember({ id: ADMIN2, username: 'liste', roles: [] });
    env.fake.addMember({ id: OWNER_ID, username: 'ancien', roles: [] });
    expect((await login(env, ADMIN2)).cookie).not.toBeNull();
    const old = await login(env, OWNER_ID);
    expect(old.cookie).toBeNull();
  });
});

describe('la liste des administrateurs principaux n’est PAS modifiable depuis le site', () => {
  let env: Env;
  beforeEach(async () => {
    env = await setup({ ADMIN_DISCORD_USER_IDS: LIST });
    seedMembers(env);
    env.fake.addMember({ id: OWNER_ID, username: 'fondateur-un', roles: [] });
    env.fake.addMember({ id: ADMIN2, username: 'fondateur-deux', roles: [] });
  });

  it('les réglages du site refusent tout champ relatif aux administrateurs (même pour un administrateur principal)', async () => {
    const s = await loginOk(env, OWNER_ID);
    for (const field of [
      'adminDiscordUserIds',
      'adminDiscordUserId',
      'ADMIN_DISCORD_USER_IDS',
      'ADMIN_DISCORD_USER_ID',
      'admins',
      'owners',
    ]) {
      const res = await handleUpdateSettings(
        env.deps,
        request('/api/admin/settings', {
          method: 'PATCH',
          cookie: s.cookie!,
          csrf: s.csrf!,
          body: { expectedVersion: 1, [field]: ADMIN3 },
        }),
      );
      expect(res.status, field).toBe(400);
    }
    // et rien n'a changé : le troisième compte n'est pas devenu administrateur
    env.fake.addMember({ id: ADMIN3, username: 'intrus', roles: [] });
    expect((await login(env, ADMIN3)).cookie).toBeNull();
  });

  it('la liste n’apparaît dans aucune réponse des réglages', async () => {
    const s = await loginOk(env, OWNER_ID);
    const text = await (await handleGetSettings(env.deps, request('/api/admin/settings', { cookie: s.cookie! }))).text();
    for (const id of [OWNER_ID, ADMIN2]) expect(text).not.toContain(id);
    expect(text.toLowerCase()).not.toContain('admin_discord');
  });

  it('une promotion par les rôles ne crée jamais un administrateur principal : donner TOUTES les permissions à un rôle ne le rend pas « principal »', async () => {
    const s = await loginOk(env, OWNER_ID);
    await put(s, ROLE_MEMBER, [...PERMISSION_KEYS]);
    env.fake.addMember({ id: ADMIN3, username: 'role-complet', roles: [ROLE_MEMBER] });
    const l = await loginOk(env, ADMIN3);
    const g = await guardApi(env.deps, request('/api/admin/roles', { cookie: l.cookie! }), { required: ['admin.access'] });
    expect(g.ok && g.ctx.isOwner).toBe(false);
  });

  async function put(s: LoginResult, roleId: string, permissions: string[]) {
    return handleSetRolePermissions(
      env.deps,
      request(`/api/admin/roles/${roleId}/permissions`, { method: 'PUT', cookie: s.cookie!, csrf: s.csrf!, body: { permissions } }),
      roleId,
    );
  }

  it('aucune route API ni gestionnaire ne lit ou n’écrit la liste (analyse statique du code)', () => {
    const root = join(__dirname, '..', 'src');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const n of readdirSync(dir)) {
        const p = join(dir, n);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(n)) files.push(p);
      }
    };
    walk(root);
    const users = files
      .filter((f) => /adminDiscordUserIds|ADMIN_DISCORD_USER/.test(readFileSync(f, 'utf8')))
      .map((f) => relative(root, f).replaceAll('\\', '/'))
      .sort();
    // Lectures seules, au moment de calculer les droits (jamais dans une route d'écriture ni un composant).
    expect(users).toEqual(['server/guard.ts', 'server/handlers/auth.ts', 'server/handlers/members.ts', 'server/services/admin.ts']);
    for (const f of users) {
      const src = readFileSync(join(root, f), 'utf8');
      expect(src, f).not.toMatch(/adminDiscordUserIds\s*=[^=]/); // aucune affectation
      expect(src, f).not.toMatch(/adminDiscordUserIds\.(push|splice|pop|shift|unshift)/);
    }
  });

  it('le schéma de base ne contient aucune table ni colonne d’administrateurs principaux', () => {
    const schema = readFileSync(join(__dirname, '..', '..', '..', 'packages', 'db', 'prisma', 'schema.prisma'), 'utf8');
    expect(schema.toLowerCase()).not.toMatch(/principal(admin)?|ownerlist|adminlist/);
  });
});

describe('trésorerie et commandes Discord — plusieurs administrateurs principaux', () => {
  let c: Ctx;
  beforeEach(async () => {
    c = await setupTreasury();
    // Ce que produirait loadWebConfig / loadBotConfig avec ADMIN_DISCORD_USER_IDS=OWNER_ID,ADMIN2.
    c.env.config.adminDiscordUserIds = [OWNER_ID, ADMIN2];
    c.cmd.ownerDiscordIds = [OWNER_ID, ADMIN2];
    c.env.fake.addMember({ id: OWNER_ID, username: 'fondateur-un', roles: [] });
    c.env.fake.addMember({ id: ADMIN2, username: 'fondateur-deux', roles: [] });
  });
  const raw = () => testPrisma();
  const ownerLogin = (id: string) => loginOk(c.env, id);

  it('trésorerie (site) : le second administrateur initialise la caisse et enregistre une opération, tracés à son nom', async () => {
    const s2 = await ownerLogin(ADMIN2);
    const init = await handleInitialize(
      c.env.deps,
      request('/api/treasury/initialization', {
        method: 'POST',
        ...call(s2),
        body: { confirm: true, amount: '500000', effectiveAt: iso(ago(c, 10 * DAY)), note: 'lu dans le jeu', idempotencyKey: newKey() },
      }),
    );
    expect(init.status).toBe(201);
    const s1 = await ownerLogin(OWNER_ID);
    const rec = async (s: LoginResult, amount: string) =>
      handleRecordEntry(
        c.env.deps,
        request('/api/treasury/entries', {
          method: 'POST',
          ...call(s),
          body: { kind: 'EXPENSE', categoryId: 'tcat-armes', amount, occurredAt: iso(ago(c, DAY)), idempotencyKey: newKey() },
        }),
      );
    expect((await rec(s1, '1000')).status).toBe(201);
    expect((await rec(s2, '2000')).status).toBe(201);
    const entries = await raw().treasuryEntry.findMany({ orderBy: { amount: 'asc' } });
    expect(entries.map((e) => [e.recordedByDiscordId, e.recordedByName])).toEqual([
      [OWNER_ID, 'fondateur-un'],
      [ADMIN2, 'fondateur-deux'],
    ]);
    const init0 = await raw().treasuryInitialization.findFirstOrThrow();
    expect(init0.createdByDiscordId).toBe(ADMIN2);
    const logs = await raw().auditLog.findMany({ where: { action: { in: ['treasury.initialized', 'treasury.entry_created'] } } });
    expect(
      logs
        .filter((l) => l.actorDiscordId === ADMIN2)
        .map((l) => l.action)
        .sort(),
    ).toEqual(['treasury.entry_created', 'treasury.initialized']);
    expect(logs.filter((l) => l.actorDiscordId === OWNER_ID).map((l) => l.action)).toEqual(['treasury.entry_created']);
  });

  it('trésorerie (site) : un capitaine ne peut toujours pas initialiser (les administrateurs ne changent rien aux autres rôles)', async () => {
    const cap = await person(c, 'cap', [CAPITAINE]);
    const s = await loginOk(c.env, cap.id);
    const res = await handleInitialize(
      c.env.deps,
      request('/api/treasury/initialization', {
        method: 'POST',
        ...call(s),
        body: { confirm: true, amount: '1', effectiveAt: iso(ago(c, DAY)), note: 'x', idempotencyKey: newKey() },
      }),
    );
    expect(res.status).toBe(403);
  });

  it('/recette par le second administrateur (sans rôle) : aperçu → confirmation → enregistré et audité à SON nom, canal Discord', async () => {
    await initCaisse(c, '1000000', ago(c, 20 * DAY), FOUNDER);
    const i = await slash(c, 'recette', ADMIN2, { montant: '25000', categorie: 'tcat-recettes' });
    const ok = i.last.components.flatMap((r) => r.components).find((b) => b.custom_id?.startsWith('rt:ok:'))?.custom_id;
    expect(ok).toBeTruthy();
    const b = await click(c, ok, ADMIN2);
    expect(b.text).toMatch(/enregistr/i);
    const [e] = await raw().treasuryEntry.findMany();
    expect(e?.recordedByDiscordId).toBe(ADMIN2);
    expect(e?.recordedByName).toBe('fondateur-deux');
    const [log] = await raw().auditLog.findMany({ where: { action: 'treasury.entry_created' } });
    expect(log?.actorDiscordId).toBe(ADMIN2);
    expect(JSON.stringify(log?.details)).toContain('discord');
  });

  it('/recette : un compte NON listé sans rôle est refusé (aucune intention créée, aucune opération)', async () => {
    await initCaisse(c, '1000000', ago(c, 20 * DAY), FOUNDER);
    c.env.fake.addMember({ id: ADMIN3, username: 'intrus', roles: [] });
    const i = await slash(c, 'recette', ADMIN3, { montant: '25000', categorie: 'tcat-recettes' });
    expect(i.last.components.flatMap((r) => r.components).some((b) => b.custom_id?.startsWith('rt:'))).toBe(false);
    expect(await raw().treasuryEntry.count()).toBe(0);
    expect(await raw().discordTreasuryPending.count()).toBe(0);
  });

  it('APPARTENANCE à la confirmation : l’administrateur quitte le serveur entre l’aperçu et le clic → refus, rien d’écrit', async () => {
    await initCaisse(c, '1000000', ago(c, 20 * DAY), FOUNDER);
    const i = await slash(c, 'decaissement', ADMIN2, { montant: '5000', categorie: 'tcat-armes' });
    const ok = i.last.components.flatMap((r) => r.components).find((b) => b.custom_id?.startsWith('rt:ok:'))?.custom_id;
    expect(ok).toBeTruthy();
    c.env.fake.members.delete(ADMIN2);
    c.env.advance(120_000);
    await click(c, ok, ADMIN2);
    expect(await raw().treasuryEntry.count()).toBe(0);
  });

  it('/aide : chacun des administrateurs voit toutes les commandes (aucune masquée)', async () => {
    for (const id of [OWNER_ID, ADMIN2]) {
      const t = (await slash(c, 'aide', id)).text;
      for (const name of ['profil', 'rapporte', 'depense', 'classement', 'finances', 'historique', 'banque', 'recette', 'decaissement'])
        expect(t, `${id} /${name}`).toContain(name);
    }
  });

  it('commandes de contributions : le second administrateur est hors hiérarchie (peut agir pour un capitaine), un capitaine non', async () => {
    const cap1 = await person(c, 'cap1', [CAPITAINE]);
    const cap2 = await person(c, 'cap2', [CAPITAINE]);
    const viaAdmin = await slash(c, 'rapporte', ADMIN2, { joueur: cap1.id, montant: '10' });
    await click(c, viaAdmin.button('ok'), ADMIN2);
    expect(await raw().contribution.count({ where: { recordedByDiscordId: ADMIN2 } })).toBe(1);
    const viaCap = await slash(c, 'rapporte', cap2.id, { joueur: cap1.id, montant: '10' });
    expect(viaCap.button('ok')).toBeUndefined();
    expect(await raw().contribution.count({ where: { recordedByDiscordId: cap2.id } })).toBe(0);
  });

  it('un compte listé mais absent de la base ET du serveur est refusé (jamais exempté sur la seule configuration)', async () => {
    c.cmd.ownerDiscordIds = [OWNER_ID, ADMIN2, ADMIN3];
    const i = await slash(c, 'banque', ADMIN3);
    expect(i.text).not.toContain('Solde calculé');
  });
});
