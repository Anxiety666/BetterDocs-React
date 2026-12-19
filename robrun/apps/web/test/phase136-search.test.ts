import { beforeEach, describe, expect, it } from 'vitest';
import { resetLocalRateLimits } from '@robrun/core';
import { handleSearch } from '@/server/handlers/search';
import { handleWikiAdminPut } from '@/server/handlers/wiki-admin';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';

/** PHASE 13.6 — recherche universelle : chaque source n'est interrogée qu'avec son droit, rien de privé n'est renvoyé. */
const R_BASE = '736000000000000001';
const R_WIKI = '736000000000000002';
const R_MEMBERS = '736000000000000003';

describe('GET /api/search', () => {
  let env: Env;
  let base: LoginResult;
  let wiki: LoginResult;
  let members: LoginResult;
  const search = (s: LoginResult | null, q: string) =>
    handleSearch(env.deps, request(`/api/search?q=${encodeURIComponent(q)}`, s ? { cookie: s.cookie! } : {}));
  const json = async (r: Response) => (await r.json()) as { results: { type: string; title: string; href: string }[] };

  beforeEach(async () => {
    resetLocalRateLimits();
    const p = testPrisma();
    await p.knowledgeRelation.deleteMany();
    await p.knowledgeChunk.deleteMany();
    await p.knowledgeRevision.deleteMany();
    await p.knowledgeSource.deleteMany();
    await p.knowledgeEntry.deleteMany();
    env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
    env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
    for (const [id, perms] of [
      [R_BASE, ['dashboard.view']],
      [R_WIKI, ['dashboard.view', 'wiki.view', 'wiki.edit', 'wiki.manage']],
      [R_MEMBERS, ['dashboard.view', 'members.view']],
    ] as const) {
      env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 20);
      await p.discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 20 } });
      await p.rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
    }
    base = (await member(env, 'basique-zz', [R_BASE])).session;
    wiki = (await member(env, 'lecteur-zz', [R_WIKI])).session;
    members = (await member(env, 'annuaire-zz', [R_MEMBERS])).session;
    await handleWikiAdminPut(
      env.deps,
      request('/api/admin/wiki/entries/fusil-zebre', {
        method: 'PUT',
        cookie: wiki.cookie!,
        csrf: wiki.csrf!,
        body: {
          kind: 'GUIDE',
          category: 'guides',
          nameEn: 'Zebra rifle',
          nameFr: 'Fusil zèbre',
          summary: 'Résumé.',
          body: '## Titre\n- un',
          reliability: 'TO_CONFIRM',
          status: 'PUBLISHED',
        },
      }),
      'fusil-zebre',
    );
  });

  it('401 sans session ; requête trop courte = rien', async () => {
    expect((await search(null, 'zebre')).status).toBe(401);
    expect((await json(await search(wiki, 'z'))).results).toEqual([]);
  });

  it('l’encyclopédie n’est consultée qu’avec wiki.view', async () => {
    const withWiki = await json(await search(wiki, 'zebre'));
    expect(withWiki.results.some((r) => r.type === 'wiki' && r.href === '/encyclopedie/fusil-zebre')).toBe(true);
    expect((await json(await search(base, 'zebre'))).results).toEqual([]);
  });

  it('les membres ne sont renvoyés qu’avec members.view, sans identifiant Discord', async () => {
    expect((await json(await search(base, 'basique'))).results).toEqual([]);
    const res = await search(members, 'basique');
    const text = await res.clone().text();
    const j = await json(res);
    expect(j.results.some((r) => r.type === 'member')).toBe(true);
    expect(text).not.toMatch(/\d{17,20}/);
  });

  it('refuse un paramètre inconnu', async () => {
    const r = await handleSearch(env.deps, request('/api/search?q=ab&x=1', { cookie: wiki.cookie! }));
    expect(r.status).toBe(400);
  });
});
