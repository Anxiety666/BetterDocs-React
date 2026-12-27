import { beforeEach, describe, expect, it } from 'vitest';
import { handleManager, handleManagerOverview } from '@/server/handlers/manager';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, login, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';

/** PHASE 13.7.5 — SERVER MANAGER : garde des routes (401/403/405/CSRF/origine), interrupteur d'écriture, cloisonnement, journal. */
const R_ROLES_VIEW = '760000000000000011';
const R_ROLES_ALL = '760000000000000012';
const R_TICKET_VIEW = '760000000000000013';
const R_NONE = '760000000000000014';
const R_REC_VIEW = '760000000000000015';
const R_REC_REVIEW = '760000000000000016';
const CAT = '770000000000000001';
const db = () => testPrisma();
let env: Env;
let rolesView: LoginResult;
let rolesAll: LoginResult;
let ticketView: LoginResult;
let none: LoginResult;
let recView: LoginResult;
let recReview: LoginResult;
let owner: LoginResult;
let seq = 0;
const key = () => `k${String(++seq).padStart(6, '0')}abcdefghij`;
const o = (s: LoginResult, extra: Record<string, unknown> = {}) => ({ cookie: s.cookie!, csrf: s.csrf!, ...extra });
const get = (s: LoginResult, path: string[], q = '') => handleManager(env.deps, request(`/x${q}`, o(s)), path);
const post = (s: LoginResult, path: string[], body: unknown, extra: Record<string, unknown> = {}) =>
  handleManager(env.deps, request('/x', o(s, { method: 'POST', body, ...extra })), path);
const json = async <T = Record<string, unknown>>(r: Response) => (await r.json()) as T;

async function role(id: string, perms: string[]) {
  env.fake.addRole(id, `R${id.slice(-2)}`, 20);
  await db().discordRole.create({ data: { id, name: `R${id.slice(-2)}`, position: 20 } });
  await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
}

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  env.fake.addChannel(CAT, 'Tickets', [], 4);
  env.fake.botRoles = [];
  await role(R_ROLES_VIEW, ['admin.access', 'discord.roles.view']);
  await role(R_ROLES_ALL, ['admin.access', 'discord.roles.view', 'discord.roles.manage', 'discord.settings.manage']);
  await role(R_TICKET_VIEW, ['admin.access', 'discord.tickets.view']);
  await role(R_NONE, ['admin.access']);
  await role(R_REC_VIEW, ['admin.access', 'discord.recruitment.view']);
  await role(R_REC_REVIEW, ['admin.access', 'discord.recruitment.view', 'discord.recruitment.review']);
  rolesView = (await member(env, 'lecteur', [R_ROLES_VIEW])).session;
  rolesAll = (await member(env, 'gestionnaire', [R_ROLES_ALL])).session;
  ticketView = (await member(env, 'tickets', [R_TICKET_VIEW])).session;
  none = (await member(env, 'rien', [R_NONE])).session;
  recView = (await member(env, 'rec', [R_REC_VIEW])).session;
  recReview = (await member(env, 'recrev', [R_REC_REVIEW])).session;
  owner = await login(env, OWNER_ID);
});

describe('garde des routes du SERVER MANAGER', () => {
  it('refuse sans session (401), sans permission (403), action inconnue (404) et mauvaise méthode (405)', async () => {
    const anon = await handleManager(env.deps, request('/x'), ['roles', 'list']);
    expect(anon.status).toBe(401);
    expect((await get(none, ['roles', 'list'])).status).toBe(403);
    expect((await get(rolesView, ['channels', 'list'])).status).toBe(403);
    expect((await get(rolesView, ['roles', 'nimporte'])).status).toBe(404);
    expect((await post(rolesAll, ['roles', 'list'], {})).status).toBe(405);
  });

  it('les écritures exigent jeton CSRF et même origine, et ne passent pas sans la permission d’écriture', async () => {
    const body = {
      input: { name: 'Test', color: 0, hoist: false, mentionable: false, permissions: '0', unicodeEmoji: null },
      idempotencyKey: key(),
    };
    expect((await post(rolesAll, ['roles', 'create'], body, { csrf: 'faux' })).status).toBe(403);
    expect((await post(rolesAll, ['roles', 'create'], body, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await post(rolesView, ['roles', 'create'], body)).status).toBe(403);
    expect((await post(rolesAll, ['roles', 'create'], { ...body, extra: 1 })).status).toBe(400);
  });

  it('l’interrupteur d’écriture est fermé par défaut, puis seul un administrateur principal l’ouvre', async () => {
    const body = {
      input: { name: 'Eclaireur', color: 0, hoist: false, mentionable: false, permissions: '0', unicodeEmoji: null },
      idempotencyKey: key(),
    };
    const before = await post(rolesAll, ['roles', 'create'], body);
    expect(before.status).toBeGreaterThanOrEqual(400);
    expect(await db().managerAction.count()).toBe(0);
    const settings = { writeEnabled: true, protectedRoleIds: [], protectedChannelIds: [], statsRetentionDays: 90 };
    const denied = await post(rolesAll, ['settings', 'save'], settings);
    expect(denied.status).toBe(403);
    expect((await json<{ erreur: string }>(denied)).erreur).toBe('reserve_proprietaire');
    expect((await db().managerSettings.findUnique({ where: { id: 'manager' } }))?.writeEnabled ?? false).toBe(false);
    // un administrateur principal doit détenir `discord.settings.manage` (tout le catalogue) : il ouvre l'interrupteur
    expect((await post(owner, ['settings', 'save'], settings)).status).toBe(200);
    const after = await post(rolesAll, ['roles', 'create'], { ...body, idempotencyKey: key() });
    expect([200, 403, 502]).toContain(after.status);
    expect((await db().auditLog.count({ where: { action: 'server_manager.settings.save' } })) >= 1).toBe(true);
  });

  it('la vue d’ensemble ne montre que les zones autorisées', async () => {
    const r = await handleManagerOverview(env.deps, request('/x', o(ticketView)));
    expect(r.status).toBe(200);
    const z = (await json<{ zones: Record<string, boolean> }>(r)).zones;
    expect(z.tickets).toBe(true);
    expect(z.roles).toBe(false);
    expect(z.backups).toBe(false);
    expect((await handleManagerOverview(env.deps, request('/x', o(none)))).status).toBe(403);
  });

  it('l’historique des sauvegardes renvoie une liste à plat (régression : liste imbriquée qui faisait planter l’onglet)', async () => {
    const r = await get(owner, ['backups', 'history']);
    expect(r.status).toBe(200);
    const body = await json<{ history: unknown }>(r);
    expect(Array.isArray(body.history)).toBe(true);
  });
});

describe('confidentialité du recrutement et des tickets', () => {
  it('les notes internes ne sont renvoyées qu’avec la permission de relecture', async () => {
    const app = await db().application.create({ data: { applicantDiscordId: '780000000000000001', answers: [{ id: 'q', answer: 'x' }] } });
    await db().applicationNote.create({ data: { applicationId: app.id, text: 'note interne' } });
    const withoutReview = await json<{ application: { notes: unknown[] } }>(await get(recView, ['recruitment', 'get'], `?id=${app.id}`));
    expect(withoutReview.application.notes).toHaveLength(0);
    const withReview = await json<{ application: { notes: unknown[] } }>(await get(recReview, ['recruitment', 'get'], `?id=${app.id}`));
    expect(withReview.application.notes).toHaveLength(1);
    // écrire une note exige la permission de relecture
    expect((await post(recView, ['recruitment', 'note'], { id: app.id, text: 'je me permets' })).status).toBe(403);
  });

  it('un ticket d’une catégorie confidentielle est invisible (404) pour qui n’a pas le rôle gestionnaire', async () => {
    const cat = await db().ticketCategory.create({
      data: {
        key: 'finance',
        label: 'Finance',
        kind: 'FINANCE',
        handlerRoleIds: ['760000000000000099'],
        questions: [],
        firstResponseMin: 60,
        resolveMin: 600,
        confidential: true,
        enabled: true,
      },
    });
    const t = await db().ticket.create({
      data: { categoryId: cat.id, openerDiscordId: '780000000000000002', subject: 'Facture', answers: [] },
    });
    const list = await json<{ tickets: unknown[] }>(await get(ticketView, ['tickets', 'list']));
    expect(list.tickets).toHaveLength(0);
    expect((await get(ticketView, ['tickets', 'get'], `?id=${t.id}`)).status).toBe(404);
    const asOwner = await json<{ tickets: unknown[] }>(await get(owner, ['tickets', 'list']));
    expect(asOwner.tickets).toHaveLength(1);
  });
});

describe('auto-attribution de rôles : hiérarchie de l’acteur (revue de sécurité 13.7.5)', () => {
  const recruitmentBody = (acceptRoleId: string | null) => ({
    enabled: true,
    questions: [{ id: 'motivation', label: 'Pourquoi nous rejoindre ?', required: true, maxLength: 200 }],
    notifyChannelId: null,
    acceptRoleId,
    acceptedTemplate: 'Bienvenue {membre}',
    refusedTemplate: 'Merci {membre}',
  });

  it('un gestionnaire ne peut pas choisir un rôle situé au-dessus du sien pour l’acceptation (403 hierarchie)', async () => {
    const R_REC_MANAGE = '760000000000000017';
    await role(R_REC_MANAGE, ['admin.access', 'discord.recruitment.manage']);
    const high = '760000000000000018';
    env.fake.addRole(high, 'Haut', 30);
    await db().discordRole.create({ data: { id: high, name: 'Haut', position: 30 } });
    const low = '760000000000000019';
    env.fake.addRole(low, 'Bas', 5);
    await db().discordRole.create({ data: { id: low, name: 'Bas', position: 5 } });
    const mgr = (await member(env, 'recmgr', [R_REC_MANAGE])).session;
    const refused = await post(mgr, ['recruitment', 'config-save'], recruitmentBody(high));
    expect(refused.status).toBe(403);
    expect((await json<{ erreur: string }>(refused)).erreur).toBe('hierarchie');
    const accepted = await post(mgr, ['recruitment', 'config-save'], recruitmentBody(low));
    expect(accepted.status).not.toBe(403);
  });
});
