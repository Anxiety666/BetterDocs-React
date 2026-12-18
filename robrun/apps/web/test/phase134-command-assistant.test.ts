import { beforeEach, describe, expect, it } from 'vitest';
import { createOperation, resetLocalRateLimits } from '@robrun/core';
import { handleAssistantAsk } from '@/server/handlers/assistant';
import { testPrisma } from '../../../test-support/db';
import { GUILD_ID } from '../../../test-support/fake-discord';
import { OWNER_ID, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';

/** PHASE 13.4 — le compagnon du QG répond aux questions sur le clan sans rien enregistrer ; la connaissance publique reste inchangée. */
const R_BOTH = '740000000000000041';
const R_WIKI = '740000000000000042';
const NOW = new Date();

describe('assistant : questions sur le clan', () => {
  let env: Env;
  let both: LoginResult;
  let wikiOnly: LoginResult;
  const ask = (s: LoginResult, question: string) =>
    handleAssistantAsk(
      env.deps,
      request('/api/assistant/ask', { method: 'POST', body: { question }, cookie: s.cookie!, csrf: s.csrf ?? undefined }),
    );
  interface Res {
    answer: { status: string; title: string; tool?: string; links?: { href: string }[]; sections: { lines: string[] }[] };
    saved: boolean;
    conversationId: string | null;
  }

  beforeEach(async () => {
    resetLocalRateLimits();
    const p = testPrisma();
    await p.assistantConversation.deleteMany();
    env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
    env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
    for (const [id, perms] of [
      [R_BOTH, ['wiki.view', 'events.view', 'events.respond']],
      [R_WIKI, ['wiki.view']],
    ] as const) {
      env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 20);
      await p.discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 20 } });
      await p.rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
    }
    const chef = await p.user.create({ data: { discordId: '87000000000000001', username: 'chef', inGuild: true } });
    const created = await createOperation(
      p,
      { discordId: chef.discordId, username: 'chef' },
      {
        title: 'Convoi du soir',
        description: '',
        objective: '',
        startsAt: new Date(NOW.getTime() + 2 * 86_400_000),
        durationMinutes: 60,
        capacity: null,
        roleIds: [],
        reminderOffsets: [],
      },
      { kind: 'heist' },
      'REGISTRATION',
      NOW,
      { perms: new Set(['events.create', 'events.update', 'events.view']), guildId: GUILD_ID, discordChannelId: null },
    );
    if (!created.ok) throw new Error(JSON.stringify(created));
    both = (await member(env, 'alice', [R_BOTH])).session;
    wikiOnly = (await member(env, 'bob', [R_WIKI])).session;
  });

  it('répond avec les données du clan seulement à qui a events.view, sans historique ni modèle de langage', async () => {
    const res = await ask(both, 'Quand est ma prochaine opération ?');
    expect(res.status).toBe(200);
    const body = (await res.json()) as Res;
    expect(body.answer.tool).toBe('clan');
    expect(body.answer.title).toBe('Convoi du soir');
    expect(body.answer.links?.every((l) => l.href.startsWith('/'))).toBe(true);
    expect(body.saved).toBe(false);
    expect(body.conversationId).toBeNull();
    expect(await testPrisma().assistantConversation.count()).toBe(0);

    // sans events.view : aucune donnée du clan, le moteur public prend la main
    const other = (await (await ask(wikiOnly, 'Quand est ma prochaine opération ?')).json()) as Res;
    expect(other.answer.tool).not.toBe('clan');
    expect(JSON.stringify(other)).not.toContain('Convoi du soir');
  });

  it('une question publique n’est pas détournée vers le clan', async () => {
    const body = (await (await ask(both, 'Quelle est la meilleure arme pour un débutant ?')).json()) as Res;
    expect(body.answer.tool).not.toBe('clan');
  });
});
