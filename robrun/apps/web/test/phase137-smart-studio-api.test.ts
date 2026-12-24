import { beforeEach, describe, expect, it } from 'vitest';
import { buildWorkshopPreview, getAutomation, parseWorkshop, EMPTY_WORKSHOP } from '@robrun/core';
import {
  handleSmartAction,
  handleSmartGet,
  handleSmartOverview,
  handleSmartPreview,
  handleSmartPut,
  handleWorkshopTemplateDelete,
  handleWorkshopTemplateSave,
} from '@/server/handlers/smart-automation';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';

/** PHASE 13.7 — API de l'Atelier SMART : permissions, CSRF, validation, atelier, modèles, import/export, aperçu sans envoi. */
const R_VIEW = '720000000000000011';
const R_MANAGE = '720000000000000012';
const R_ADV = '720000000000000013';
const KEY = 'finance_daily';
let env: Env;
let viewer: LoginResult;
let manager: LoginResult;
let advanced: LoginResult;
const db = () => testPrisma();
const o = (s: LoginResult, extra: Record<string, unknown> = {}) => ({ cookie: s.cookie!, csrf: s.csrf!, ...extra });
const base = `/api/admin/automation/${KEY}/smart`;
const put = (s: LoginResult, body: unknown) => handleSmartPut(env.deps, request(base, o(s, { method: 'PUT', body })), KEY);
const act = (s: LoginResult, body: unknown) => handleSmartAction(env.deps, request(base, o(s, { method: 'POST', body })), KEY);
const preview = (s: LoginResult, body: unknown) =>
  handleSmartPreview(env.deps, request(`${base}/preview`, o(s, { method: 'POST', body })), KEY);

async function role(id: string, name: string, perms: string[]) {
  env.fake.addRole(id, name, 20);
  await db().discordRole.create({ data: { id, name, position: 20 } });
  await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
}

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  await role(R_VIEW, 'Lecteur', ['admin.access', 'automation.view']);
  await role(R_MANAGE, 'Gestion', ['admin.access', 'automation.view', 'automation.manage']);
  await role(R_ADV, 'Avance', ['admin.access', 'automation.view', 'automation.manage', 'automation.advanced']);
  viewer = (await member(env, 'lecteur', [R_VIEW])).session;
  manager = (await member(env, 'gestion', [R_MANAGE])).session;
  advanced = (await member(env, 'avance', [R_ADV])).session;
});

describe('13.7 — Atelier SMART : accès', () => {
  it('401 sans session, 403 sans automation.view', async () => {
    expect((await handleSmartOverview(env.deps, request('/api/admin/automation/smart', {}))).status).toBe(401);
    await role('720000000000000014', 'Simple', ['dashboard.view']);
    const none = (await member(env, 'rien', ['720000000000000014'])).session;
    expect((await handleSmartOverview(env.deps, request('/api/admin/automation/smart', o(none)))).status).toBe(403);
  });
  it('supervision : une ligne par automatisation, sans secret', async () => {
    const r = await handleSmartOverview(env.deps, request('/api/admin/automation/smart', o(viewer)));
    expect(r.status).toBe(200);
    const j = (await r.json()) as { rows: { key: string; state: string }[]; canManage: boolean; catalogue: { banners: string[] } };
    expect(j.rows.length).toBeGreaterThan(20);
    expect(j.canManage).toBe(false);
    expect(j.catalogue.banners.length).toBeGreaterThan(5);
    expect(JSON.stringify(j)).not.toMatch(/token|password|secret_/i);
  });
  it('dossier : 404 pour une clé inconnue, export sans salon ni rôle', async () => {
    const bad = await handleSmartGet(env.deps, request('/api/admin/automation/nope/smart', o(viewer)), 'nope');
    expect(bad.status).toBe(404);
    const ok = await handleSmartGet(env.deps, request(base, o(viewer)), KEY);
    expect(ok.status).toBe(200);
    const j = (await ok.json()) as { export: Record<string, unknown>; simulation: { upcoming: unknown[] } | null; rule: { when: string } };
    expect(Object.keys(j.export)).not.toContain('channelId');
    expect(JSON.stringify(j.export)).not.toMatch(/roleIds|mentionRoleIds|channelId/);
  });
});

describe('13.7 — Atelier SMART : écriture', () => {
  it('lecteur : 403 ; sans CSRF : refusé', async () => {
    expect((await put(viewer, { priority: 'HIGH' })).status).toBe(403);
    const noCsrf = await handleSmartPut(
      env.deps,
      request(base, { cookie: manager.cookie!, method: 'PUT', body: { priority: 'HIGH' } }),
      KEY,
    );
    expect([401, 403]).toContain(noCsrf.status);
  });
  it('gestionnaire : conditions, priorité, heures silencieuses ; entrée invalide = 422', async () => {
    expect((await put(manager, { priority: 'HIGH', conditionMode: 'OR', conditions: [{ kind: 'weekday', days: [1, 2] }] })).status).toBe(
      200,
    );
    const g = (await (await handleSmartGet(env.deps, request(base, o(manager)), KEY)).json()) as {
      smart: { priority: string; conditionMode: string };
    };
    expect(g.smart.priority).toBe('HIGH');
    expect(g.smart.conditionMode).toBe('OR');
    expect((await put(manager, { conditions: [{ kind: 'eval', code: 'x' }] })).status).toBe(422);
    expect((await put(manager, { priority: 'URGENT' })).status).toBe(400);
    expect((await put(manager, { inconnu: 1 })).status).toBe(400);
  });
  it("l'atelier exige automation.advanced ; icône hors catalogue et lien libre refusés", async () => {
    const w = {
      banner: null,
      thumbnail: null,
      fields: [{ name: 'Astuce', value: 'Pensez à {site}', inline: false }],
      buttons: [],
      closing: 'Bon jeu',
    };
    expect((await put(manager, { workshop: w })).status).toBe(403);
    expect((await put(advanced, { workshop: w })).status).toBe(200);
    expect((await put(advanced, { workshop: { ...w, thumbnail: 'icone-qui-nexiste-pas' } })).status).toBe(422);
    expect((await put(advanced, { workshop: { ...w, buttons: [{ label: 'x', path: 'https://evil.example' }] } })).status).toBe(422);
    expect((await put(advanced, { workshop: { ...w, fields: [{ name: 'a', value: '{inconnue}', inline: false }] } })).status).toBe(422);
  });
});

describe('13.7 — Atelier SMART : actions, import, modèles, aperçu', () => {
  it('archiver / restaurer / reprendre (jamais d’activation)', async () => {
    expect((await act(viewer, { action: 'archive' })).status).toBe(403);
    expect((await act(manager, { action: 'archive' })).status).toBe(200);
    expect((await db().automationSmart.findUnique({ where: { key: KEY } }))?.archivedAt).not.toBeNull();
    expect((await act(manager, { action: 'restore' })).status).toBe(200);
    expect((await act(manager, { action: 'resume' })).status).toBe(200);
    expect((await db().automationConfig.findUnique({ where: { key: KEY } }))?.enabled ?? false).toBe(false);
  });
  it('import : fichier invalide 422, valide appliqué sans activer ni choisir de salon', async () => {
    expect((await act(manager, { action: 'import', data: { n: 1 } })).status).toBe(422);
    const seed = {
      banner: null,
      thumbnail: null,
      fields: [{ name: 'Astuce', value: 'Pensez à {site}', inline: false }],
      buttons: [],
      closing: 'Bon jeu',
    };
    expect((await put(advanced, { workshop: seed })).status).toBe(200);
    const exp = (await (await handleSmartGet(env.deps, request(base, o(manager)), KEY)).json()) as { export: unknown };
    // L'atelier dans le fichier exige automation.advanced (comme le PUT) ; un fichier « neutre » reste permis au gestionnaire.
    expect((await act(manager, { action: 'import', data: exp.export })).status).toBe(403);
    const neutral = JSON.parse(JSON.stringify(exp.export)) as { smart: { workshop?: unknown } };
    neutral.smart.workshop = { banner: null, thumbnail: null, fields: [], buttons: [], closing: null };
    expect((await act(manager, { action: 'import', data: neutral })).status).toBe(200);
    expect((await act(advanced, { action: 'import', data: exp.export })).status).toBe(200);
    const cfg = await db().automationConfig.findUnique({ where: { key: KEY } });
    expect(cfg?.enabled ?? false).toBe(false);
    expect(cfg?.channelId ?? null).toBeNull();
    const other = JSON.parse(JSON.stringify(exp.export)) as { automation: string };
    other.automation = 'finance_weekly';
    expect((await act(manager, { action: 'import', data: other })).status).toBe(422);
  });
  it('dupliquer la présentation : cible inconnue = 404 ; ni salon ni activation copiés', async () => {
    expect((await act(manager, { action: 'duplicate', to: 'zzz_inconnue' })).status).toBe(404);
    const target = getAutomation('finance_weekly') ? 'finance_weekly' : null;
    if (target) {
      expect((await act(manager, { action: 'duplicate', to: target })).status).toBe(200);
      expect((await db().automationConfig.findUnique({ where: { key: target } }))?.enabled ?? false).toBe(false);
    }
  });
  it('modèles : droits avancés, doublon 409, suppression', async () => {
    const w = { ...EMPTY_WORKSHOP, closing: 'Merci' };
    const save = (s: LoginResult, name: string) =>
      handleWorkshopTemplateSave(
        env.deps,
        request('/api/admin/automation/workshop-templates', o(s, { method: 'POST', body: { name, workshop: w } })),
      );
    expect((await save(manager, 'Sobre')).status).toBe(403);
    const ok = await save(advanced, 'Sobre');
    expect(ok.status).toBe(200);
    expect((await save(advanced, 'Sobre')).status).toBe(409);
    const id = ((await ok.json()) as { id: string }).id;
    const del = (s: LoginResult) =>
      handleWorkshopTemplateDelete(env.deps, request(`/api/admin/automation/workshop-templates/${id}`, o(s, { method: 'DELETE' })), id);
    expect((await del(manager)).status).toBe(403);
    expect((await del(advanced)).status).toBe(200);
    expect(await db().automationWorkshopTemplate.count()).toBe(0);
  });
  it('aperçu : message construit par les vrais constructeurs, sans rien envoyer', async () => {
    const before = env.fake.messages.size;
    const r = await preview(viewer, {
      workshop: { ...EMPTY_WORKSHOP, closing: 'À bientôt', fields: [{ name: 'Rappel', value: '{automatisation}', inline: true }] },
    });
    expect(r.status).toBe(200);
    const j = (await r.json()) as { message: { embeds: { description?: string; fields?: { name: string }[] }[] } };
    expect(j.message.embeds[0]!.fields?.some((f) => f.name === 'Rappel')).toBe(true);
    expect(JSON.stringify(j.message)).toContain('À bientôt');
    expect(env.fake.messages.size).toBe(before);
    expect((await preview(viewer, { workshop: { banner: 'inconnue' } })).status).toBe(422);
  });
});

describe('13.7 — atelier (pur)', () => {
  it('refuse les clés inconnues et plafonne champs et boutons', () => {
    expect(parseWorkshop({ ...EMPTY_WORKSHOP, extra: 1 }).ok).toBe(false);
    const many = Array.from({ length: 6 }, (_, i) => ({ name: `n${i}`, value: 'v', inline: false }));
    expect(parseWorkshop({ ...EMPTY_WORKSHOP, fields: many }).ok).toBe(false);
    expect(typeof buildWorkshopPreview).toBe('function');
  });
});
