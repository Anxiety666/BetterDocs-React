import { deflateRawSync, crc32 } from 'node:zlib';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ZipError,
  applyImportAtomic,
  isInside,
  readSafeZip,
  revertImportBatch,
  stagingRoot,
  syncAssetCatalog,
  validateImage,
  type RawCatalogItem,
} from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 7)]);

interface Spec {
  name: string;
  data?: Buffer;
  method?: 0 | 8;
  attr?: number;
  flags?: number;
  size?: number;
  crc?: number;
}
/** Écrit un ZIP minimal (pour fabriquer des archives piégées). */
function zip(specs: Spec[]): Buffer {
  const locals: Buffer[] = [];
  const cds: Buffer[] = [];
  let off = 0;
  for (const s of specs) {
    const data = s.data ?? PNG;
    const method = s.method ?? 0;
    const comp = method === 8 ? deflateRawSync(data) : data;
    const name = Buffer.from(s.name);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(s.flags ?? 0, 6);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(s.crc ?? crc32(data), 14);
    lh.writeUInt32LE(comp.length, 18);
    lh.writeUInt32LE(s.size ?? data.length, 22);
    lh.writeUInt16LE(name.length, 26);
    locals.push(lh, name, comp);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(s.flags ?? 0, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt32LE(s.crc ?? crc32(data), 16);
    cd.writeUInt32LE(comp.length, 20);
    cd.writeUInt32LE(s.size ?? data.length, 24);
    cd.writeUInt16LE(name.length, 28);
    cd.writeUInt32LE(s.attr ?? 0, 38);
    cd.writeUInt32LE(off, 42);
    cds.push(cd, name);
    off += 30 + name.length + comp.length;
  }
  const cdBuf = Buffer.concat(cds);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(specs.length, 8);
  end.writeUInt16LE(specs.length, 10);
  end.writeUInt32LE(cdBuf.length, 12);
  end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cdBuf, end]);
}
const code = (fn: () => unknown): string => {
  try {
    fn();
    return 'ok';
  } catch (e) {
    return e instanceof ZipError ? e.code : 'autre';
  }
};

describe('lecteur de ZIP durci', () => {
  it('lit une archive saine (stockée et deflate)', () => {
    const files = readSafeZip(zip([{ name: 'rc-5-56-mk1.png' }, { name: 'cb45-mk1.png', method: 8 }]));
    expect(files.map((f) => f.name)).toEqual(['rc-5-56-mk1.png', 'cb45-mk1.png']);
    expect(files[1]!.data.equals(PNG)).toBe(true);
  });
  it.each([
    ['traversée de chemin', [{ name: '../evil.png' }], 'nom_refuse'],
    ['chemin absolu', [{ name: '/etc/x.png' }], 'nom_refuse'],
    ['sous-dossier', [{ name: 'a/b.png' }], 'nom_refuse'],
    ['lecteur Windows', [{ name: 'C:\\x.png' }], 'nom_refuse'],
    ['fichier caché', [{ name: '.hidden.png' }], 'nom_refuse'],
    ['extension non image', [{ name: 'x.svg' }], 'nom_refuse'],
    ['doublon (casse)', [{ name: 'a.png' }, { name: 'A.png' }], 'doublon'],
    ['doublon exact', [{ name: 'a.png' }, { name: 'a.png' }], 'doublon'],
    ['chiffré', [{ name: 'a.png', flags: 1 }], 'chiffre'],
    ['lien symbolique', [{ name: 'a.png', attr: 0xa1ff * 65536 }], 'lien_symbolique'],
    ['méthode inconnue', [{ name: 'a.png', method: 9 as unknown as 0 }], 'methode'],
    ['CRC faux', [{ name: 'a.png', crc: 123 }], 'crc'],
    ['faux contenu', [{ name: 'a.png', data: Buffer.from('<svg onload=alert(1)>') }], 'contenu_refuse'],
    ['extension ≠ contenu', [{ name: 'a.webp' }], 'contenu_refuse'],
    ['taille déclarée mensongère', [{ name: 'a.png', method: 8, size: 10 }], 'bombe'],
  ] as [string, Spec[], string][])('refuse : %s', (_n, specs, expected) => {
    expect(code(() => readSafeZip(zip(specs)))).toBe(expected);
  });
  it('refuse une bombe de compression et trop d’entrées', () => {
    const big = Buffer.concat([PNG, Buffer.alloc(5_000_000, 0)]);
    expect(code(() => readSafeZip(zip([{ name: 'a.png', data: big, method: 8 }])))).toBe('bombe');
    expect(code(() => readSafeZip(zip(Array.from({ length: 501 }, (_, i) => ({ name: `f${i}.png` })))))).toBe('trop_d_entrees');
  });
  it('refuse une archive vide, tronquée ou aléatoire', () => {
    expect(code(() => readSafeZip(Buffer.alloc(10)))).toBe('zip_invalide');
    expect(code(() => readSafeZip(Buffer.alloc(100, 1)))).toBe('zip_invalide');
    expect(code(() => readSafeZip(zip([{ name: 'a.png' }]).subarray(0, 60)))).toBe('zip_invalide');
  });
});

describe('stockage privé', () => {
  it('le stockage est hors de public/ et isInside refuse la traversée', () => {
    const root = stagingRoot({}, '/repo/robrun');
    expect(root).toBe(path.resolve('/repo/robrun/storage/assets-staging'));
    expect(root.includes(`${path.sep}public${path.sep}`)).toBe(false);
    expect(isInside(root, path.join(root, 'lots/x/a.webp'))).toBe(true);
    expect(isInside(root, path.join(root, '../public/a.webp'))).toBe(false);
    expect(isInside(root, root)).toBe(false);
  });
});

const p = testPrisma();
const ACTOR = { discordId: '223456789012345678', name: 'Admin' };
const ITEMS: RawCatalogItem[] = ['a', 'b', 'c'].map((x) => ({
  slug: `obj-${x}`,
  name: `Objet ${x}`,
  category: 'weapons',
  icon: `ic_${x}`,
}));
const h = (c: string) => c.repeat(64);

describe('import atomique et réversible', () => {
  beforeEach(async () => {
    await resetDb();
    await syncAssetCatalog(p, ITEMS);
  });
  const id = 'lot-20270301T101500Z-a1b2c3';
  it('tout ou rien : un objet inconnu annule tout le lot', async () => {
    await expect(
      applyImportAtomic(
        p,
        id,
        [
          { slug: 'obj-a', imagePath: '/game-assets/items/obj-a.webp', sha256: h('a') },
          { slug: 'inconnu', imagePath: '/game-assets/items/inconnu.webp', sha256: h('b') },
        ],
        ACTOR,
      ),
    ).rejects.toThrow();
    expect((await p.gameAsset.findUnique({ where: { slug: 'obj-a' } }))?.imageStatus).toBe('MISSING');
  });
  it('un objet déjà validé annule le lot ; un identifiant de lot invalide est refusé', async () => {
    await applyImportAtomic(p, id, [{ slug: 'obj-a', imagePath: '/game-assets/items/obj-a.webp', sha256: h('a') }], ACTOR);
    await validateImage(p, 'obj-a', { license: 'Autorisation écrite test', actor: ACTOR });
    await expect(
      applyImportAtomic(
        p,
        'lot-20270301T101500Z-ffffff',
        [
          { slug: 'obj-b', imagePath: '/game-assets/items/obj-b.webp', sha256: h('b') },
          { slug: 'obj-a', imagePath: '/game-assets/items/obj-a.webp', sha256: h('c') },
        ],
        ACTOR,
      ),
    ).rejects.toThrow();
    expect((await p.gameAsset.findUnique({ where: { slug: 'obj-b' } }))?.imageStatus).toBe('MISSING');
    await expect(
      applyImportAtomic(p, '../x', [{ slug: 'obj-a', imagePath: '/game-assets/items/obj-a.webp', sha256: h('a') }], ACTOR),
    ).rejects.toThrow();
  });
  it('annulation : restaure les objets encore proposés, jamais un objet validé depuis', async () => {
    const m = await applyImportAtomic(
      p,
      id,
      [
        { slug: 'obj-a', imagePath: '/game-assets/items/obj-a.webp', sha256: h('a') },
        { slug: 'obj-b', imagePath: '/game-assets/items/obj-b.webp', sha256: h('b') },
      ],
      ACTOR,
    );
    await validateImage(p, 'obj-b', { license: 'Autorisation écrite test', actor: ACTOR });
    const r = await revertImportBatch(p, m, ACTOR);
    expect(r).toEqual({ restored: ['obj-a'], skipped: ['obj-b'] });
    expect(await p.gameAsset.findUnique({ where: { slug: 'obj-a' } })).toMatchObject({ imageStatus: 'MISSING', imagePath: null });
    expect((await p.gameAsset.findUnique({ where: { slug: 'obj-b' } }))?.imageStatus).toBe('VALIDATED');
  });
});
