import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyImportPlan,
  matchByIdentifier,
  planImport,
  rejectBatch,
  syncAssetCatalog,
  validateBatch,
  type CatalogRef,
  type RawCatalogItem,
} from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';

const p = testPrisma();
const ACTOR = { discordId: '223456789012345678', name: 'Admin' };
const ITEMS: RawCatalogItem[] = [
  { slug: 'rc-5-56-mk1', name: 'RC 5.56 Mk1', category: 'weapons', icon: 'rc556_m1' },
  { slug: 'rc-5-56-mk2', name: 'RC 5.56 Mk2', category: 'weapons', icon: 'rc556_m2' },
  { slug: 'electronic-fuse-1', name: 'Electronic Fuse', category: 'base', icon: 'defense_module_1' },
  { slug: 'electronic-fuse-4', name: 'Electronic Fuse', category: 'base', icon: 'defense_module_1' },
];
const CAT: CatalogRef[] = ITEMS.map((i) => ({ slug: i.slug, externalId: i.icon ?? null, imageStatus: 'MISSING', imageSha256: null }));
const h = (c: string) => c.repeat(64);

beforeEach(async () => {
  await resetDb();
});

describe('importation par lots : appariement par identifiant', () => {
  it('apparie par slug exact puis par identifiant d’icône, jamais par le nom', () => {
    expect(matchByIdentifier('rc-5-56-mk1.png', CAT).slug).toBe('rc-5-56-mk1');
    expect(matchByIdentifier('RC556_M2.webp', CAT).slug).toBe('rc-5-56-mk2');
    expect(matchByIdentifier('Fusil RC Mk1.png', CAT)).toMatchObject({ slug: null, reason: 'unknown_id' });
    expect(matchByIdentifier('electronic fuse.png', CAT).slug).toBeNull();
  });
  it('un identifiant partagé est ambigu et n’est jamais attribué', () => {
    const m = matchByIdentifier('defense_module_1.png', CAT);
    expect(m).toMatchObject({ slug: null, reason: 'ambiguous_id', candidates: ['electronic-fuse-1', 'electronic-fuse-4'] });
    expect(matchByIdentifier('electronic-fuse-4.png', CAT).slug).toBe('electronic-fuse-4');
  });
  it('plan : doublons de contenu, cible déjà visée, objet validé, image identique', () => {
    const cat = CAT.map((c) =>
      c.slug === 'rc-5-56-mk2'
        ? { ...c, imageStatus: 'VALIDATED', imageSha256: h('b') }
        : c.slug === 'electronic-fuse-1'
          ? { ...c, imageSha256: h('c') }
          : c,
    );
    const plan = planImport(
      [
        { file: 'rc556_m1.png', sha256: h('a') },
        { file: 'rc-5-56-mk1.png', sha256: h('d') },
        { file: 'copie.png', sha256: h('a') },
        { file: 'rc556_m2.png', sha256: h('e') },
        { file: 'electronic-fuse-1.png', sha256: h('c') },
        { file: 'inconnu.png', sha256: h('f') },
      ],
      cat,
    );
    const by = Object.fromEntries(plan.map((e) => [e.file, `${e.action}:${e.reason}`]));
    expect(by['rc-5-56-mk1.png']).toBe('propose:ok');
    expect(by['rc556_m1.png']).toBe('skip:duplicate_target');
    expect(by['copie.png']).toBe('skip:unknown_id');
    expect(by['rc556_m2.png']).toBe('skip:already_validated');
    expect(by['electronic-fuse-1.png']).toBe('skip:same_image');
    expect(by['inconnu.png']).toBe('skip:unknown_id');
    expect(planImport([{ file: 'rc556_m2.png', sha256: h('e') }], cat, { replaceValidated: true })[0]).toMatchObject({ action: 'replace' });
  });
});

describe('importation par lots : application et validation groupée', () => {
  it('propose, valide seulement les images en attente avec une licence décrite, rejette en lot', async () => {
    await syncAssetCatalog(p, ITEMS);
    const r = await applyImportPlan(
      p,
      [
        { slug: 'rc-5-56-mk1', imagePath: '/game-assets/items/rc-5-56-mk1.webp', sha256: h('1') },
        { slug: 'rc-5-56-mk2', imagePath: '/game-assets/items/rc-5-56-mk2.webp', sha256: h('2') },
        { slug: 'absent', imagePath: '/game-assets/items/absent.webp', sha256: h('3') },
        { slug: 'electronic-fuse-1', imagePath: 'https://evil.example/x.png', sha256: h('4') },
      ],
      ACTOR,
    );
    expect(r.done).toEqual(['rc-5-56-mk1', 'rc-5-56-mk2']);
    expect(r.failed.map((f) => f.slug).sort()).toEqual(['absent', 'electronic-fuse-1']);
    // Rien n'est affichable tant que le lot n'est pas validé.
    expect(await p.gameAsset.count({ where: { imageStatus: 'VALIDATED' } })).toBe(0);

    await expect(validateBatch(p, ['rc-5-56-mk1'], { license: 'x', actor: ACTOR })).resolves.toMatchObject({
      failed: [{ code: 'rights_required' }],
    });
    const v = await validateBatch(p, ['rc-5-56-mk1', 'electronic-fuse-4', 'nope'], {
      license: 'Autorisation écrite de l’éditeur (essai)',
      actor: ACTOR,
    });
    expect(v.done).toEqual(['rc-5-56-mk1']);
    expect(v.failed).toEqual([
      { slug: 'electronic-fuse-4', code: 'pas_en_attente' },
      { slug: 'nope', code: 'not_found' },
    ]);
    const rej = await rejectBatch(p, ['rc-5-56-mk2'], { reason: 'Mauvais cadrage', actor: ACTOR });
    expect(rej.done).toEqual(['rc-5-56-mk2']);
    expect((await p.gameAsset.findUnique({ where: { slug: 'rc-5-56-mk2' } }))?.imageStatus).toBe('REJECTED');
    await expect(rejectBatch(p, [], { reason: 'xxx', actor: ACTOR })).rejects.toThrow();
    expect(await p.auditLog.count({ where: { action: 'asset.image_validated' } })).toBe(1);
  });
});

describe('recherche de l’encyclopédie : pagination de l’inventaire', () => {
  it('le décalage parcourt tous les objets sans doublon ni trou (ordre stable) et le plafond monte à 200', async () => {
    const { writeEntry, searchKnowledge } = await import('../src');
    for (let i = 0; i < 7; i++)
      await writeEntry(
        p,
        { slug: `objet-inv-${i}`, kind: 'ITEM', category: 'valuables', nameEn: `Objet ${i}`, status: 'PUBLISHED' },
        'IMPORT',
      );
    const all = await searchKnowledge(p, '', { kinds: ['ITEM'], limit: 200 });
    expect(all).toHaveLength(7);
    const a = await searchKnowledge(p, '', { kinds: ['ITEM'], limit: 3, offset: 0 });
    const b = await searchKnowledge(p, '', { kinds: ['ITEM'], limit: 3, offset: 3 });
    const c = await searchKnowledge(p, '', { kinds: ['ITEM'], limit: 3, offset: 6 });
    expect([...a, ...b, ...c].map((x) => x.slug)).toEqual(all.map((x) => x.slug));
    expect(await searchKnowledge(p, '', { kinds: ['ITEM'], limit: 3, offset: -5 })).toHaveLength(3);
  });
});
