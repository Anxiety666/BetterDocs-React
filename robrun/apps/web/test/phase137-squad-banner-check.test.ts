import { beforeEach, describe, expect, it } from 'vitest';
import { testPrisma } from '../../../test-support/db';
import { setupPhase2 } from './phase2-helpers';

/** 13.7 : la base refuse toute bannière d'escouade hors catalogue fermé (contrainte `Squad_bannerKey_catalogue`). */
beforeEach(async () => {
  await setupPhase2();
  await testPrisma().$executeRawUnsafe('TRUNCATE "Squad" CASCADE');
});

const insert = (key: string | null) =>
  testPrisma().$executeRawUnsafe(
    `INSERT INTO "Squad" ("id","name","bannerKey","createdBy","createdAt","updatedAt") VALUES (gen_random_uuid()::text,'S',$1,'1',now(),now())`,
    key,
  );

describe('13.7 — Squad.bannerKey', () => {
  it('accepte NULL et une clé du catalogue', async () => {
    await expect(insert(null)).resolves.toBeDefined();
    await expect(insert('escouade-braise')).resolves.toBeDefined();
  });
  it('refuse une clé hors catalogue', async () => {
    await expect(insert('../../etc/passwd')).rejects.toThrow(/Squad_bannerKey_catalogue|check/i);
    await expect(insert('banniere-escouade')).rejects.toThrow();
  });
});
