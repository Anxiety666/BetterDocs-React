import { beforeEach, describe, expect, it } from 'vitest';
import { cancelContribution, progression as pg, recordContribution, reconcileUser } from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';

const p = testPrisma();
const DAY = 86_400_000;
const NOW = new Date();
const ADMIN = { discordId: '223456789012345678', name: 'Admin' };
const CAP = { discordId: '323456789012345678', username: 'Capitaine' };
let seq = 0;

async function mkUser(label: string, visibility: 'PRIVATE' | 'CLAN' = 'CLAN') {
  seq++;
  const u = await p.user.create({ data: { discordId: `${seq}${'0'.repeat(16)}1`.slice(0, 18), username: label, inGuild: true } });
  await p.progressionProfile.upsert({ where: { userId: u.id }, create: { userId: u.id, visibility }, update: { visibility } });
  return u;
}
async function enable(extra: Record<string, unknown> = {}) {
  const data = { enabled: true, rankingsEnabled: true, seasonsEnabled: true, countingFrom: new Date(NOW.getTime() - 400 * DAY), ...extra };
  await p.progressionSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
}
async function contribute(discordId: string, amount: string, ago = 0) {
  const r = await recordContribution(p, {
    actor: CAP,
    memberDiscordId: discordId,
    kind: 'CONTRIBUTION',
    input: { amount, contributedAt: new Date(NOW.getTime() - ago - 3600_000), comment: null },
    idempotencyKey: `k${Math.random().toString(36).slice(2)}${Date.now()}x`.padEnd(20, '0'),
    now: NOW,
  });
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.contribution;
}
async function addModule(slug: string) {
  await p.academyModule.create({ data: { slug, trackId: 'recrue', title: slug } });
}
const xp = async (userId: string) => (await p.xpEvent.aggregate({ where: { userId }, _sum: { points: true } }))._sum.points ?? 0;
const viewerOf = (u: { id: string }, canFinance = false) => ({ userId: u.id, canFinance });

beforeEach(async () => {
  await resetDb();
  seq = 0;
});

describe('expérience financière : la richesse ne donne aucun avantage', () => {
  it('le montant n’influence jamais l’expérience, seulement le nombre (avec plafond et rendement décroissant)', async () => {
    await enable();
    const rich = await mkUser('riche');
    const poor = await mkUser('modeste');
    for (let i = 0; i < 12; i++) {
      await contribute(rich.discordId, '900000000000');
      await contribute(poor.discordId, '1');
    }
    await reconcileUser(p, rich.id, { now: NOW });
    await reconcileUser(p, poor.id, { now: NOW });
    expect(await xp(rich.id)).toBe(await xp(poor.id));
    const contribXp = (await p.xpEvent.aggregate({ where: { userId: rich.id, ruleKey: 'contribution.validated' }, _sum: { points: true } }))
      ._sum.points!;
    expect(contribXp).toBeLessThanOrEqual(40);
  });

  it('une contribution annulée corrige l’expérience (écriture inverse, jamais d’effacement)', async () => {
    await enable();
    const u = await mkUser('a');
    const c = await contribute(u.discordId, '100');
    await reconcileUser(p, u.id, { now: NOW });
    expect(await xp(u.id)).toBeGreaterThan(0);
    const r = await cancelContribution(p, {
      actor: CAP,
      contributionId: c.id,
      expectedVersion: c.version,
      reason: 'Erreur de saisie',
      now: NOW,
    });
    expect(r.ok).toBe(true);
    await reconcileUser(p, u.id, { now: NOW });
    expect(await xp(u.id)).toBe(0);
    expect(await p.xpEvent.count({ where: { userId: u.id, kind: 'REVERSAL' } })).toBeGreaterThan(0);
    await reconcileUser(p, u.id, { now: NOW });
    expect(await xp(u.id)).toBe(0);
  });
});

describe('confidentialité : classements, fiches, trophées', () => {
  it('le classement exclut les membres privés et toute expérience financière', async () => {
    await enable();
    await addModule('m1');
    const pub = await mkUser('public', 'CLAN');
    const priv = await mkUser('prive', 'PRIVATE');
    const onlyMoney = await mkUser('donateur', 'CLAN');
    for (const u of [pub, priv]) await p.academyProgress.create({ data: { userId: u.id, moduleSlug: 'm1', completedAt: NOW } });
    for (let i = 0; i < 6; i++) await contribute(onlyMoney.discordId, '500');
    for (const u of [pub, priv, onlyMoney]) await reconcileUser(p, u.id, { now: NOW });
    const b = await pg.getLeaderboard(p, viewerOf(pub), 'xp', NOW);
    expect(b.rows.map((r) => r.name)).toEqual(['public']);
    const b2 = await pg.getLeaderboard(p, viewerOf(pub, true), 'xp', NOW);
    expect(b2.rows.map((r) => r.name)).toEqual(['public']);
    expect(JSON.stringify(b2)).not.toMatch(/amount|montant/i);
  });

  it('classements désactivés par défaut', async () => {
    await enable({ rankingsEnabled: false });
    const u = await mkUser('x');
    expect((await pg.getLeaderboard(p, viewerOf(u), 'xp', NOW)).enabled).toBe(false);
  });

  it('la fiche d’un membre privé est invisible ; celle d’un membre « Clan » masque la finance sans droit financier', async () => {
    await enable();
    const a = await mkUser('a', 'CLAN');
    const b = await mkUser('b', 'PRIVATE');
    const viewer = await mkUser('v', 'CLAN');
    for (let i = 0; i < 8; i++) await contribute(a.discordId, '10');
    await reconcileUser(p, a.id, { now: NOW });
    await reconcileUser(p, b.id, { now: NOW });
    expect(await pg.getPlayerCard(p, viewerOf(viewer), b.id, NOW)).toBeNull();
    const card = await pg.getPlayerCard(p, viewerOf(viewer), a.id, NOW);
    expect(card).not.toBeNull();
    expect(JSON.stringify(card)).not.toMatch(/Bienfaiteur|contribution/i);
    expect(card!.xp).toBe(0);
    const full = await pg.getPlayerCard(p, viewerOf(viewer, true), a.id, NOW);
    expect(full!.xp).toBeGreaterThan(0);
  });

  it('le trophée financier est masqué sans droit financier et visible avec', async () => {
    await enable();
    const a = await mkUser('a');
    for (let i = 0; i < 3; i++) await contribute(a.discordId, '10');
    await reconcileUser(p, a.id, { now: NOW });
    const without = await pg.getTrophies(p, viewerOf(a, false), NOW);
    expect(JSON.stringify(without)).not.toMatch(/Bienfaiteur/);
    const withFin = await pg.getTrophies(p, viewerOf(a, true), NOW);
    expect(JSON.stringify(withFin)).toMatch(/Bienfaiteur/);
    const hist = await pg.getHistory(p, viewerOf(a, false));
    expect(JSON.stringify(hist)).not.toMatch(/ontribution/);
  });

  it('un accomplissement secret reste caché tant qu’il n’est pas débloqué et n’est jamais suggéré', async () => {
    await enable();
    const a = await mkUser('a');
    const t = await pg.getTrophies(p, viewerOf(a), NOW);
    const secrets = t.categories.flatMap((c) => c.items).filter((i) => i.secret);
    expect(secrets.length).toBeGreaterThan(0);
    for (const s of secrets) {
      expect(s.name).toBe('Accomplissement secret');
      expect(s.value).toBeNull();
    }
    const ov = await pg.getOverview(p, viewerOf(a), NOW);
    expect(ov.near.some((n) => /secret/i.test(n.key))).toBe(false);
  });
});

describe('titres et vitrine', () => {
  it('on ne peut équiper qu’un titre débloqué et exposer qu’un trophée obtenu', async () => {
    await enable();
    const a = await mkUser('a');
    await expect(pg.equipTitle(p, viewerOf(a), 'legende-du-clan')).rejects.toThrow();
    await pg.equipTitle(p, viewerOf(a), 'nouvelle-recrue');
    await expect(pg.setShowcase(p, viewerOf(a), ['presence'])).rejects.toThrow();
    await pg.setShowcase(p, viewerOf(a), []);
  });
  it('un niveau ne donne jamais de rôle Discord ni de permission', async () => {
    await enable();
    const a = await mkUser('a');
    await pg.manualAward(p, { userId: a.id, points: 900, reason: 'Test du niveau' }, ADMIN);
    const ov = await pg.getOverview(p, viewerOf(a), NOW);
    expect(ov.level.level).toBeGreaterThan(5);
    expect(await p.rolePermission.count()).toBe(0);
    expect((await p.user.findUniqueOrThrow({ where: { id: a.id } })).roleIds).toEqual([]);
  });
});

describe('administration : corrections et garde-fous', () => {
  it('l’attribution manuelle exige un motif et ne peut pas rendre le total négatif', async () => {
    await enable();
    const a = await mkUser('a');
    await expect(pg.manualAward(p, { userId: a.id, points: 50, reason: 'x' }, ADMIN)).rejects.toThrow(/motif/i);
    await expect(pg.manualAward(p, { userId: a.id, points: 5000, reason: 'Trop gros' }, ADMIN)).rejects.toThrow();
    await expect(pg.manualAward(p, { userId: a.id, points: -10, reason: 'Retrait invalide' }, ADMIN)).rejects.toThrow(/négative/);
    await pg.manualAward(p, { userId: a.id, points: 50, reason: 'Aide à une formation' }, ADMIN);
    expect(await xp(a.id)).toBeGreaterThanOrEqual(50);
    expect(await p.auditLog.count({ where: { action: 'progression.manual_award' } })).toBe(1);
  });

  it('annuler une attribution automatique la retire et empêche son recalcul', async () => {
    await enable();
    await addModule('m1');
    const a = await mkUser('a');
    await p.academyProgress.create({ data: { userId: a.id, moduleSlug: 'm1', completedAt: NOW } });
    await reconcileUser(p, a.id, { now: NOW });
    const ev = await p.xpEvent.findFirstOrThrow({ where: { userId: a.id, ruleKey: 'academy.module' } });
    await pg.reverseAward(p, ev.id, 'Module validé par erreur', ADMIN);
    await expect(pg.reverseAward(p, ev.id, 'Deuxième fois', ADMIN)).rejects.toThrow();
    await reconcileUser(p, a.id, { now: NOW });
    expect(await p.xpEvent.count({ where: { userId: a.id, ruleKey: 'academy.module', kind: 'AWARD' } })).toBe(1);
    expect((await p.xpEvent.aggregate({ where: { userId: a.id, ruleKey: 'academy.module' }, _sum: { points: true } }))._sum.points).toBe(0);
  });

  it('un changement de règle est audité et jamais rétroactif sur le registre existant', async () => {
    await enable();
    await addModule('m1');
    const a = await mkUser('a');
    await p.academyProgress.create({ data: { userId: a.id, moduleSlug: 'm1', completedAt: NOW } });
    await reconcileUser(p, a.id, { now: NOW });
    const before = await p.xpEvent.findFirstOrThrow({ where: { userId: a.id, ruleKey: 'academy.module' } });
    // Hausse importante : confirmation explicite exigée (anti-abus), puis enregistrement journalisé.
    await expect(pg.setRuleOverride(p, 'academy.module', { points: 80 }, ADMIN)).rejects.toMatchObject({ code: 'beneficiary_conflict' });
    await pg.setRuleOverride(p, 'academy.module', { points: 80 }, ADMIN, { acknowledgeBeneficiaries: true });
    await reconcileUser(p, a.id, { now: NOW });
    const after = await p.xpEvent.findMany({ where: { userId: a.id, ruleKey: 'academy.module' } });
    expect(after).toHaveLength(1);
    expect(after[0]!.points).toBe(before.points);
    expect(await p.auditLog.count({ where: { action: 'progression.rule_changed' } })).toBe(1);
    await expect(pg.setRuleOverride(p, 'trophy.award', { points: 5 }, ADMIN)).rejects.toThrow();
    await expect(pg.setRuleOverride(p, 'academy.module', { points: 99999 }, ADMIN)).rejects.toThrow();
  });
});

describe('revue de sécurité 13.3.1 : membres partis et podium des saisons', () => {
  it('un membre parti disparaît du classement', async () => {
    await enable();
    await addModule('mp');
    const a = await mkUser('present');
    const b = await mkUser('parti');
    for (const u of [a, b]) {
      await p.academyProgress.create({ data: { userId: u.id, moduleSlug: 'mp', completedAt: NOW } });
      await reconcileUser(p, u.id, { now: NOW });
    }
    await p.user.update({ where: { id: b.id }, data: { inGuild: false } });
    const board = await pg.getLeaderboard(p, { userId: a.id, canFinance: false }, 'xp', NOW);
    expect(board.rows.map((r: { name: string }) => r.name)).not.toContain('parti');
  });
  it('le podium d’une saison close n’expose pas l’expérience financière à qui n’a pas le droit', async () => {
    await enable();
    await addModule('mq');
    const a = await mkUser('academie');
    const b = await mkUser('riche');
    const s = await pg.createSeason(p, { name: 'Saison revue', startsAt: new Date(NOW.getTime() - DAY) }, ADMIN, NOW);
    await p.academyProgress.create({ data: { userId: a.id, moduleSlug: 'mq', completedAt: NOW } });
    await contribute(b.discordId, '1000');
    await reconcileUser(p, a.id, { now: NOW });
    await reconcileUser(p, b.id, { now: NOW });
    await pg.closeSeason(p, s.id, ADMIN, NOW);
    const pub = await pg.getSeasons(p, { userId: a.id, canFinance: false });
    const full = await pg.getSeasons(p, { userId: a.id, canFinance: true });
    const pubXp = Object.fromEntries(pub.seasons[0]!.podium.map((r: { name: string; xp: number }) => [r.name, r.xp]));
    const fullXp = Object.fromEntries(full.seasons[0]!.podium.map((r: { name: string; xp: number }) => [r.name, r.xp]));
    expect(pubXp.riche ?? 0).toBeLessThanOrEqual(fullXp.riche ?? 0);
    if (fullXp.riche) expect(pubXp.riche ?? 0).toBeLessThan(fullXp.riche);
  });
});

describe('anti-abus : règles et défis favorables à un administrateur', () => {
  const OTHER = { discordId: '423456789012345678', name: 'Autre admin' };
  it('un défi dont l’administrateur serait bénéficiaire demande confirmation ; il participe ensuite normalement', async () => {
    await enable();
    await addModule('ma');
    const adm = await p.user.create({ data: { discordId: ADMIN.discordId, username: 'admin', inGuild: true } });
    await p.progressionProfile.upsert({ where: { userId: adm.id }, create: { userId: adm.id, visibility: 'CLAN' }, update: {} });
    const other = await mkUser('autre');
    for (const u of [adm, other]) {
      await p.academyProgress.create({ data: { userId: u.id, moduleSlug: 'ma', completedAt: NOW } });
    }
    const input = { title: 'Défi Académie', period: 'WEEKLY' as const, metric: 'academy_modules' as const, target: 1, rewardXp: 40 };
    const preview = await pg.previewChallengeBeneficiaries(p, input, ADMIN, NOW);
    expect(preview.count).toBe(2);
    expect(preview.actorIncluded).toBe(true);
    expect(preview.members).toContain('admin');
    // Sans confirmation : refus 409 et rien d'écrit ; un AUTRE administrateur (non bénéficiaire) n'est pas gêné.
    await expect(pg.saveChallenge(p, null, input, ADMIN, { now: NOW })).rejects.toMatchObject({
      code: 'beneficiary_conflict',
      status: 409,
    });
    expect(await p.challenge.count({ where: { title: 'Défi Académie' } })).toBe(0);
    await pg.saveChallenge(p, null, { ...input, title: 'Défi Académie bis' }, OTHER, { now: NOW });
    // Confirmé : enregistré, journalisé (actorIncluded), signalé par la détection d'abus (jamais bloqué).
    await pg.saveChallenge(p, null, input, ADMIN, { acknowledgeBeneficiaries: true, now: NOW });
    const log = await p.auditLog.findFirstOrThrow({ where: { action: 'progression.challenge_created', actorDiscordId: ADMIN.discordId } });
    expect(log.details).toMatchObject({ actorIncluded: true, acknowledged: true });
    const flags = await pg.detectAbuse(p, NOW, { canFinance: true });
    expect(flags.some((f) => f.code === 'self_benefit')).toBe(true);
    // L'administrateur gagne sa récompense comme tout le monde.
    await reconcileUser(p, adm.id, { now: NOW });
    expect(await p.xpEvent.count({ where: { userId: adm.id, ruleKey: 'challenge.reward' } })).toBeGreaterThan(0);
  });
  it('les noms ne sont jamais montrés pour une mesure financière', async () => {
    await enable();
    const rich = await mkUser('contributeur');
    await contribute(rich.discordId, '1000');
    const preview = await pg.previewChallengeBeneficiaries(
      p,
      { title: 'Défi finances', period: 'WEEKLY', metric: 'contributions_validated', target: 1, rewardXp: 10 },
      ADMIN,
      NOW,
    );
    expect(preview.financial).toBe(true);
    expect(preview.members).toEqual([]);
  });
});

describe('saisons', () => {
  it('une saison se crée et se clôture à la main ; les trophées et l’expérience permanente restent', async () => {
    await enable();
    await addModule('m1');
    const a = await mkUser('a');
    const s = await pg.createSeason(p, { name: 'Saison 1', startsAt: new Date(NOW.getTime() - DAY) }, ADMIN, NOW);
    await expect(pg.createSeason(p, { name: 'Saison 2' }, ADMIN, NOW)).rejects.toThrow(/en cours/);
    await p.academyProgress.create({ data: { userId: a.id, moduleSlug: 'm1', completedAt: NOW } });
    await reconcileUser(p, a.id, { now: NOW });
    const total = await xp(a.id);
    const trophies = await p.trophyAward.count({ where: { userId: a.id } });
    const closed = await pg.closeSeason(p, s.id, ADMIN, NOW);
    expect(closed.participants).toBe(1);
    expect(await xp(a.id)).toBe(total);
    expect(await p.trophyAward.count({ where: { userId: a.id } })).toBe(trophies);
    await expect(pg.closeSeason(p, s.id, ADMIN, NOW)).rejects.toThrow();
    const res = await p.seasonResult.findFirstOrThrow({ where: { seasonId: s.id } });
    expect(res.rank).toBe(1);
    expect(await p.gameSession.count({ where: { status: 'ACTIVE' } })).toBe(1);
  });
});

describe('reprise historique', () => {
  it('simulation sans écriture, application idempotente, annulation compensée', async () => {
    await enable({ countingFrom: new Date(NOW.getTime() - 5 * DAY) });
    await addModule('m1');
    await addModule('m2');
    const a = await mkUser('a');
    await p.academyProgress.create({ data: { userId: a.id, moduleSlug: 'm1', completedAt: new Date(NOW.getTime() - 2 * DAY) } });
    await p.academyProgress.create({ data: { userId: a.id, moduleSlug: 'm2', completedAt: new Date(NOW.getTime() - 40 * DAY) } });
    await reconcileUser(p, a.id, { now: NOW });
    const base = await xp(a.id);
    const from = new Date(NOW.getTime() - 100 * DAY);
    const prev = await pg.previewHistory(p, from, NOW);
    expect(prev.changed).toBe(1);
    expect(await xp(a.id)).toBe(base);
    expect((await pg.previewHistory(p, from, NOW)).xpTotal).toBe(prev.xpTotal);
    await expect(pg.applyHistory(p, from, ADMIN, 'a'.repeat(64), NOW)).rejects.toMatchObject({ status: 409 });
    const applied = await pg.applyHistory(p, from, ADMIN, prev.fingerprint, NOW);
    const after = await xp(a.id);
    expect(after).toBeGreaterThan(base);
    await reconcileUser(p, a.id, { now: NOW });
    expect(await xp(a.id)).toBe(after);
    await expect(pg.applyHistory(p, from, ADMIN, prev.fingerprint, NOW)).rejects.toThrow();
    await pg.revertHistory(p, applied.batchId, ADMIN, NOW);
    expect(await xp(a.id)).toBe(base);
    await expect(pg.revertHistory(p, applied.batchId, ADMIN, NOW)).rejects.toThrow();
    expect(await p.progressionNotice.count()).toBe(0);
  });
});

describe('objectifs collectifs', () => {
  it('un objectif financier ne compte que des nombres, est masqué sans droit financier et ne touche jamais à la banque', async () => {
    await enable();
    const a = await mkUser('a');
    const before = await p.treasuryEntry.count();
    const g = await pg.createGoalFromSuggestion(p, 'contrib-30', ADMIN, new Date(NOW.getTime() - DAY));
    // Phase 13.3.1 : un seul jour de contribution compte par membre et par jour (anti-fractionnement) → 3 membres = 3.
    const b = await mkUser('b');
    const c = await mkUser('c');
    for (const m of [a, b, c]) await contribute(m.discordId, '12345678901');
    const none = await pg.getClanOverview(p, { canFinance: false }, NOW);
    expect(none.goals.some((x) => x.id === g.id)).toBe(false);
    const fin = await pg.getClanOverview(p, { canFinance: true }, NOW);
    expect(fin.goals.find((x) => x.id === g.id)?.value).toBe(3);
    expect(await p.treasuryEntry.count()).toBe(before);
  });
  it('évaluation concurrente : un objectif atteint est marqué une seule fois', async () => {
    await enable();
    const g = await p.collectiveGoal.create({
      data: { title: 'Un', metric: 'clan_academy_modules', target: 1, startsAt: new Date(NOW.getTime() - DAY) },
    });
    await addModule('m1');
    const a = await mkUser('a');
    await p.academyProgress.create({ data: { userId: a.id, moduleSlug: 'm1', completedAt: NOW } });
    const r = await Promise.all([pg.evaluateGoals(p, NOW), pg.evaluateGoals(p, NOW), pg.evaluateGoals(p, NOW)]);
    expect(r.flat()).toEqual([g.id]);
    expect((await p.collectiveGoal.findUniqueOrThrow({ where: { id: g.id } })).finalValue).toBe(1);
  });
});

describe('RGPD et droits PostgreSQL', () => {
  it('l’effacement d’un membre supprime toute sa progression', async () => {
    await enable();
    await addModule('m1');
    const a = await mkUser('a');
    await p.academyProgress.create({ data: { userId: a.id, moduleSlug: 'm1', completedAt: NOW } });
    await reconcileUser(p, a.id, { now: NOW });
    expect(await p.xpEvent.count({ where: { userId: a.id } })).toBeGreaterThan(0);
    await p.$queryRawUnsafe(`SELECT public.robrun_privacy_anonymize('${a.discordId}', false)`);
    expect(await p.xpEvent.count({ where: { userId: a.id } })).toBe(0);
    expect(await p.trophyAward.count({ where: { userId: a.id } })).toBe(0);
    expect(await p.progressionProfile.count({ where: { userId: a.id } })).toBe(0);
  });
  it('le registre refuse toute modification directe', async () => {
    await enable();
    const a = await mkUser('a');
    await pg.manualAward(p, { userId: a.id, points: 20, reason: 'Test registre' }, ADMIN);
    await expect(p.$executeRawUnsafe(`UPDATE "XpEvent" SET "points" = 9999`)).rejects.toThrow();
    await expect(p.$executeRawUnsafe(`DELETE FROM "XpEvent"`)).rejects.toThrow();
    await expect(p.$executeRawUnsafe(`DELETE FROM "TrophyAward"`)).resolves.toBeDefined();
  });
});
