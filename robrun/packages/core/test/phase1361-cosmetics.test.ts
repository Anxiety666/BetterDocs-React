import { beforeEach, describe, expect, it } from 'vitest';
import { identity as id, progression as pg } from '../src';
import { xpForLevel } from '../src/progression/curve';
import { resetDb, testPrisma } from '../../../test-support/db';

/** Phase 13.6.1 : cadres en anneau et bannières de carte du catalogue complémentaire (déblocage, équipement, confidentialité). */
const p = testPrisma();
const NOW = new Date();
const actor = { discordId: '999999999999999999', name: 'admin' };
let seq = 0;
async function member(name: string) {
  seq++;
  return p.user.create({ data: { discordId: `2${String(seq).padStart(17, '0')}`, username: name, inGuild: true } });
}
async function giveXp(userId: string, points: number) {
  await p.xpEvent.create({ data: { userId, ruleKey: 'academy.module', sourceRef: `c${++seq}`, points, kind: 'AWARD', occurredAt: NOW } });
}
const viewer = (userId: string, canFinance = false) => ({ userId, canFinance });
const collection = async (userId: string, canFinance = false) => (await id.getCollection(p, viewer(userId, canFinance), NOW))!;

const RINGS = ['ronce', 'sentinelle', 'forge', 'cartographe', 'givre', 'laurier', 'phare', 'aube'].map((k) => `frame:${k}`);
const CARDS = ['forge', 'veille', 'archives', 'convoi', 'givre', 'legende'].map((k) => `banner:carte-${k}`);

beforeEach(async () => {
  await resetDb();
  await pg.saveSettings(p, { enabled: true, rankingsEnabled: true }, actor);
});

describe('catalogue : intégrité des nouveaux cosmétiques', () => {
  it('chaque cadre en anneau a une icône, un trou valide et une condition ; chaque bannière de carte une scène existante', () => {
    for (const fid of RINGS) {
      const d = id.OWN_BY_ID.get(fid)!;
      expect(d, fid).toBeDefined();
      expect(d.frameStyle).toBe('ring');
      expect(d.icon).toMatch(/^cadre-[a-z]+$/);
      expect(d.hole).toBeGreaterThan(0.3);
      expect(d.hole).toBeLessThan(0.7);
      expect(d.condition.kind).not.toBe('always');
    }
    for (const bid of CARDS) {
      const d = id.OWN_BY_ID.get(bid)!;
      expect(d, bid).toBeDefined();
      expect(d.scene).toMatch(/^card-[a-z]+$/);
      expect(d.condition.kind).not.toBe('always');
    }
  });
});

describe('verrouillés par défaut, jamais équipables sans déblocage', () => {
  it('une recrue voit tous les nouveaux éléments verrouillés avec leur condition, et ne peut en équiper aucun', async () => {
    const u = await member('recrue');
    const c = await collection(u.id);
    for (const cid of [...RINGS, ...CARDS]) {
      const it = c.items.find((i) => i.id === cid)!;
      expect(it.locked, cid).toBe(true);
      expect(it.equippable, cid).toBe(false);
    }
    for (const fid of RINGS) {
      await expect(id.saveIdentity(p, viewer(u.id), { expectedVersion: 0, frame: fid }, NOW)).rejects.toMatchObject({ status: 403 });
    }
    for (const bid of CARDS) {
      await expect(id.saveIdentity(p, viewer(u.id), { expectedVersion: 0, banner: bid }, NOW)).rejects.toMatchObject({ status: 403 });
    }
  });

  it('atteindre le niveau requis débloque (rétroactif) puis autorise l’équipement', async () => {
    const u = await member('niveau');
    await giveXp(u.id, xpForLevel(6));
    const c = await collection(u.id, true);
    expect(c.items.find((i) => i.id === 'frame:ronce')!.locked).toBe(false);
    expect(c.items.find((i) => i.id === 'frame:forge')!.locked).toBe(true); // niveau 20
    const r = await id.saveIdentity(p, viewer(u.id, true), { expectedVersion: 0, frame: 'frame:ronce' }, NOW);
    expect(r).toBeDefined();
    await expect(id.saveIdentity(p, viewer(u.id, true), { expectedVersion: 1, frame: 'frame:forge' }, NOW)).rejects.toMatchObject({
      status: 403,
    });
  });
});

describe('cloisonnement financier indirect', () => {
  it('un cadre dérivé du niveau complet (équipé par son titulaire) retombe sur le défaut pour qui n’a pas le droit financier', async () => {
    const u = await member('riche');
    // expérience FINANCIÈRE uniquement (jamais le montant) : seul le niveau complet du titulaire monte (comportement validé 13.5)
    await p.xpEvent.create({
      data: {
        userId: u.id,
        ruleKey: 'contribution.validated',
        sourceRef: `f${++seq}`,
        points: xpForLevel(25),
        kind: 'AWARD',
        occurredAt: NOW,
      },
    });
    const own = await collection(u.id, true);
    expect(own.items.find((i) => i.id === 'frame:forge')!.locked).toBe(false);
    await id.saveIdentity(p, viewer(u.id, true), { expectedVersion: 0, frame: 'frame:forge' }, NOW);
    // un lecteur sans droit financier ne voit jamais ce cadre : repli sur le cadre par défaut, aucune fuite indirecte du niveau complet
    const seen = (await id.appearancesFor(p, { userId: '', canFinance: false, readOnly: true }, [u.id])).get(u.id)!;
    expect(seen.frame.id).toBe(id.DEFAULT_FRAME);
    const seenFull = (await id.appearancesFor(p, { userId: '', canFinance: true, readOnly: true }, [u.id])).get(u.id)!;
    expect(seenFull.frame.id).toBe('frame:forge');
  });

  it('les secrets verrouillés ne révèlent rien, y compris dans la vue complète', async () => {
    const u = await member('curieux');
    for (const full of [false, true]) {
      const c = await collection(u.id, full);
      for (const s of c.items.filter((i) => i.label === 'Récompense secrète')) {
        expect(s.condition).toBeNull();
        expect(s.progress).toBeNull();
        expect(s.icon).toBeNull();
      }
    }
  });
});
