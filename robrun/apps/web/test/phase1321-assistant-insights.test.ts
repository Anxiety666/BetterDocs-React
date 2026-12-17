import { beforeEach, describe, expect, it } from 'vitest';
import { handleAssistantInsights } from '@/server/handlers/assistant';
import { testPrisma } from '../../../test-support/db';
import { request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';

/** PHASE 13.2.1 — synthèse des retours de l'assistant : réservée aux relecteurs, anonyme, sans apprentissage automatique. */
const R_EDIT = '740000000000000061';
const R_NONE = '740000000000000062';

describe('API synthèse des retours', () => {
  let env: Env;
  let editor: LoginResult;
  let nobody: LoginResult;
  const get = (s: LoginResult | null) =>
    handleAssistantInsights(env.deps, request('/api/admin/assistant/insights', { ...(s ? { cookie: s.cookie! } : {}) }));

  beforeEach(async () => {
    const p = testPrisma();
    env = await setup({});
    for (const [id, perms] of [
      [R_EDIT, ['wiki.view', 'wiki.edit']],
      [R_NONE, ['events.view']],
    ] as const) {
      env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 20);
      await p.discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 20 } });
      await p.rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
    }
    editor = (await member(env, 'relecteur', [R_EDIT])).session;
    nobody = (await member(env, 'sansdroit', [R_NONE])).session;
  });

  it('refuse sans session et sans droit de relecture', async () => {
    expect((await get(null)).status).toBe(401);
    expect((await get(nobody)).status).toBe(403);
  });
  it('renvoie la synthèse à un relecteur, sans aucune identité', async () => {
    const r = await get(editor);
    expect(r.status).toBe(200);
    const b = (await r.json()) as { useful: number; reported: number; priorities: string[]; note: string };
    expect(b.useful).toBe(0);
    expect(Array.isArray(b.priorities)).toBe(true);
    expect(b.note).toBeTruthy();
  });
});
