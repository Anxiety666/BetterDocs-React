import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  askAssistant,
  ensureKnowledge,
  knowledgeDiagnostic,
  resetAssistantSettingsCache,
  resetKnowledgeReadyCache,
  resetLocalRateLimits,
  setEmptyKnowledgeHook,
} from '@robrun/core';
import { handleAssistantAdminOverview, handleAssistantAsk } from '@/server/handlers/assistant';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, login, request, setup, type Env, type LoginResult } from './helpers';

/** PHASE 12.3 (correctif de production) — initialisation automatique de l'encyclopédie, diagnostic et message « base vide ». */
const NOW = new Date('2026-12-10T12:00:00Z');

describe('initialisation automatique de l’encyclopédie', () => {
  let env: Env;
  let owner: LoginResult;
  const clear = async () => {
    const p = testPrisma();
    await p.assistantConversation.deleteMany();
    await p.assistantFeedback.deleteMany();
    for (const t of ['knowledgeRelation', 'knowledgeChunk', 'knowledgeRevision', 'knowledgeSource', 'knowledgeEntry'] as const)
      await (p[t] as unknown as { deleteMany: () => Promise<unknown> }).deleteMany();
    await p.auditLog.deleteMany({ where: { action: 'wiki.import_run' } }).catch(() => undefined);
    resetKnowledgeReadyCache();
  };

  beforeEach(async () => {
    resetLocalRateLimits();
    resetAssistantSettingsCache();
    setEmptyKnowledgeHook(null);
    await clear();
    env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
    env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
    owner = await login(env, OWNER_ID);
  });

  it('base vide : message explicite (pas « aucune réponse fiable ») et initialisation déclenchée', async () => {
    const hook = vi.fn();
    setEmptyKnowledgeHook(hook);
    const a = await askAssistant({ prisma: env.deps.prisma, now: () => NOW }, 'Quels sont les conseils pour débuter ?', {});
    expect(a.status).toBe('NO_ANSWER');
    expect(a.title).toMatch(/initialisation/i);
    expect(a.summary).toMatch(/pas encore été chargée|aucune fiche/i);
    expect(a.sources).toEqual([]);
    expect(hook).toHaveBeenCalled();
    const r = await handleAssistantAsk(
      env.deps,
      request('/api/assistant/ask', {
        method: 'POST',
        body: { question: 'Comment échapper à la police dans ROB RUN ?' },
        cookie: owner.cookie!,
        csrf: owner.csrf!,
      }),
    );
    expect(r.status).toBe(200);
    expect(JSON.stringify(await r.json())).toMatch(/initialisation/i);
  });

  it('ensureKnowledge : charge le contenu rédigé sous le rôle de l’application, idempotent, non destructif', async () => {
    const first = await ensureKnowledge({ prisma: env.deps.prisma, now: () => NOW }, { metaForge: 'never' });
    expect(first.ran).toBe(true);
    expect(first.editorial.created).toBeGreaterThan(100);
    const d1 = await knowledgeDiagnostic(env.deps.prisma);
    expect(d1.published).toBeGreaterThan(100);
    expect(d1.chunks).toBeGreaterThan(d1.published);
    expect(d1.search.ok).toBe(true);
    expect(d1.lastImportAt).not.toBeNull();
    // Sans MetaForge : état honnête « données de jeu manquantes », jamais « opérationnel ».
    expect(d1.state).toBe('NO_GAME_DATA');
    expect(d1.messages.join(' ')).toMatch(/données de jeu/i);
    const second = await ensureKnowledge({ prisma: env.deps.prisma, now: () => NOW }, { metaForge: 'never' });
    expect(second.editorial.created).toBe(0);
    expect(second.editorial.updated).toBe(0);
    expect((await knowledgeDiagnostic(env.deps.prisma)).published).toBe(d1.published);
  });

  it('les questions suggérées documentaires reçoivent une réponse sourcée après l’initialisation automatique', async () => {
    await ensureKnowledge({ prisma: env.deps.prisma, now: () => NOW }, { metaForge: 'never' });
    resetKnowledgeReadyCache();
    for (const q of ['Quels sont les conseils pour débuter ?', 'Comment échapper à la police dans ROB RUN ?']) {
      const a = await askAssistant({ prisma: env.deps.prisma, now: () => NOW }, q, {});
      expect(a.status, q).toBe('ANSWER');
      expect(a.sources.length, q).toBeGreaterThan(0);
    }
  });

  it('diagnostic d’administration : fiches, passages, dernier import, moteur de recherche', async () => {
    await ensureKnowledge({ prisma: env.deps.prisma, now: () => NOW }, { metaForge: 'never' });
    const res = await handleAssistantAdminOverview(env.deps, request('/api/admin/assistant/overview', { cookie: owner.cookie! }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      knowledge: { state: string; published: number; chunks: number; search: { ok: boolean }; lastImportAt: string | null };
    };
    expect(body.knowledge.published).toBeGreaterThan(100);
    expect(body.knowledge.chunks).toBeGreaterThan(0);
    expect(body.knowledge.search.ok).toBe(true);
    expect(body.knowledge.lastImportAt).not.toBeNull();
  });

  it('base vide : le diagnostic le dit', async () => {
    const d = await knowledgeDiagnostic(env.deps.prisma);
    expect(d.state).toBe('EMPTY');
    expect(d.messages[0]).toMatch(/Aucune fiche publiée/);
  });
});
