import { beforeEach, describe, expect, it } from 'vitest';
import { cancelContribution, progression as pg, recordContribution, reconcileUser } from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';

/** Phase 13.3.1 : anti-fractionnement des contributions (une par membre et par jour du clan). */
const p = testPrisma();
const NOW = new Date();
const ACTOR = { discordId: '999999999999999999', username: 'admin' };

async function contribute(discordId: string, at: Date, tag: string) {
  const r = await recordContribution(p, {
    actor: ACTOR,
    memberDiscordId: discordId,
    kind: 'CONTRIBUTION',
    input: { amount: '1000', contributedAt: at, comment: null },
    idempotencyKey: `frac-${tag.padStart(6, '0')}-0000000000`,
    now: NOW,
  });
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r;
}
const contribXp = async (userId: string) =>
  (await p.xpEvent.aggregate({ where: { userId, ruleKey: 'contribution.validated' }, _sum: { points: true } }))._sum.points ?? 0;

beforeEach(async () => {
  await resetDb();
});

describe('anti-fractionnement', () => {
  it('25 petits versements le même jour valent exactement un versement', async () => {
    const a = await p.user.create({ data: { discordId: '111111111111111111', username: 'unique', inGuild: true } });
    const b = await p.user.create({ data: { discordId: '222222222222222222', username: 'fractionne', inGuild: true } });
    const day = new Date(NOW.getTime() - 3600_000);
    await contribute(a.discordId, day, 'a0');
    for (let i = 0; i < 25; i++) await contribute(b.discordId, new Date(day.getTime() - i * 60_000), `b${i}`);
    for (const u of [a, b]) await reconcileUser(p, u.id, { now: NOW, force: true });
    expect(await contribXp(b.id)).toBe(await contribXp(a.id));
    expect(await contribXp(a.id)).toBeGreaterThan(0);
  });

  it('des jours différents restent de l’activité réelle (plafond hebdomadaire conservé)', async () => {
    const u = await p.user.create({ data: { discordId: '333333333333333333', username: 'regulier', inGuild: true } });
    for (let d = 1; d <= 6; d++) await contribute(u.discordId, new Date(NOW.getTime() - d * 86_400_000), `r${d}`);
    await reconcileUser(p, u.id, { now: NOW, force: true });
    const xp = await contribXp(u.id);
    expect(xp).toBeGreaterThan(10);
    expect(xp).toBeLessThanOrEqual(6 * 10);
  });

  it('annuler la contribution représentante du jour laisse la suivante la remplacer (net inchangé)', async () => {
    const u = await p.user.create({ data: { discordId: '444444444444444444', username: 'annule', inGuild: true } });
    const day = new Date(NOW.getTime() - 7200_000);
    await contribute(u.discordId, day, 'c0');
    await contribute(u.discordId, new Date(day.getTime() + 60_000), 'c1');
    await reconcileUser(p, u.id, { now: NOW, force: true });
    const before = await contribXp(u.id);
    const first = await p.contribution.findFirstOrThrow({ where: { memberDiscordId: u.discordId }, orderBy: { contributedAt: 'asc' } });
    const r = await cancelContribution(p, {
      actor: ACTOR,
      contributionId: first.id,
      expectedVersion: first.version,
      reason: 'Saisie en double',
      now: NOW,
    });
    expect(r.ok).toBe(true);
    await reconcileUser(p, u.id, { now: NOW, force: true });
    expect(await contribXp(u.id)).toBe(before);
  });
});

describe('récompenses manquées : absence prolongée', () => {
  const DAY = 86_400_000;
  const settings = async (countingFrom: Date) => {
    await p.progressionSettings.upsert({
      where: { id: 1 },
      create: { id: 1, enabled: true, countingFrom },
      update: { enabled: true, countingFrom },
    });
    await pg.ensureSystemChallenges(p);
  };
  const weeklyRewards = async (userId: string) => {
    const ch = await p.challenge.findUniqueOrThrow({ where: { key: 'w-academy' } });
    return p.xpEvent.count({ where: { userId, ruleKey: 'challenge.reward', kind: 'AWARD', sourceRef: { startsWith: `${ch.id}:` } } });
  };
  async function member(label: string, agos: number[]) {
    const u = await p.user.create({
      data: { discordId: `${label.length}55555555555555${label.length}`.slice(0, 18).padEnd(18, '1'), username: label, inGuild: true },
    });
    for (const [i, ago] of agos.entries()) {
      const slug = `${label}-m${i}`;
      await p.academyModule.create({ data: { slug, trackId: 'recrue', title: slug } });
      await p.academyProgress.create({ data: { userId: u.id, moduleSlug: slug, completedAt: new Date(NOW.getTime() - ago * DAY) } });
    }
    return u;
  }

  it.each([7, 30, 90])(
    'un membre absent depuis %i jours retrouve le défi hebdomadaire de sa dernière activité, une seule fois',
    async (ago) => {
      await settings(new Date(NOW.getTime() - 400 * DAY));
      const u = await member('abs', [ago]);
      await reconcileUser(p, u.id, { now: NOW, force: true });
      const first = await weeklyRewards(u.id);
      expect(first).toBe(1);
      await reconcileUser(p, u.id, { now: NOW, force: true });
      expect(await weeklyRewards(u.id)).toBe(first);
    },
  );

  it('plusieurs semaines manquées sont toutes reconstituées', async () => {
    await settings(new Date(NOW.getTime() - 400 * DAY));
    const u = await member('multi', [10, 17, 24, 45, 90]);
    await reconcileUser(p, u.id, { now: NOW, force: true });
    expect(await weeklyRewards(u.id)).toBe(5);
  });

  it('rien d’antérieur au début du comptage n’est jamais rattrapé', async () => {
    await settings(new Date(NOW.getTime() - 20 * DAY));
    const u = await member('borne', [10, 60]);
    await reconcileUser(p, u.id, { now: NOW, force: true });
    expect(await weeklyRewards(u.id)).toBe(1);
  });
});
