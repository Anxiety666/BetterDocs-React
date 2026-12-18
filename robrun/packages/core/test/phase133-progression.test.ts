import { beforeEach, describe, expect, it } from 'vitest';
import { reconcileUser } from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';

const p = testPrisma();
const NOW = new Date();

async function mkUser(n: string) {
  return p.user.create({ data: { discordId: `1${n.padStart(17, '0')}`, username: `membre${n}`, inGuild: true } });
}
async function mkModules(count: number) {
  for (let i = 0; i < count; i++) {
    await p.academyModule.create({ data: { slug: `m-${i}`, trackId: 'recrue', position: i, title: `Module ${i}` } });
  }
}
async function done(userId: string, slug: string, at = NOW) {
  await p.academyProgress.upsert({
    where: { userId_moduleSlug: { userId, moduleSlug: slug } },
    create: { userId, moduleSlug: slug, completedAt: at },
    update: {},
  });
}
const total = async (userId: string) => (await p.xpEvent.aggregate({ where: { userId }, _sum: { points: true } }))._sum.points ?? 0;

beforeEach(async () => {
  await resetDb();
  await mkModules(3);
});

describe('progression : moteur de réconciliation', () => {
  it('ne fait rien tant que la progression est désactivée', async () => {
    const u = await mkUser('1');
    await done(u.id, 'm-0');
    expect(await reconcileUser(p, u.id, { now: NOW })).toBeNull();
    expect(await p.xpEvent.count()).toBe(0);
  });

  it('crédite un module terminé une seule fois (idempotent)', async () => {
    const u = await mkUser('2');
    await done(u.id, 'm-0');
    const a = await reconcileUser(p, u.id, { now: NOW, force: true });
    expect(a!.awarded).toBeGreaterThan(0);
    const t1 = await total(u.id);
    const b = await reconcileUser(p, u.id, { now: NOW, force: true });
    expect(b!.awarded).toBe(0);
    expect(await total(u.id)).toBe(t1);
    const prof = await p.progressionProfile.findUnique({ where: { userId: u.id } });
    expect(prof!.xpTotal).toBe(t1);
  });

  it('exécutions simultanées : aucun double crédit', async () => {
    const u = await mkUser('3');
    await done(u.id, 'm-0');
    await done(u.id, 'm-1');
    await Promise.all(Array.from({ length: 6 }, () => reconcileUser(p, u.id, { now: NOW, force: true })));
    const rows = await p.xpEvent.findMany({ where: { userId: u.id, kind: 'AWARD' } });
    const keys = rows.map((r) => `${r.ruleKey}|${r.sourceRef}`);
    expect(new Set(keys).size).toBe(keys.length);
    const prof = await p.progressionProfile.findUnique({ where: { userId: u.id } });
    expect(prof!.xpTotal).toBe(await total(u.id));
  });

  it('la simulation n’écrit rien', async () => {
    const u = await mkUser('4');
    await done(u.id, 'm-0');
    const r = await reconcileUser(p, u.id, { now: NOW, force: true, dryRun: true });
    expect(r!.awarded).toBeGreaterThan(0);
    expect(await p.xpEvent.count()).toBe(0);
    expect(await p.progressionProfile.count()).toBe(0);
  });

  it('le registre est en ajout seul (UPDATE/DELETE refusés)', async () => {
    const u = await mkUser('5');
    await done(u.id, 'm-0');
    await reconcileUser(p, u.id, { now: NOW, force: true });
    await expect(p.xpEvent.deleteMany({})).rejects.toThrow();
    await expect(p.xpEvent.updateMany({ data: { points: 9999 } })).rejects.toThrow();
  });

  it('un module reste crédité même si la progression est ensuite réinitialisée (non réversible)', async () => {
    const u = await mkUser('6');
    await done(u.id, 'm-0');
    await reconcileUser(p, u.id, { now: NOW, force: true });
    const mod = await p.xpEvent.findFirstOrThrow({ where: { userId: u.id, ruleKey: 'academy.module', kind: 'AWARD' } });
    await p.academyProgress.deleteMany({ where: { userId: u.id } });
    await reconcileUser(p, u.id, { now: NOW, force: true });
    // L'expérience du module reste ; seul le bonus d'un trophée devenu faux est retiré (trophée révoqué automatiquement).
    expect(await p.xpEvent.count({ where: { reversesId: mod.id } })).toBe(0);
    expect(await total(u.id)).toBe(mod.points);
  });
});
