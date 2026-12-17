import { beforeEach, describe, expect, it } from 'vitest';
import { resetLocalRateLimits } from '@robrun/core';
import {
  handleAssistantAsk,
  handleAssistantMemoryDelete,
  handleAssistantMemoryGet,
  handleAssistantMemoryPut,
} from '@/server/handlers/assistant';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';

/** PHASE 13.2.1 — API assistant : mémoire personnelle (isolation, CSRF, validation) et absence de modèle sans configuration. */
const R_VIEW = '740000000000000041';
const R_NONE = '740000000000000043';

describe('API assistant — mémoire et couche LLM', () => {
  let env: Env;
  let alice: LoginResult;
  let bob: LoginResult;
  let nobody: LoginResult;
  const call = (fn: typeof handleAssistantMemoryPut, s: LoginResult | null, method: string, body?: unknown, csrf = true) =>
    fn(
      env.deps,
      request('/api/assistant/memory', {
        method,
        ...(body !== undefined ? { body } : {}),
        ...(s ? { cookie: s.cookie! } : {}),
        csrf: csrf ? (s?.csrf ?? undefined) : undefined,
      }),
    );
  const mem = async (s: LoginResult) =>
    (
      (await (await call(handleAssistantMemoryGet, s, 'GET')).json()) as {
        memory: { memoryOn: boolean; aiPrefs: boolean; discordSync: boolean; memory: { budget?: number } };
      }
    ).memory;

  beforeEach(async () => {
    resetLocalRateLimits();
    const p = testPrisma();
    await p.assistantDiscordMemory.deleteMany();
    await p.assistantConversation.deleteMany();
    await p.assistantPreference.deleteMany();
    env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
    env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
    for (const [id, perms] of [
      [R_VIEW, ['wiki.view']],
      [R_NONE, ['events.view']],
    ] as const) {
      env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 20);
      await p.discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 20 } });
      await p.rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
    }
    alice = (await member(env, 'alice', [R_VIEW])).session;
    bob = (await member(env, 'bob', [R_VIEW])).session;
    nobody = (await member(env, 'sansdroit', [R_NONE])).session;
  });

  it('401 sans session, 403 sans wiki.view, CSRF exigé en écriture', async () => {
    expect((await call(handleAssistantMemoryGet, null, 'GET')).status).toBe(401);
    expect((await call(handleAssistantMemoryGet, nobody, 'GET')).status).toBe(403);
    expect((await call(handleAssistantMemoryPut, alice, 'PUT', { discordSync: true }, false)).status).toBe(403);
    expect((await call(handleAssistantMemoryDelete, alice, 'DELETE', undefined, false)).status).toBe(403);
  });

  it('valide strictement le corps et applique les réglages à SON compte seulement', async () => {
    expect((await call(handleAssistantMemoryPut, alice, 'PUT', { discordSync: 'oui' })).status).toBe(400);
    expect((await call(handleAssistantMemoryPut, alice, 'PUT', { userId: 'x' })).status).toBe(400);
    expect((await call(handleAssistantMemoryPut, alice, 'PUT', { aiPrefs: true, discordSync: true })).status).toBe(200);
    expect(await mem(alice)).toMatchObject({ memoryOn: true, aiPrefs: true, discordSync: true });
    expect(await mem(bob)).toMatchObject({ memoryOn: true, aiPrefs: false, discordSync: false });
  });

  it('retient le budget annoncé, ne le montre pas à un autre membre et sait l’oublier', async () => {
    const r = await handleAssistantAsk(
      env.deps,
      request('/api/assistant/ask', {
        method: 'POST',
        body: { question: 'J’ai un budget de 50 000 $, quelle arme ?' },
        cookie: alice.cookie!,
        csrf: alice.csrf!,
      }),
    );
    expect(r.status).toBe(200);
    const d = (await r.json()) as { engine: { usesLanguageModel: boolean } };
    expect(d.engine.usesLanguageModel).toBe(false); // aucun fournisseur configuré : jamais présenté comme un modèle
    expect((await mem(alice)).memory.budget).toBe(50000);
    expect((await mem(bob)).memory.budget).toBeUndefined();
    expect((await call(handleAssistantMemoryDelete, alice, 'DELETE')).status).toBe(200);
    expect((await mem(alice)).memory.budget).toBeUndefined();
  });
});
