import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createPrisma } from '@robrun/db';
import { purgeRateLimits, rateLimit, resetLocalRateLimits } from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';
import { silentLogger } from '../../../test-support/noop';

const prisma = testPrisma();
let clock = 1_800_000_000_000; // ms, aligné sur une fenêtre de 60 s
const now = () => new Date(clock);
const deps = () => ({ prisma, now, logger: silentLogger });

beforeEach(async () => {
  await resetDb();
  resetLocalRateLimits();
  clock = 1_800_000_000_000 - (1_800_000_000_000 % 60_000);
});

describe('limitation de débit partagée (PostgreSQL)', () => {
  it('autorise jusqu’à la limite puis refuse avec un Retry-After', async () => {
    const results = [];
    for (let i = 0; i < 5; i++) results.push((await rateLimit(deps(), 'k', 3, 60_000)).allowed);
    expect(results).toEqual([true, true, true, false, false]);
    const denied = await rateLimit(deps(), 'k', 3, 60_000);
    expect(denied.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(denied.retryAfterSeconds).toBeLessThanOrEqual(60);
  });

  it('des clés différentes sont indépendantes', async () => {
    for (let i = 0; i < 3; i++) await rateLimit(deps(), 'a', 3, 60_000);
    expect((await rateLimit(deps(), 'a', 3, 60_000)).allowed).toBe(false);
    expect((await rateLimit(deps(), 'b', 3, 60_000)).allowed).toBe(true);
  });

  it('PLUSIEURS INSTANCES : le quota est partagé (deux processus simulés = deux clients et deux mémoires locales)', async () => {
    const other = createPrisma(process.env.TEST_DATABASE_URL!);
    try {
      const a = { prisma, now, logger: silentLogger };
      const b = { prisma: other, now, logger: silentLogger };
      const outcomes: boolean[] = [];
      for (let i = 0; i < 6; i++) {
        resetLocalRateLimits(); // chaque instance a sa propre mémoire : aucune information locale n'est partagée
        outcomes.push((await rateLimit(i % 2 === 0 ? a : b, 'login:1.2.3.4', 4, 60_000)).allowed);
      }
      expect(outcomes).toEqual([true, true, true, true, false, false]);
    } finally {
      await other.$disconnect();
    }
  });

  it('requêtes concurrentes : jamais plus que la limite acceptée (incrément atomique)', async () => {
    const rs = await Promise.all(Array.from({ length: 30 }, () => rateLimit(deps(), 'burst', 10, 60_000)));
    expect(rs.filter((r) => r.allowed).length).toBe(10);
  });

  it('fenêtre glissante : la fenêtre précédente compte au prorata, puis le quota se libère', async () => {
    for (let i = 0; i < 10; i++) await rateLimit(deps(), 's', 10, 60_000); // fenêtre N pleine (10/10)
    clock += 60_000 + 6_000; // 10 % de la fenêtre suivante écoulée : l'ancienne compte encore pour 90 % (≈ 9)
    resetLocalRateLimits();
    expect((await rateLimit(deps(), 's', 10, 60_000)).allowed).toBe(true); // 1 + 9 = 10
    expect((await rateLimit(deps(), 's', 10, 60_000)).allowed).toBe(false); // 2 + 9 = 11 > 10
    clock += 120_000; // deux fenêtres plus tard : plus rien ne compte
    resetLocalRateLimits();
    expect((await rateLimit(deps(), 's', 10, 60_000)).allowed).toBe(true);
  });

  it('magasin partagé indisponible : le contrôle LOCAL continue de s’appliquer (la limitation ne disparaît pas)', async () => {
    const broken = { prisma: { $queryRaw: () => Promise.reject(new Error('db down')) } as never, now, logger: silentLogger };
    const r = [];
    for (let i = 0; i < 4; i++) r.push((await rateLimit(broken, 'x', 2, 60_000)).allowed);
    expect(r).toEqual([true, true, false, false]);
  });

  it('purge les compteurs expirés uniquement', async () => {
    await rateLimit(deps(), 'old', 5, 60_000);
    clock += 3 * 3_600_000;
    await rateLimit(deps(), 'new', 5, 60_000);
    await purgeRateLimits(prisma, now());
    const keys = (await prisma.rateLimitBucket.findMany()).map((b) => b.key);
    expect(keys).toEqual(['new']);
  });
});

afterAll(async () => {
  await prisma.$disconnect();
});
