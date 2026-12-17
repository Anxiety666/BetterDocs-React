import { beforeEach, describe, expect, it } from 'vitest';
import {
  AssetError,
  assetThumbnailUrl,
  assetStats,
  buildInventory,
  displayableImagePath,
  imageRefsFor,
  imageVariantPath,
  isImageDisplayable,
  isSafeAssetPath,
  listAssets,
  parseVariant,
  proposeImage,
  rejectImage,
  syncAssetCatalog,
  validateImage,
  type RawCatalogItem,
} from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';

const p = testPrisma();
const ACTOR = { discordId: '223456789012345678', name: 'Admin' };
const SHA = 'a'.repeat(64);

const ITEMS: RawCatalogItem[] = [
  { slug: 'rc-5-56-mk1', name: 'RC 5.56 Mk1', category: 'weapons', type: 'Assault Rifle', tier: 1, icon: 'rc556_m1' },
  { slug: 'rc-5-56-mk2', name: 'RC 5.56 Mk2', category: 'weapons', type: 'Assault Rifle', tier: 2, icon: 'rc556_m2' },
  { slug: 'sports-bag-1', name: 'Sports Bag', category: 'armor-bags', icon: 'bag_1' },
  { slug: 'sports-bag-2', name: 'Sports Bag', category: 'armor-bags', icon: 'bag_2' },
  { slug: 'electronic-fuse-1', name: 'Electronic Fuse', category: 'base', icon: 'defense_module_1' },
  { slug: 'electronic-fuse-4', name: 'Electronic Fuse', category: 'base', icon: 'defense_module_1' },
];

beforeEach(async () => {
  await resetDb();
});

describe('inventaire des objets', () => {
  it('lit le rang d’une variante dans le nom exact seulement', () => {
    expect(parseVariant('RC 5.56 Mk2')).toEqual({ family: 'RC 5.56', rank: 2 });
    expect(parseVariant('Sports Bag')).toEqual({ family: null, rank: null });
    expect(parseVariant('Mk3')).toEqual({ family: null, rank: null });
  });

  it('signale clés d’icône partagées et noms identiques sans jamais les fusionner', () => {
    const r = buildInventory(ITEMS);
    expect(r.total).toBe(6);
    expect(r.sharedIconIds).toEqual([{ externalId: 'defense_module_1', slugs: ['electronic-fuse-1', 'electronic-fuse-4'] }]);
    expect(r.sameNameGroups.map((g) => g.name).sort()).toEqual(['electronic fuse', 'sports bag']);
    expect(r.variantFamilies).toEqual([{ family: 'RC 5.56', category: 'weapons', ranks: [1, 2] }]);
    expect(r.duplicateSlugs).toEqual([]);
  });
});

describe('politique d’affichage des images', () => {
  const ok = {
    imageStatus: 'VALIDATED',
    licenseStatus: 'VERIFIED',
    imagePath: '/game-assets/armes/rc.webp',
    imageSha256: SHA,
    license: 'Autorisation écrite de l’éditeur',
  };

  it('n’affiche rien sans validation, licence vérifiée, fichier local et empreinte', () => {
    expect(isImageDisplayable(ok)).toBe(true);
    expect(isImageDisplayable({ ...ok, imageStatus: 'PROPOSED' })).toBe(false);
    expect(isImageDisplayable({ ...ok, licenseStatus: 'UNVERIFIED' })).toBe(false);
    expect(isImageDisplayable({ ...ok, license: null })).toBe(false);
    expect(isImageDisplayable({ ...ok, imageSha256: null })).toBe(false);
    expect(isImageDisplayable({ ...ok, availability: 'OBSOLETE' })).toBe(false);
    expect(displayableImagePath({ ...ok, imagePath: null })).toBeNull();
  });

  it('refuse toute URL externe ou chemin hors du dossier des ressources', () => {
    for (const bad of [
      'https://static.metaforge.app/x.webp',
      '//evil/x.webp',
      '/game-assets/../x.webp',
      '/other/x.webp',
      '/game-assets/x.svg',
      'javascript:alert(1)',
      '/game-assets/A.webp',
      null,
      42,
    ]) {
      expect(isSafeAssetPath(bad)).toBe(false);
    }
    expect(isSafeAssetPath('/game-assets/armes/rc-5-56-mk1.webp')).toBe(true);
    expect(imageVariantPath('/game-assets/a/b.webp', 96)).toBe('/game-assets/a/b-96.webp');
  });
});

describe('catalogue central', () => {
  it('crée les objets sans image, puis la resynchronisation ne touche ni image ni champ verrouillé', async () => {
    const r1 = await syncAssetCatalog(p, ITEMS);
    expect(r1).toMatchObject({ created: 6, updated: 0 });
    const st = await assetStats(p);
    expect(st).toMatchObject({ total: 6, illustrated: 0, missingImages: 6, licenseUnverified: 6, sharedIconIds: 1 });

    await proposeImage(p, 'rc-5-56-mk1', { imagePath: '/game-assets/armes/rc-5-56-mk1.webp', imageSha256: SHA, actor: ACTOR });
    await p.gameAsset.update({ where: { slug: 'rc-5-56-mk2' }, data: { nameEn: 'Nom corrigé', lockedFields: ['nameEn'] } });
    const r2 = await syncAssetCatalog(
      p,
      ITEMS.map((i) => (i.slug === 'sports-bag-1' ? { ...i, tier: 3 } : i)),
    );
    expect(r2).toMatchObject({ created: 0, updated: 1 });
    expect((await p.gameAsset.findUniqueOrThrow({ where: { slug: 'rc-5-56-mk2' } })).nameEn).toBe('Nom corrigé');
    const a = await p.gameAsset.findUniqueOrThrow({ where: { slug: 'rc-5-56-mk1' } });
    expect(a.imageStatus).toBe('PROPOSED');
    expect(a.imagePath).toBe('/game-assets/armes/rc-5-56-mk1.webp');
  });

  it('signale un objet disparu de la source sans le supprimer', async () => {
    await syncAssetCatalog(p, ITEMS);
    const r = await syncAssetCatalog(p, ITEMS.slice(0, 5));
    expect(r.missingFromSource).toBe(1);
    expect((await p.gameAsset.findUniqueOrThrow({ where: { slug: 'electronic-fuse-4' } })).availability).toBe('SOURCE_UNAVAILABLE');
    expect(await p.gameAsset.count()).toBe(6);
  });

  it('une variante ne reçoit jamais l’image d’une autre : l’association se fait par identifiant', async () => {
    await syncAssetCatalog(p, ITEMS);
    await proposeImage(p, 'sports-bag-1', { imagePath: '/game-assets/sacs/sports-bag-1.webp', imageSha256: SHA, actor: ACTOR });
    await validateImage(p, 'sports-bag-1', { license: 'Autorisation écrite de l’éditeur (test)', actor: ACTOR });
    const refs = await imageRefsFor(p, ['sports-bag-1', 'sports-bag-2', 'inconnu']);
    expect(refs.get('sports-bag-1')?.src).toBe('/game-assets/sacs/sports-bag-1.webp');
    expect(refs.get('sports-bag-2')?.src).toBeNull();
    expect(refs.has('inconnu')).toBe(false);
    expect((await assetStats(p)).illustrated).toBe(1);
  });

  it('refuse la validation sans licence décrite ni image proposée, et la base refuse un état incohérent', async () => {
    await syncAssetCatalog(p, ITEMS);
    await expect(validateImage(p, 'sports-bag-1', { license: 'ok', actor: ACTOR })).rejects.toMatchObject({ code: 'rights_required' });
    await expect(validateImage(p, 'sports-bag-1', { license: 'Autorisation écrite de l’éditeur', actor: ACTOR })).rejects.toBeInstanceOf(
      AssetError,
    );
    await expect(proposeImage(p, 'sports-bag-1', { imagePath: 'https://x/y.webp', imageSha256: SHA, actor: ACTOR })).rejects.toMatchObject({
      code: 'bad_request',
    });
    await expect(p.gameAsset.update({ where: { slug: 'sports-bag-1' }, data: { imageStatus: 'VALIDATED' } })).rejects.toThrow();
    await expect(p.gameAsset.update({ where: { slug: 'sports-bag-1' }, data: { imagePath: 'https://x/y.webp' } })).rejects.toThrow();
  });

  it('le rejet retire l’affichage, garde le fichier et écrit un audit sans donnée de membre', async () => {
    await syncAssetCatalog(p, ITEMS);
    await proposeImage(p, 'sports-bag-1', { imagePath: '/game-assets/sacs/sports-bag-1.webp', imageSha256: SHA, actor: ACTOR });
    await validateImage(p, 'sports-bag-1', { license: 'Autorisation écrite de l’éditeur (test)', actor: ACTOR });
    await rejectImage(p, 'sports-bag-1', { reason: 'droits retirés', actor: ACTOR });
    expect((await imageRefsFor(p, ['sports-bag-1'])).get('sports-bag-1')?.src).toBeNull();
    const row = await p.gameAsset.findUniqueOrThrow({ where: { slug: 'sports-bag-1' } });
    expect(row.imagePath).not.toBeNull();
    const audits = await p.auditLog.findMany({ where: { action: { startsWith: 'asset.' } }, orderBy: { createdAt: 'asc' } });
    expect(audits.map((a) => a.action)).toEqual(['asset.image_proposed', 'asset.image_validated', 'asset.image_rejected']);
  });

  it('liste filtrée et paginée', async () => {
    await syncAssetCatalog(p, ITEMS);
    const r = await listAssets(p, { category: 'weapons' });
    expect(r.total).toBe(2);
    expect((await listAssets(p, { q: 'bag', pageSize: 1 })).items).toHaveLength(1);
    expect((await listAssets(p, { imageStatus: 'PROPOSED' })).total).toBe(0);
  });
  it('la vignette Discord vient du seul catalogue : rien sans image validée ni site en https', async () => {
    await syncAssetCatalog(p, ITEMS);
    expect(await assetThumbnailUrl(p, 'sports-bag-1', 'https://clan.example')).toBeNull();
    await proposeImage(p, 'sports-bag-1', { imagePath: '/game-assets/sacs/sports-bag-1.webp', imageSha256: SHA, actor: ACTOR });
    expect(await assetThumbnailUrl(p, 'sports-bag-1', 'https://clan.example')).toBeNull();
    await validateImage(p, 'sports-bag-1', { license: 'Autorisation écrite de l’éditeur (test)', actor: ACTOR });
    expect(await assetThumbnailUrl(p, 'sports-bag-1', 'https://clan.example/')).toBe(
      'https://clan.example/game-assets/sacs/sports-bag-1.webp',
    );
    expect(await assetThumbnailUrl(p, 'sports-bag-1', 'http://clan.example')).toBeNull();
    expect(await assetThumbnailUrl(p, 'sports-bag-1', null)).toBeNull();
    expect(await assetThumbnailUrl(p, undefined, 'https://clan.example')).toBeNull();
  });
});
