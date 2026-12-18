import { beforeEach, describe, expect, it } from 'vitest';
import {
  createEvent,
  discordItems,
  firstThumb,
  itemLink,
  itemPageUrl,
  operationGear,
  proposeImage,
  savePlan,
  validateImage,
  type PermissionKey,
} from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';
import { GUILD_ID } from '../../../test-support/fake-discord';

const p = testPrisma();
const SITE = 'https://zobium.example.test';
const LEAD = new Set<PermissionKey>(['events.view', 'events.respond', 'events.create', 'events.update']);
const ACTOR = { discordId: '223456789012345678', name: 'Admin' };
const SHA = 'b'.repeat(64);

async function asset(slug: string, name: string) {
  return p.gameAsset.create({ data: { slug, nameEn: name, category: 'weapons', itemType: 'SMG' } });
}

beforeEach(async () => {
  await resetDb();
  await p.knowledgeEntry.deleteMany();
});

describe('Discord : éléments visuels du catalogue central', () => {
  it('lien de fiche seulement si publiée et site https ; neutralise le markdown du nom', () => {
    expect(itemPageUrl(SITE, 'cb45-mk1')).toBe(`${SITE}/encyclopedie/cb45-mk1`);
    expect(itemPageUrl('http://x.test', 'cb45-mk1')).toBeNull();
    expect(itemPageUrl(null, 'cb45-mk1')).toBeNull();
    expect(itemPageUrl(SITE, '../x')).toBeNull();
    expect(itemLink('Nom [piège](http://x) @everyone', null)).toBe('Nom \\[piège\\]\\(http://x\\) @\u200beveryone');
    expect(itemLink('CB45', `${SITE}/encyclopedie/cb45-mk1`)).toBe(`[CB45](${SITE}/encyclopedie/cb45-mk1)`);
  });

  it('vignette uniquement pour une image VALIDÉE (jamais proposée, jamais une silhouette) ; résolution par slug ou identifiant', async () => {
    const a = await asset('cb45-mk1', 'CB45 Mk1');
    await asset('jp-7-mk1', 'JP-7 Mk1');
    await p.knowledgeEntry.create({
      data: { slug: 'cb45-mk1', kind: 'WEAPON', category: 'weapons', nameEn: 'CB45 Mk1', status: 'PUBLISHED' },
    });
    // RESSOURCE DE TEST (jamais une image du jeu) : chemin et empreinte fictifs, retirés avec la base de test.
    await proposeImage(p, 'cb45-mk1', { imagePath: '/game-assets/items/test-cb45_m1.webp', imageSha256: SHA, actor: ACTOR });
    let items = await discordItems(p, [a.id, 'jp-7-mk1', 'inconnu'], SITE);
    expect(items.map((i) => i.slug)).toEqual(['cb45-mk1', 'jp-7-mk1']);
    expect(firstThumb(items)).toBeNull(); // proposée ≠ validée
    await validateImage(p, 'cb45-mk1', { license: 'Autorisation de TEST (ressource fictive)', actor: ACTOR });
    items = await discordItems(p, ['jp-7-mk1', a.id], SITE);
    expect(items[1]).toMatchObject({
      slug: 'cb45-mk1',
      url: `${SITE}/encyclopedie/cb45-mk1`,
      thumb: `${SITE}/game-assets/items/test-cb45_m1.webp`,
    });
    expect(items[0]).toMatchObject({ slug: 'jp-7-mk1', url: null, thumb: null }); // fiche non publiée, pas d'image
    expect(firstThumb(items)).toBe(`${SITE}/game-assets/items/test-cb45_m1.webp`);
    expect(firstThumb(await discordItems(p, ['cb45-mk1'], 'http://site.local'))).toBeNull();
  });

  it('matériel planifié d’une opération : quantité, portée, lien et vignette ; objet sans fiche publiée = nom sans lien', async () => {
    const lead = await p.user.create({ data: { discordId: '840000000000000001', username: 'chef', inGuild: true } });
    const a = await asset('cb45-mk1', 'CB45 Mk1');
    const b = await asset('jp-7-mk1', 'JP-7 Mk1');
    await p.knowledgeEntry.create({
      data: { slug: 'cb45-mk1', kind: 'WEAPON', category: 'weapons', nameEn: 'CB45 Mk1', status: 'PUBLISHED' },
    });
    const r = await createEvent(
      p,
      { discordId: lead.discordId, username: lead.username },
      {
        title: 'Convoi',
        description: '',
        objective: '',
        startsAt: new Date(Date.now() + 2 * 86_400_000),
        durationMinutes: 60,
        capacity: null,
        roleIds: [],
        reminderOffsets: [],
      },
      new Date(),
      { perms: LEAD, guildId: GUILD_ID },
    );
    if (!r.ok) throw new Error('event');
    const saved = await savePlan(
      p,
      { discordId: lead.discordId, username: lead.username },
      LEAD,
      r.event.id,
      {
        kind: 'heist',
        briefing: 'x',
        objectives: [{ label: 'But', isMain: true }],
        loadout: [
          { assetId: a.id, label: 'Pistolet-mitrailleur', quantity: 2, perMember: true },
          { assetId: b.id, label: 'Corde [spéciale]', quantity: 1, perMember: false, alternative: 'Sangle' },
        ],
      },
      null,
    );
    expect(saved.ok).toBe(true);
    const g = await operationGear(p, r.event.id, SITE);
    expect(g.total).toBe(2);
    expect(g.lines[0]).toBe(`2 × [CB45 Mk1](${SITE}/encyclopedie/cb45-mk1) · par membre`);
    expect(g.lines[1]).toBe('1 × JP-7 Mk1 · pour l’opération _(ou Sangle)_');
    expect(g.thumbnail).toBeNull();
    expect((await operationGear(p, 'inconnu', SITE)).lines).toEqual([]);
  });
});
