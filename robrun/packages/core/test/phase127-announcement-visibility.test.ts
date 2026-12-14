import { beforeEach, describe, expect, it } from 'vitest';
import { createAnnouncement, listVisibleAnnouncements } from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';

const prisma = testPrisma();
const ROLE_A = '710000000000000301';
const ROLE_B = '710000000000000302';
const actor = { discordId: '820000000000000009', username: 'Aigle' };
const NOW = new Date(Math.ceil(Date.now() / 3_600_000) * 3_600_000);
const base = { title: 'Annonce', content: 'Texte', importance: 'INFO' as const, pinned: false, publishAt: null, expiresAt: null };

beforeEach(async () => {
  await resetDb();
  for (const [id, name] of [
    [ROLE_A, 'Capitaine'],
    [ROLE_B, 'Officier'],
  ] as const)
    await prisma.discordRole.create({ data: { id, name, color: 0, position: 1, managed: false } });
});

describe('annonces visibles par un lecteur (phase 12.7)', () => {
  it('n’expose ni le ciblage, ni l’identifiant d’auteur, ni de champ de gestion : seulement le contenu public', async () => {
    const r = await createAnnouncement(prisma, actor, { ...base, roleIds: [ROLE_A] }, NOW);
    expect(r.ok).toBe(true);
    const list = await listVisibleAnnouncements(prisma, { roleIds: [ROLE_A], now: NOW });
    expect(list).toHaveLength(1);
    expect(Object.keys(list[0]!).sort()).toEqual([
      'author',
      'content',
      'expiresAt',
      'id',
      'importance',
      'pinned',
      'publishAt',
      'targeted',
      'title',
    ]);
    // L'auteur est le pseudo affiché publiquement (« Publié par … »), jamais l'identifiant Discord.
    expect(list[0]!.author).toBe('Aigle');
    expect(JSON.stringify(list)).not.toContain(actor.discordId);
    expect(JSON.stringify(list)).not.toContain(ROLE_A);
  });

  it('une annonce ciblée sur un autre rôle reste invisible', async () => {
    await createAnnouncement(prisma, actor, { ...base, roleIds: [ROLE_B] }, NOW);
    await createAnnouncement(prisma, actor, { ...base, title: 'Pour tous', roleIds: [] }, NOW);
    const list = await listVisibleAnnouncements(prisma, { roleIds: [ROLE_A], now: NOW });
    expect(list.map((a) => a.title)).toEqual(['Pour tous']);
  });
});
