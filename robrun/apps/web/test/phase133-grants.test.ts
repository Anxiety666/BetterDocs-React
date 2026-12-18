import { describe, expect, it } from 'vitest';
import { testPrisma } from '../../../test-support/db';

/**
 * PHASE 13.3 — droits PostgreSQL EXACTS des rôles restreints sur les tables de progression : historique d'expérience en ajout seul,
 * aucun DELETE sauf les surcharges de règles, le bot en lecture seule (+ mise à jour de l'état d'envoi des avis).
 */
const can = async (role: string, table: string, priv: string) => {
  const rows = await testPrisma().$queryRawUnsafe<{ ok: boolean }[]>(
    `SELECT has_table_privilege('${role}', 'public."${table}"', '${priv}') AS ok`,
  );
  return rows[0]?.ok === true;
};
const TABLES = [
  'ProgressionSettings',
  'XpRuleOverride',
  'Season',
  'SeasonResult',
  'ProgressionProfile',
  'XpEvent',
  'TrophyAward',
  'Challenge',
  'ChallengeCompletion',
  'CollectiveGoal',
  'ProgressionNotice',
];

describe.runIf(Boolean(process.env.TEST_APP_DATABASE_URL))('rôle robrun_app : tables de progression', () => {
  it("l'historique d'expérience est en ajout seul", async () => {
    for (const t of ['XpEvent', 'SeasonResult', 'ChallengeCompletion']) {
      expect(await can('robrun_app', t, 'INSERT')).toBe(true);
      for (const p of ['UPDATE', 'DELETE', 'TRUNCATE']) expect(await can('robrun_app', t, p), `${t} ${p}`).toBe(false);
    }
  });
  it('aucun DELETE sauf les surcharges de règles', async () => {
    for (const t of TABLES) expect(await can('robrun_app', t, 'DELETE'), `${t} DELETE`).toBe(t === 'XpRuleOverride');
  });
  it('lecture sur toutes les tables, jamais de TRUNCATE', async () => {
    for (const t of TABLES) {
      expect(await can('robrun_app', t, 'SELECT'), `${t} SELECT`).toBe(true);
      expect(await can('robrun_app', t, 'TRUNCATE'), `${t} TRUNCATE`).toBe(false);
    }
  });
});

describe.runIf(Boolean(process.env.TEST_BOT_DATABASE_URL))('rôle robrun_bot : tables de progression', () => {
  it('lecture seule au niveau des tables', async () => {
    for (const t of TABLES) {
      expect(await can('robrun_bot', t, 'SELECT'), `${t} SELECT`).toBe(true);
      for (const p of ['INSERT', 'UPDATE', 'DELETE']) expect(await can('robrun_bot', t, p), `${t} ${p}`).toBe(false);
    }
  });
  it("mise à jour limitée à l'état d'envoi des avis", async () => {
    const col = async (c: string) => {
      const rows = await testPrisma().$queryRawUnsafe<{ ok: boolean }[]>(
        `SELECT has_column_privilege('robrun_bot', 'public."ProgressionNotice"', '${c}', 'UPDATE') AS ok`,
      );
      return rows[0]?.ok === true;
    };
    for (const c of ['status', 'attempts', 'messageId', 'sentAt']) expect(await col(c), c).toBe(true);
    expect(await col('kind')).toBe(false);
  });
});
