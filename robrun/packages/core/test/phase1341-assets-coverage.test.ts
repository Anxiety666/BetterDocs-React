import { beforeEach, describe, expect, it } from 'vitest';
import { assetStats, proposeImage, syncAssetCatalog, validateImage, type RawCatalogItem } from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';

const p = testPrisma();
const ACTOR = { discordId: '223456789012345678', name: 'Admin' };
const SHA = 'b'.repeat(64);

const ITEMS: RawCatalogItem[] = [
  { slug: 'rc-5-56-mk1', name: 'RC 5.56 Mk1', category: 'weapons', type: 'Assault Rifle', tier: 1, icon: 'rc556_m1' },
  { slug: 'rc-5-56-mk2', name: 'RC 5.56 Mk2', category: 'weapons', type: 'Assault Rifle', tier: 2, icon: 'rc556_m2' },
  { slug: 'gold-bar', name: 'Gold Bar', category: 'valuables', icon: 'gold_bar' },
];

beforeEach(async () => {
  await resetDb(p);
});

describe('couverture du catalogue (13.4.1)', () => {
  it('distingue « trouvée » de « intégrée et autorisée » et compte variantes et provenance', async () => {
    await syncAssetCatalog(p, ITEMS);
    let s = await assetStats(p);
    expect(s).toMatchObject({ total: 3, found: 0, illustrated: 0, awaitingAuthorisation: 0, variantsTotal: 2, missingVariants: 2 });
    expect(s.bySource).toEqual([{ source: 'metaforge', total: 3 }]);

    await proposeImage(p, 'rc-5-56-mk1', { imagePath: '/game-assets/armes/rc-5-56-mk1.webp', imageSha256: SHA, actor: ACTOR });
    s = await assetStats(p);
    expect(s).toMatchObject({ found: 1, illustrated: 0, awaitingAuthorisation: 1, missingVariants: 2 });

    await validateImage(p, 'rc-5-56-mk1', { license: 'Autorisation écrite de l’éditeur (test)', actor: ACTOR });
    s = await assetStats(p);
    expect(s).toMatchObject({ found: 1, illustrated: 1, awaitingAuthorisation: 0, missingVariants: 1 });
    const weapons = s.byCategory.find((c) => c.category === 'weapons');
    expect(weapons).toMatchObject({ total: 2, illustrated: 1, found: 1, missingVariants: 1 });
  });
});
