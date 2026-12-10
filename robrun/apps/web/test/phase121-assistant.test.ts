import { beforeEach, describe, expect, it } from 'vitest';
import { resetLocalRateLimits, writeEntry } from '@robrun/core';
import {
  handleAssistantAsk,
  handleAssistantDelete,
  handleAssistantDeleteAll,
  handleAssistantFeedback,
  handleAssistantFeedbackHandle,
  handleAssistantFeedbackList,
  handleAssistantGet,
  handleAssistantList,
  handleAssistantPreference,
} from '@/server/handlers/assistant';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';

/** PHASE 12.1 — ZOBIUM INTELLIGENCE : droits, CSRF, validation, isolation stricte entre membres, signalements. */
const R_VIEW = '740000000000000031';
const R_EDIT = '740000000000000032';
const R_NONE = '740000000000000033';
const NOW = new Date('2026-12-10T12:00:00Z');

describe('API assistant', () => {
  let env: Env;
  let alice: LoginResult;
  let bob: LoginResult;
  let editor: LoginResult;
  let nobody: LoginResult;
  const ask = (s: LoginResult | null, b: unknown, extra: { csrf?: string | null; origin?: string | null } = {}) =>
    handleAssistantAsk(
      env.deps,
      request('/api/assistant/ask', {
        method: 'POST',
        body: b,
        ...(s ? { cookie: s.cookie! } : {}),
        csrf: extra.csrf === null ? undefined : (extra.csrf ?? s?.csrf ?? undefined),
        ...(extra.origin !== undefined ? { origin: extra.origin } : {}),
      }),
    );
  interface Res {
    engine: { usesLanguageModel: boolean };
    answer: { status: string; context: { budget?: number } };
    saved: boolean;
    conversationId: string | null;
    conversations: unknown[];
    deleted: number;
    id: string;
  }
  const json = async (r: Response) => (await r.json()) as Res;

  beforeEach(async () => {
    resetLocalRateLimits();
    const p = testPrisma();
    await p.assistantFeedback.deleteMany();
    await p.assistantConversation.deleteMany();
    await p.assistantPreference.deleteMany();
    for (const t of ['knowledgeRelation', 'knowledgeChunk', 'knowledgeRevision', 'knowledgeSource', 'knowledgeEntry'] as const)
      await (p[t] as unknown as { deleteMany: () => Promise<unknown> }).deleteMany();
    await writeEntry(
      p,
      {
        slug: 'rifle-test',
        kind: 'WEAPON',
        category: 'weapons',
        nameEn: 'Rifle Test',
        summary: 'Fusil de test',
        status: 'PUBLISHED',
        reliability: 'MULTI_SOURCE',
        verifiedAt: NOW,
        data: { buy: 40000, weapon: { damage: 30, cooldownMs: 200, range: 60, magazine: 10, reloadMs: 2000, pellets: 1, automatic: true } },
        sources: [{ publisher: 'MetaForge', retrievedAt: NOW }],
      },
      'IMPORT',
      undefined,
      NOW,
    );
    env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
    env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
    for (const [id, perms] of [
      [R_VIEW, ['wiki.view']],
      [R_EDIT, ['wiki.view', 'wiki.edit']],
      [R_NONE, ['events.view']],
    ] as const) {
      env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 20);
      await p.discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 20 } });
      await p.rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
    }
    alice = (await member(env, 'alice', [R_VIEW])).session;
    bob = (await member(env, 'bob', [R_VIEW])).session;
    editor = (await member(env, 'redacteur', [R_EDIT])).session;
    nobody = (await member(env, 'sansdroit', [R_NONE])).session;
  });

  it('401 sans session, 403 sans wiki.view', async () => {
    expect((await ask(null, { question: 'Quelle arme ?' })).status).toBe(401);
    expect((await ask(nobody, { question: 'Quelle arme ?' })).status).toBe(403);
    expect((await handleAssistantList(env.deps, request('/api/assistant/conversations'))).status).toBe(401);
    expect((await handleAssistantList(env.deps, request('/api/assistant/conversations', { cookie: nobody.cookie! }))).status).toBe(403);
  });

  it('refuse sans jeton CSRF ou depuis une autre origine', async () => {
    expect((await ask(alice, { question: 'Quelle arme ?' }, { csrf: null })).status).toBe(403);
    expect((await ask(alice, { question: 'Quelle arme ?' }, { origin: 'https://evil.example' })).status).toBe(403);
  });

  it('valide strictement le corps', async () => {
    expect((await ask(alice, { question: 'a' })).status).toBe(400);
    expect((await ask(alice, { question: 'x'.repeat(401) })).status).toBe(400);
    expect((await ask(alice, { question: 'Quelle arme ?', extra: 1 })).status).toBe(400);
    expect((await ask(alice, { question: 'Quelle arme ?', conversationId: '../etc' })).status).toBe(400);
    expect((await ask(alice, { question: 'Quelle arme ?', context: { budget: 'beaucoup' } })).status).toBe(400);
  });

  it('répond, enregistre, déclare un moteur à règles et garde le contexte', async () => {
    const r = await ask(alice, { question: 'Quelle arme acheter avec 50 000 $ ?' });
    expect(r.status).toBe(200);
    const d = await json(r);
    expect(d.engine.usesLanguageModel).toBe(false);
    expect(d.answer.status).toBe('ANSWER');
    expect(d.saved).toBe(true);
    const r2 = await json(await ask(alice, { question: 'Et pour combattre à longue distance ?', conversationId: d.conversationId }));
    expect(r2.answer.context.budget).toBe(50000);
    const list = await json(await handleAssistantList(env.deps, request('/api/assistant/conversations', { cookie: alice.cookie! })));
    expect(list.conversations).toHaveLength(1);
  });

  it('isole les membres : conversation d’autrui = 404, y compris pour un éditeur', async () => {
    const d = await json(await ask(alice, { question: 'Quelle arme acheter avec 50 000 $ ?' }));
    const id = d.conversationId as string;
    for (const who of [bob, editor]) {
      expect((await handleAssistantGet(env.deps, request(`/api/assistant/conversations/${id}`, { cookie: who.cookie! }), id)).status).toBe(
        404,
      );
      expect(
        (
          await handleAssistantDelete(
            env.deps,
            request(`/api/assistant/conversations/${id}`, { method: 'DELETE', cookie: who.cookie!, csrf: who.csrf! }),
            id,
          )
        ).status,
      ).toBe(404);
      expect((await ask(who, { question: 'Et avec 1 000 $ ?', conversationId: id })).status).toBe(404);
      const l = await json(await handleAssistantList(env.deps, request('/api/assistant/conversations', { cookie: who.cookie! })));
      expect(l.conversations).toHaveLength(0);
    }
    expect((await handleAssistantGet(env.deps, request(`/api/assistant/conversations/${id}`, { cookie: alice.cookie! }), id)).status).toBe(
      200,
    );
    expect(
      (
        await handleAssistantDelete(
          env.deps,
          request(`/api/assistant/conversations/${id}`, { method: 'DELETE', cookie: alice.cookie!, csrf: alice.csrf! }),
          id,
        )
      ).status,
    ).toBe(200);
  });

  it('historique désactivé : rien n’est enregistré ; suppression globale', async () => {
    const put = (v: boolean) =>
      handleAssistantPreference(
        env.deps,
        request('/api/assistant/preference', { method: 'PUT', body: { saveHistory: v }, cookie: alice.cookie!, csrf: alice.csrf! }),
      );
    expect((await put(false)).status).toBe(200);
    const d = await json(await ask(alice, { question: 'Quelle arme acheter avec 50 000 $ ?' }));
    expect(d).toMatchObject({ conversationId: null, saved: false });
    expect(await testPrisma().assistantConversation.count()).toBe(0);
    await put(true);
    await ask(alice, { question: 'Quelle arme acheter avec 50 000 $ ?' });
    await ask(bob, { question: 'Quelle arme acheter avec 50 000 $ ?' });
    const r = await json(
      await handleAssistantDeleteAll(
        env.deps,
        request('/api/assistant/conversations', { method: 'DELETE', cookie: alice.cookie!, csrf: alice.csrf! }),
      ),
    );
    expect(r.deleted).toBe(1);
    expect(await testPrisma().assistantConversation.count()).toBe(1); // celle de Bob
  });

  it('signalement : seul wiki.edit relit, sans voir l’identité ; traitement une seule fois', async () => {
    const fb = (s: LoginResult, b: unknown) =>
      handleAssistantFeedback(env.deps, request('/api/assistant/feedback', { method: 'POST', body: b, cookie: s.cookie!, csrf: s.csrf! }));
    expect((await fb(alice, { reason: 'NOPE', question: 'q' })).status).toBe(400);
    const ok = await fb(alice, {
      reason: 'WRONG',
      question: 'Quelle arme ?',
      answerTitle: 'T',
      answerText: 'R',
      slugs: ['rifle-test'],
      comment: 'faux',
    });
    expect(ok.status).toBe(201);
    const id = (await json(ok)).id as string;
    expect((await handleAssistantFeedbackList(env.deps, request('/api/admin/assistant/feedback', { cookie: alice.cookie! }))).status).toBe(
      403,
    );
    const listed = await handleAssistantFeedbackList(env.deps, request('/api/admin/assistant/feedback', { cookie: editor.cookie! }));
    expect(listed.status).toBe(200);
    const txt = JSON.stringify(await listed.json());
    expect(txt).toContain('Quelle arme ?');
    expect(txt).not.toMatch(/alice/);
    const handle = (s: LoginResult) =>
      handleAssistantFeedbackHandle(
        env.deps,
        request(`/api/admin/assistant/feedback/${id}`, { method: 'POST', cookie: s.cookie!, csrf: s.csrf! }),
        id,
      );
    expect((await handle(alice)).status).toBe(403);
    expect((await handle(editor)).status).toBe(200);
    expect((await handle(editor)).status).toBe(404);
    expect(await testPrisma().auditLog.count({ where: { action: 'assistant.feedback_handled' } })).toBe(1);
  });

  it('limite le débit des questions', async () => {
    let last = 200;
    for (let i = 0; i < 32; i++) last = (await ask(alice, { question: 'Quelle arme ?' })).status;
    expect(last).toBe(429);
  });
});
