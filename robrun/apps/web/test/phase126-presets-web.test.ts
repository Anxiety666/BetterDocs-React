import { beforeEach, describe, expect, it } from 'vitest';
import { AUTOMATIONS, resetLocalRateLimits, presetPatch, recommendedStyle, withSiteButton } from '@robrun/core';
import { handleGetAutomationPresets, handlePutAutomation } from '@/server/handlers/automation';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, login, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';

/**
 * PHASE 12.6 — modèles prédéfinis des automatisations : route de catalogue (401/403), application d'un modèle par la route d'écriture
 * existante (mêmes contrôles), jamais d'activation sans salon, bouton de lien. Faux Discord + PostgreSQL réel ; aucun message envoyé.
 */
const R_VIEW = '720000000000000011';
const R_NONE = '720000000000000012';
let env: Env;
let viewer: LoginResult;
let nobody: LoginResult;
let founder: LoginResult;
const db = () => testPrisma();
const opt = (s: LoginResult | null, extra: Record<string, unknown> = {}) => (s ? { cookie: s.cookie!, csrf: s.csrf!, ...extra } : extra);
const get = (s: LoginResult | null) => handleGetAutomationPresets(env.deps, request('/api/admin/automation/presets', opt(s)));
const put = (key: string, body: unknown, s: LoginResult = founder) =>
  handlePutAutomation(env.deps, request(`/api/admin/automation/${key}`, opt(s, { method: 'PUT', body })), key);

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  for (const [id, perms] of [
    [R_VIEW, ['admin.access', 'automation.view']],
    [R_NONE, ['wiki.view']],
  ] as const) {
    env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 20);
    await db().discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 20 } });
    await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
  }
  viewer = (await member(env, 'lecteur', [R_VIEW])).session;
  nobody = (await member(env, 'simple', [R_NONE])).session;
  founder = await login(env, OWNER_ID);
});

describe('12.6 — catalogue des modèles', () => {
  it('refuse sans session (401) et sans droit (403)', async () => {
    expect((await get(null)).status).toBe(401);
    expect((await get(nobody)).status).toBe(403);
  });

  it('renvoie les 27 automatisations et cinq styles ; les réglages avancés dépendent du droit', async () => {
    const res = await get(viewer);
    expect(res.status).toBe(200);
    const d = (await res.json()) as {
      canAdvanced: boolean;
      styles: unknown[];
      items: { key: string; styles: Record<string, unknown>; customised: boolean }[];
    };
    expect(d.items).toHaveLength(AUTOMATIONS.length);
    expect(d.styles).toHaveLength(5);
    expect(d.canAdvanced).toBe(false);
    expect(d.items.every((i) => Object.keys(i.styles).length === 5 && !i.customised)).toBe(true);
    const owner = (await (await get(founder)).json()) as { canAdvanced: boolean };
    expect(owner.canAdvanced).toBe(true);
  });

  it('signale une configuration personnalisée', async () => {
    await db().automationConfig.create({ data: { key: 'staff_report', enabled: false, title: 'Mon titre' } });
    const d = (await (await get(founder)).json()) as { items: { key: string; customised: boolean }[] };
    expect(d.items.find((i) => i.key === 'staff_report')?.customised).toBe(true);
    expect(d.items.filter((i) => i.customised)).toHaveLength(1);
  });
});

describe('12.6 — application d’un modèle par la route d’écriture existante', () => {
  it('chaque modèle recommandé est accepté pour les 27 automatisations, sans rien activer', async () => {
    let written = 0;
    for (const def of AUTOMATIONS) {
      // Le plafond d'écriture (30 par minute) est une protection réelle : on repart d'une fenêtre vide tous les 20 envois.
      if (written++ % 20 === 0) {
        resetLocalRateLimits();
        await db().rateLimitBucket.deleteMany({});
      }
      const patch = presetPatch(def.key, recommendedStyle(def));
      expect(patch, def.key).not.toBeNull();
      const res = await put(def.key, patch);
      expect(res.status, `${def.key}: ${await res.clone().text()}`).toBe(200);
    }
    expect(await db().automationConfig.count({ where: { enabled: true } })).toBe(0);
  });

  it('activer sans salon est refusé : jamais d’activation sans salon configuré', async () => {
    const res = await put('staff_report', { ...presetPatch('staff_report', 'professional'), enabled: true });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await db().automationConfig.count({ where: { enabled: true } })).toBe(0);
  });

  it('un lecteur sans droit d’écriture ne peut pas appliquer un modèle (403)', async () => {
    const res = await put('staff_report', presetPatch('staff_report', 'professional'), viewer);
    expect(res.status).toBe(403);
  });
});

describe('12.6 — bouton de lien', () => {
  const base = { content: undefined, embeds: [{ title: 't' }], allowed_mentions: { parse: [] as [], roles: [] as string[] } };
  it('ajoute un bouton de lien vers la page du site, seulement avec une adresse http(s)', () => {
    const link = { path: '/finances', label: 'Ouvrir les finances' };
    const out = withSiteButton(base, 'https://exemple.test/', link);
    expect(JSON.stringify(out.components)).toContain('https://exemple.test/finances');
    expect(withSiteButton(base, undefined, link)).toBe(base);
    expect(withSiteButton(base, 'javascript:alert(1)', link)).toBe(base);
    expect(withSiteButton(base, 'https://exemple.test', null)).toBe(base);
  });
});
