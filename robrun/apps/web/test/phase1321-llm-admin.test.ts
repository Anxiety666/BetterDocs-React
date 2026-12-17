import { beforeEach, describe, expect, it } from 'vitest';
import { loadLlmSettings, resetLocalRateLimits } from '@robrun/core';
import { handleLlmAdminOverview, handleLlmAdminResume, handleLlmAdminSettings, handleLlmAdminStop } from '@/server/handlers/llm-admin';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';

/** PHASE 13.2.1 — administration de la couche LLM : droits, CSRF, validation, dépenses auditées, arrêt général, aucune clé exposée. */
const R_EDIT = '740000000000000051';
const R_MANAGE = '740000000000000052';
const R_NONE = '740000000000000053';

describe('API administration LLM', () => {
  let env: Env;
  let editor: LoginResult;
  let manager: LoginResult;
  let nobody: LoginResult;
  const call = (fn: typeof handleLlmAdminSettings, s: LoginResult | null, method: string, body?: unknown, csrf = true) =>
    fn(
      env.deps,
      request('/api/admin/llm', {
        method,
        ...(body !== undefined ? { body } : {}),
        ...(s ? { cookie: s.cookie! } : {}),
        csrf: csrf ? (s?.csrf ?? undefined) : undefined,
      }),
    );

  beforeEach(async () => {
    resetLocalRateLimits();
    const p = testPrisma();
    await p.llmSettings.deleteMany();
    await p.llmUsage.deleteMany();
    env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
    env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
    for (const [id, perms] of [
      [R_EDIT, ['wiki.view', 'wiki.edit']],
      [R_MANAGE, ['wiki.view', 'wiki.edit', 'wiki.manage', 'settings.manage']],
      [R_NONE, ['events.view']],
    ] as const) {
      env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 20);
      await p.discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 20 } });
      await p.rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
    }
    editor = (await member(env, 'redacteur', [R_EDIT])).session;
    manager = (await member(env, 'gestionnaire', [R_MANAGE])).session;
    nobody = (await member(env, 'sansdroit', [R_NONE])).session;
  });

  it('401/403 en lecture ; l’éditeur lit, ne modifie pas', async () => {
    expect((await call(handleLlmAdminOverview, null, 'GET')).status).toBe(401);
    expect((await call(handleLlmAdminOverview, nobody, 'GET')).status).toBe(403);
    expect((await call(handleLlmAdminOverview, editor, 'GET')).status).toBe(200);
    expect((await call(handleLlmAdminSettings, editor, 'PUT', { enabled: true })).status).toBe(403);
    expect((await call(handleLlmAdminStop, editor, 'POST', {})).status).toBe(403);
  });

  it('CSRF exigé et corps validé strictement', async () => {
    expect((await call(handleLlmAdminSettings, manager, 'PUT', { enabled: true }, false)).status).toBe(403);
    expect((await call(handleLlmAdminSettings, manager, 'PUT', { enabled: 'oui' })).status).toBe(400);
    expect((await call(handleLlmAdminSettings, manager, 'PUT', { apiKey: 'secret-secret' })).status).toBe(400);
    expect((await call(handleLlmAdminSettings, manager, 'PUT', { providers: { groq: { apiKey: 'x' } } })).status).toBe(400);
  });

  it('tout est désactivé par défaut, aucune clé ni valeur secrète dans la réponse', async () => {
    const d = (await (await call(handleLlmAdminOverview, manager, 'GET')).json()) as {
      settings: { enabled: boolean; mode: string; providers: Record<string, { allowPaid: boolean; enabled: boolean }> };
      providers: { id: string; keyPresent: boolean }[];
      envAllowed: boolean;
    };
    expect(d.settings.enabled).toBe(false);
    expect(Object.values(d.settings.providers).every((p) => !p.allowPaid && !p.enabled)).toBe(true);
    expect(d.envAllowed).toBe(false);
    expect(d.providers.every((p) => p.keyPresent === false || p.id === 'simulated')).toBe(true);
    expect(JSON.stringify(d)).not.toMatch(/api_?key"\s*:\s*"/i);
  });

  it('fusionne, borne et audite un changement pouvant engager une dépense', async () => {
    const r = await call(handleLlmAdminSettings, manager, 'PUT', {
      mode: 'economique',
      perUserPerDay: 99999,
      providers: { groq: { enabled: true, allowPaid: true, monthlyBudgetMicros: 5_000_000 } },
    });
    expect(r.status).toBe(200);
    const s = await loadLlmSettings(testPrisma());
    expect(s.mode).toBe('economique');
    expect(s.perUserPerDay).toBe(1000); // borné
    expect(s.providers.groq).toMatchObject({ enabled: true, allowPaid: true, monthlyBudgetMicros: 5_000_000 });
    expect(s.providers.cloudflare?.allowPaid).toBe(false); // les autres fournisseurs ne bougent pas
    const log = await testPrisma().auditLog.findMany({ where: { action: 'llm.settings_spend_changed' } });
    expect(log).toHaveLength(1);
    expect(JSON.stringify(log[0]!.details)).not.toContain('5000000');
  });

  it('l’arrêt général désactive durablement ; la reprise ne réactive pas', async () => {
    await call(handleLlmAdminSettings, manager, 'PUT', { enabled: true });
    expect((await loadLlmSettings(testPrisma())).enabled).toBe(true);
    expect((await call(handleLlmAdminStop, manager, 'POST', {})).status).toBe(200);
    expect((await loadLlmSettings(testPrisma())).enabled).toBe(false);
    const o = (await (await call(handleLlmAdminOverview, manager, 'GET')).json()) as { stopped: boolean };
    expect(o.stopped).toBe(true);
    expect((await call(handleLlmAdminResume, manager, 'POST', {})).status).toBe(200);
    expect((await loadLlmSettings(testPrisma())).enabled).toBe(false);
  });
});
