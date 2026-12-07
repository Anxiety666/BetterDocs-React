import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_TREASURY_CATEGORIES,
  cancelContribution,
  cancelTreasuryEntry,
  computeBalance,
  correctContribution,
  correctTreasuryEntry,
  createCategory,
  getTreasurySummary,
  initializeTreasury,
  listCategories,
  listReconciliations,
  listTreasuryLedger,
  previewReconciliation,
  reconcileTreasury,
  recordTreasuryEntry,
  resolvePeriod,
  updateCategory,
} from '@robrun/core';
import { testPrisma } from '../../../test-support/db';
import {
  CAP_ACTOR,
  DAY,
  FOUNDER,
  ago,
  contrib,
  entry,
  initCaisse,
  newKey,
  oracleBalance,
  person,
  setupTreasury,
  type Ctx,
} from './phase5-helpers';

/**
 * PHASE 5 — cœur de la trésorerie : calcul exact, synchronisation avec les contributions, absence de double comptage,
 * corrections/annulations, initialisation avec historique, rapprochement, simultanéité, garanties de la base.
 * PostgreSQL réel (migrations réelles) ; aucun Discord n'intervient ici.
 */
let c: Ctx;
let alice: { id: string; name: string };
const db = () => c.env.deps.prisma;
const now = () => c.env.deps.now();
const balance = async () => (await computeBalance(db()))?.balance ?? null;
const allTime = () => {
  const p = resolvePeriod({ kind: 'all', now: now() });
  if (!p.ok) throw new Error('période');
  return p.period;
};
const summary = () => getTreasurySummary(db(), { period: allTime(), now: now() });

beforeEach(async () => {
  c = await setupTreasury();
  alice = await person(c, 'alice', []);
});

describe('caisse non initialisée', () => {
  it('aucun solde n’est inventé : null, et aucune opération collective n’est acceptée', async () => {
    expect(await balance()).toBeNull();
    const s = await summary();
    expect(s).toMatchObject({ initialized: false, balance: null, initialization: null, series: [] });
    const r = await recordTreasuryEntry(db(), {
      actor: CAP_ACTOR,
      kind: 'INCOME',
      categoryId: 'tcat-recettes',
      input: { amount: '100', occurredAt: ago(c, 1000) },
      idempotencyKey: newKey(),
      now: now(),
    });
    expect(r).toEqual({ ok: false, code: 'not_initialized' });
    expect(await testPrisma().treasuryEntry.count()).toBe(0);
    expect(await previewReconciliation(db(), { declared: '10' })).toEqual({ ok: false, code: 'not_initialized' });
  });
});

describe('calcul exact du solde', () => {
  it('solde = déclaré + rapporté − dépensé pour les joueurs + recettes − dépenses collectives, comparé à un oracle SQL indépendant', async () => {
    await initCaisse(c, '1000000', ago(c, 10 * DAY));
    await contrib(c, alice.id, 'CONTRIBUTION', '250000', ago(c, 5 * DAY));
    await contrib(c, alice.id, 'EXPENSE', '40000', ago(c, 4 * DAY));
    await entry(c, 'INCOME', '70000', ago(c, 3 * DAY));
    await entry(c, 'EXPENSE', '125000', ago(c, 2 * DAY));
    expect(await balance()).toBe(1_000_000n + 250_000n - 40_000n + 70_000n - 125_000n);
    expect(await balance()).toBe(await oracleBalance());
    const s = await summary();
    expect(s.balance).toBe('1155000');
    expect(s.totals).toMatchObject({ income: '320000', expense: '165000', net: '155000', incomeCount: 2, expenseCount: 2 });
    expect(s.breakdown.playerContributions).toEqual({ amount: '250000', count: 1 });
    expect(s.breakdown.playerExpenses).toEqual({ amount: '40000', count: 1 });
    expect(s.breakdown.collectiveIncome).toEqual({ amount: '70000', count: 1 });
    expect(s.breakdown.collectiveExpense).toEqual({ amount: '125000', count: 1 });
    // Identité comptable : ouverture + variation = clôture.
    expect(BigInt(s.openingBalance!) + BigInt(s.totals.net)).toBe(BigInt(s.closingBalance!));
  });

  it('exact au-delà de 2^53 : aucun flottant n’intervient (montants de 16 chiffres cumulés)', async () => {
    await initCaisse(c, '900719925474099300', ago(c, 10 * DAY)); // > Number.MAX_SAFE_INTEGER
    await contrib(c, alice.id, 'CONTRIBUTION', '999999999999999', ago(c, 3 * DAY));
    await entry(c, 'EXPENSE', '1', ago(c, 2 * DAY));
    const expected = 900_719_925_474_099_300n + 999_999_999_999_999n - 1n;
    expect(await balance()).toBe(expected);
    expect((await summary()).balance).toBe(expected.toString());
    expect(await oracleBalance()).toBe(expected);
  });

  it('le solde peut être négatif (dépenses supérieures aux fonds déclarés) sans erreur ni arrondi', async () => {
    await initCaisse(c, '100', ago(c, 5 * DAY));
    await entry(c, 'EXPENSE', '250', ago(c, 1 * DAY));
    expect(await balance()).toBe(-150n);
    expect((await summary()).balance).toBe('-150');
  });

  it('une période n’altère pas le solde actuel ; ouverture et clôture sont cohérentes', async () => {
    await initCaisse(c, '1000', ago(c, 30 * DAY));
    await entry(c, 'INCOME', '500', ago(c, 20 * DAY));
    const week = resolvePeriod({ kind: 'week', now: now() });
    if (!week.ok) throw new Error('période');
    // Dépense datée au milieu de la semaine courante (indépendant du jour d'exécution : « il y a 2 jours » sortait de la semaine le lundi/mardi).
    const mid = new Date((week.period.from!.getTime() + now().getTime()) / 2);
    await entry(c, 'EXPENSE', '200', mid);
    const s = await getTreasurySummary(db(), { period: week.period, now: now() });
    expect(s.balance).toBe('1300'); // solde ACTUEL, indépendant du filtre
    expect(s.totals.expense).toBe('200');
    expect(s.totals.income).toBe('0');
    expect(BigInt(s.openingBalance!) + BigInt(s.totals.net)).toBe(BigInt(s.closingBalance!));
  });
});

describe('initialisation avec historique : jamais de double comptage', () => {
  it('les contributions et opérations antérieures à la date d’initialisation ne sont PAS comptées, mais restent visibles', async () => {
    // Historique saisi AVANT l'initialisation (contribution) ou saisi après mais DATÉ avant (opération collective : la caisse doit être initialisée pour en écrire).
    const beforeContrib = await contrib(c, alice.id, 'CONTRIBUTION', '777000', ago(c, 20 * DAY));
    await initCaisse(c, '5000', ago(c, 10 * DAY)); // le montant déclaré contient déjà tout ce qui précède
    const beforeEntry = await entry(c, 'EXPENSE', '111000', ago(c, 19 * DAY));
    await contrib(c, alice.id, 'CONTRIBUTION', '300', ago(c, 5 * DAY));
    expect(await balance()).toBe(5300n);
    expect(await balance()).toBe(await oracleBalance());
    const s = await summary();
    expect(s.excludedBeforeInitialization).toEqual({ contributions: 1, entries: 1 });
    expect(s.totals.income).toBe('300');

    const page = await listTreasuryLedger(db(), {
      period: allTime(),
      source: 'all',
      status: 'all',
      page: 1,
      pageSize: 50,
      viewer: { members: true, details: true },
    });
    const byRef = new Map(page.lines.map((l) => [l.refId, l]));
    expect(byRef.get(beforeContrib.id)).toMatchObject({ counted: false, status: 'ACTIVE' });
    expect(byRef.get(beforeEntry.id)).toMatchObject({ counted: false });
    expect(page.lines.filter((l) => l.counted)).toHaveLength(1);
  });

  it('la date d’initialisation elle-même est comptée (borne incluse) ; une milliseconde avant ne l’est pas', async () => {
    const at = ago(c, 10 * DAY);
    await initCaisse(c, '1000', at);
    await contrib(c, alice.id, 'CONTRIBUTION', '10', at);
    await contrib(c, alice.id, 'CONTRIBUTION', '1000000', new Date(at.getTime() - 1));
    expect(await balance()).toBe(1010n);
  });

  it('corriger la date d’une contribution d’avant à après l’initialisation (et inversement) met le solde à jour', async () => {
    const at = ago(c, 10 * DAY);
    await initCaisse(c, '1000', at);
    const k = await contrib(c, alice.id, 'CONTRIBUTION', '400', ago(c, 15 * DAY));
    expect(await balance()).toBe(1000n);
    const moved = await correctContribution(db(), {
      actor: CAP_ACTOR,
      contributionId: k.id,
      expectedVersion: k.version,
      reason: 'date erronée, c’était après',
      now: now(),
      changes: { contributedAt: ago(c, 2 * DAY) },
    });
    expect(moved.ok).toBe(true);
    expect(await balance()).toBe(1400n);
    const back = await correctContribution(db(), {
      actor: CAP_ACTOR,
      contributionId: k.id,
      expectedVersion: k.version + 1,
      reason: 'finalement avant l’initialisation',
      now: now(),
      changes: { contributedAt: ago(c, 12 * DAY) },
    });
    expect(back.ok).toBe(true);
    expect(await balance()).toBe(1000n);
    expect(await balance()).toBe(await oracleBalance());
  });

  it('une nouvelle initialisation remplace la précédente pour le calcul, sans effacer l’ancienne (ajout seul, audité)', async () => {
    await initCaisse(c, '1000', ago(c, 10 * DAY));
    await contrib(c, alice.id, 'CONTRIBUTION', '500', ago(c, 6 * DAY));
    expect(await balance()).toBe(1500n);
    await initCaisse(c, '9000', ago(c, 3 * DAY)); // l'opération de -6 j est désormais antérieure : déjà dans les 9000
    expect(await balance()).toBe(9000n);
    expect(await testPrisma().treasuryInitialization.count()).toBe(2);
    expect(await testPrisma().auditLog.count({ where: { action: 'treasury.reinitialized' } })).toBe(1);
    expect(await balance()).toBe(await oracleBalance());
  });

  it('une initialisation rejouée (même clé) n’en crée pas une seconde ; une clé réutilisée avec d’autres données est refusée', async () => {
    const key = newKey();
    const p = { actor: FOUNDER, amount: '100', effectiveAt: ago(c, DAY), note: 'montant lu en jeu', idempotencyKey: key, now: now() };
    const a = await initializeTreasury(db(), p);
    const b = await initializeTreasury(db(), p);
    expect(a.ok && b.ok && b.duplicate).toBe(true);
    expect(await testPrisma().treasuryInitialization.count()).toBe(1);
    expect(await initializeTreasury(db(), { ...p, amount: '101' })).toEqual({ ok: false, code: 'key_conflict' });
  });

  it('refuse un montant négatif, décimal, non numérique, ou une date future', async () => {
    for (const amount of ['-5', '1.5', '1e3', 'abc', '']) {
      const r = await initializeTreasury(db(), {
        actor: FOUNDER,
        amount,
        effectiveAt: ago(c, DAY),
        note: 'note valable',
        idempotencyKey: newKey(),
        now: now(),
      });
      expect(r.ok, amount).toBe(false);
    }
    const future = await initializeTreasury(db(), {
      actor: FOUNDER,
      amount: '1',
      effectiveAt: new Date(now().getTime() + 3600_000),
      note: 'note valable',
      idempotencyKey: newKey(),
      now: now(),
    });
    expect(future.ok).toBe(false);
    expect(await testPrisma().treasuryInitialization.count()).toBe(0);
  });
});

describe('synchronisation avec les contributions (aucune copie, aucun double comptage)', () => {
  beforeEach(async () => {
    await initCaisse(c, '10000', ago(c, 30 * DAY));
  });

  it('un joueur rapporte de l’argent : la trésorerie augmente, SANS créer d’opération collective', async () => {
    await contrib(c, alice.id, 'CONTRIBUTION', '2500', ago(c, DAY));
    expect(await balance()).toBe(12500n);
    expect(await testPrisma().treasuryEntry.count()).toBe(0); // rien n'est copié : la contribution est la source unique
  });

  it('de l’argent est donné à un joueur depuis la caisse (dépense individuelle) : la trésorerie diminue', async () => {
    await contrib(c, alice.id, 'EXPENSE', '4000', ago(c, DAY));
    expect(await balance()).toBe(6000n);
    expect(await testPrisma().treasuryEntry.count()).toBe(0);
  });

  it('une correction de contribution met le solde à jour ; une annulation le rétablit ; la ligne reste dans l’historique', async () => {
    const k = await contrib(c, alice.id, 'CONTRIBUTION', '2500', ago(c, DAY));
    const fixed = await correctContribution(db(), {
      actor: CAP_ACTOR,
      contributionId: k.id,
      expectedVersion: k.version,
      reason: 'montant mal saisi',
      now: now(),
      changes: { amount: '3000' },
    });
    expect(fixed.ok).toBe(true);
    expect(await balance()).toBe(13000n);
    const cancelled = await cancelContribution(db(), {
      actor: CAP_ACTOR,
      contributionId: k.id,
      expectedVersion: k.version + 1,
      reason: 'doublon avéré',
      now: now(),
    });
    expect(cancelled.ok).toBe(true);
    expect(await balance()).toBe(10000n);
    expect(await balance()).toBe(await oracleBalance());
    const lines = await listTreasuryLedger(db(), {
      period: allTime(),
      source: 'contributions',
      status: 'all',
      page: 1,
      pageSize: 10,
      viewer: { members: true, details: true },
    });
    expect(lines.lines).toHaveLength(1);
    expect(lines.lines[0]).toMatchObject({ status: 'CANCELLED', counted: false });
  });

  it('une même contribution n’apparaît qu’UNE fois dans le bilan, quel que soit le nombre de lectures', async () => {
    await contrib(c, alice.id, 'CONTRIBUTION', '999', ago(c, DAY));
    for (let i = 0; i < 3; i++) {
      const s = await summary();
      expect(s.breakdown.playerContributions).toEqual({ amount: '999', count: 1 });
      expect(s.totals.income).toBe('999');
      expect(s.balance).toBe('10999');
    }
  });

  it('une contribution rejouée (même clé) ne fait pas doubler la trésorerie', async () => {
    const { recordContribution } = await import('@robrun/core');
    const key = newKey();
    const when = ago(c, DAY);
    const mk = () =>
      recordContribution(db(), {
        actor: CAP_ACTOR,
        memberDiscordId: alice.id,
        kind: 'CONTRIBUTION',
        input: { amount: '600', contributedAt: when, comment: null },
        idempotencyKey: key,
        now: now(),
      });
    await Promise.all([mk(), mk(), mk()]);
    expect(await balance()).toBe(10600n);
  });
});

describe('opérations collectives : enregistrement, correction, annulation', () => {
  beforeEach(async () => {
    await initCaisse(c, '10000', ago(c, 30 * DAY));
  });

  it('une dépense collective diminue le solde, une recette l’augmente ; attribuées à leur auteur, journalisées sans montant', async () => {
    const out = await entry(c, 'EXPENSE', '3000', ago(c, DAY), 'tcat-munitions');
    const inn = await entry(c, 'INCOME', '1000', ago(c, DAY), 'tcat-recettes');
    expect(await balance()).toBe(8000n);
    expect(out).toMatchObject({ recordedBy: 'capitaine', categoryName: 'Munitions', source: 'site', status: 'ACTIVE' });
    expect(inn.categoryName).toBe('Recettes collectives');
    const logs = await testPrisma().auditLog.findMany({ where: { action: 'treasury.entry_created' } });
    expect(logs).toHaveLength(2);
    for (const l of logs) expect(JSON.stringify(l.details)).not.toMatch(/3000|1000/);
  });

  it('indépendantes des finances individuelles : aucune contribution n’est créée ni modifiée', async () => {
    await entry(c, 'EXPENSE', '3000', ago(c, DAY));
    expect(await testPrisma().contribution.count()).toBe(0);
  });

  it('correction : montant, date, commentaire, catégorie ; l’original est conservé ; le solde suit', async () => {
    const e = await entry(c, 'EXPENSE', '3000', ago(c, DAY), 'tcat-armes');
    const r = await correctTreasuryEntry(db(), {
      actor: CAP_ACTOR,
      entryId: e.id,
      expectedVersion: e.version,
      reason: 'facture rectifiée',
      now: now(),
      changes: { amount: '2000', categoryId: 'tcat-munitions', comment: 'facture 12' },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.entry).toMatchObject({
      amount: '2000',
      originalAmount: '3000',
      categoryName: 'Munitions',
      comment: 'facture 12',
      version: e.version + 1,
    });
    expect(r.entry.revisions).toHaveLength(1);
    expect(r.entry.revisions[0]).toMatchObject({
      kind: 'CORRECTED',
      previousAmount: '3000',
      newAmount: '2000',
      reason: 'facture rectifiée',
    });
    expect(await balance()).toBe(8000n);
    expect(await balance()).toBe(await oracleBalance());
  });

  it('correction sans motif, ou sans changement réel : refusée', async () => {
    const e = await entry(c, 'EXPENSE', '3000', ago(c, DAY));
    const noReason = await correctTreasuryEntry(db(), {
      actor: CAP_ACTOR,
      entryId: e.id,
      expectedVersion: e.version,
      reason: '  ',
      now: now(),
      changes: { amount: '1' },
    });
    expect(noReason).toMatchObject({ ok: false, code: 'invalid' });
    const noChange = await correctTreasuryEntry(db(), {
      actor: CAP_ACTOR,
      entryId: e.id,
      expectedVersion: e.version,
      reason: 'rien ne change',
      now: now(),
      changes: {},
    });
    expect(noChange.ok).toBe(false);
    expect(await balance()).toBe(7000n);
  });

  it('annulation : le montant n’est plus compté, la ligne reste, définitive (plus de correction possible)', async () => {
    const e = await entry(c, 'EXPENSE', '3000', ago(c, DAY));
    const r = await cancelTreasuryEntry(db(), {
      actor: CAP_ACTOR,
      entryId: e.id,
      expectedVersion: e.version,
      reason: 'saisie en double',
      now: now(),
    });
    expect(r.ok).toBe(true);
    expect(await balance()).toBe(10000n);
    expect(await testPrisma().treasuryEntry.count()).toBe(1);
    const again = await correctTreasuryEntry(db(), {
      actor: CAP_ACTOR,
      entryId: e.id,
      expectedVersion: e.version + 1,
      reason: 'on essaie quand même',
      now: now(),
      changes: { amount: '5' },
    });
    expect(again).toEqual({ ok: false, code: 'cancelled' });
    const twice = await cancelTreasuryEntry(db(), {
      actor: CAP_ACTOR,
      entryId: e.id,
      expectedVersion: e.version + 1,
      reason: 'encore une fois',
      now: now(),
    });
    expect(twice).toEqual({ ok: false, code: 'cancelled' });
  });

  it('version périmée : conflit, rien n’est modifié', async () => {
    const e = await entry(c, 'EXPENSE', '3000', ago(c, DAY));
    const r = await correctTreasuryEntry(db(), {
      actor: CAP_ACTOR,
      entryId: e.id,
      expectedVersion: e.version + 5,
      reason: 'version périmée',
      now: now(),
      changes: { amount: '1' },
    });
    expect(r).toMatchObject({ ok: false, code: 'conflict' });
    expect(await balance()).toBe(7000n);
  });

  it('catégories : sens imposé, catégorie inactive refusée, sens non modifiable en correction', async () => {
    const wrong = await recordTreasuryEntry(db(), {
      actor: CAP_ACTOR,
      kind: 'EXPENSE',
      categoryId: 'tcat-recettes',
      input: { amount: '5', occurredAt: ago(c, DAY) },
      idempotencyKey: newKey(),
      now: now(),
    });
    expect(wrong).toEqual({ ok: false, code: 'category_invalid' });
    const off = await updateCategory(db(), { actor: FOUNDER, id: 'tcat-armes', active: false, now: now() });
    expect(off.ok).toBe(true);
    const inactive = await recordTreasuryEntry(db(), {
      actor: CAP_ACTOR,
      kind: 'EXPENSE',
      categoryId: 'tcat-armes',
      input: { amount: '5', occurredAt: ago(c, DAY) },
      idempotencyKey: newKey(),
      now: now(),
    });
    expect(inactive).toEqual({ ok: false, code: 'category_invalid' });
    const e = await entry(c, 'EXPENSE', '10', ago(c, DAY), 'tcat-munitions');
    const swap = await correctTreasuryEntry(db(), {
      actor: CAP_ACTOR,
      entryId: e.id,
      expectedVersion: e.version,
      reason: 'mauvais sens',
      now: now(),
      changes: { categoryId: 'tcat-recettes' },
    });
    expect(swap).toEqual({ ok: false, code: 'category_invalid' });
  });

  it('catégories personnalisables : création, doublon (insensible à la casse et aux accents), désactivation sans suppression', async () => {
    const made = await createCategory(db(), { actor: FOUNDER, name: 'Drones', direction: 'OUT', now: now() });
    expect(made.ok).toBe(true);
    const dup = await createCategory(db(), { actor: FOUNDER, name: 'dRoNes ', direction: 'OUT', now: now() });
    expect(dup).toMatchObject({ ok: false, code: 'duplicate' });
    const accent = await createCategory(db(), { actor: FOUNDER, name: 'Équipements', direction: 'OUT', now: now() });
    expect(accent).toMatchObject({ ok: false, code: 'duplicate' }); // « Équipements » existe déjà par défaut
    const sameNameOtherDirection = await createCategory(db(), { actor: FOUNDER, name: 'Drones', direction: 'IN', now: now() });
    expect(sameNameOtherDirection.ok).toBe(true);
    expect((await listCategories(db())).map((x) => x.name)).toContain('Drones');
  });

  it('idempotence : rejouer la même demande ne crée rien ; la même clé avec d’autres données est refusée', async () => {
    const key = newKey();
    const when = ago(c, DAY);
    const p = {
      actor: CAP_ACTOR,
      kind: 'EXPENSE' as const,
      categoryId: 'tcat-armes',
      input: { amount: '100', occurredAt: when },
      idempotencyKey: key,
      now: now(),
    };
    const a = await recordTreasuryEntry(db(), p);
    const b = await recordTreasuryEntry(db(), p);
    expect(a.ok && !a.duplicate).toBe(true);
    expect(b.ok && b.duplicate).toBe(true);
    expect(await testPrisma().treasuryEntry.count()).toBe(1);
    expect(await recordTreasuryEntry(db(), { ...p, input: { amount: '101', occurredAt: when } })).toEqual({
      ok: false,
      code: 'key_conflict',
    });
    expect(await balance()).toBe(9900n);
  });

  it('montants invalides refusés (zéro, négatif, décimal, flottant JSON, trop grand) ; commentaire trop long refusé', async () => {
    for (const amount of ['0', '-1', '1.5', 1000, '1e3', '9999999999999999']) {
      const r = await recordTreasuryEntry(db(), {
        actor: CAP_ACTOR,
        kind: 'EXPENSE',
        categoryId: 'tcat-armes',
        input: { amount, occurredAt: ago(c, DAY) },
        idempotencyKey: newKey(),
        now: now(),
      });
      expect(r.ok, String(amount)).toBe(false);
    }
    const long = await recordTreasuryEntry(db(), {
      actor: CAP_ACTOR,
      kind: 'EXPENSE',
      categoryId: 'tcat-armes',
      input: { amount: '5', occurredAt: ago(c, DAY), comment: 'x'.repeat(301) },
      idempotencyKey: newKey(),
      now: now(),
    });
    expect(long.ok).toBe(false);
    expect(await testPrisma().treasuryEntry.count()).toBe(0);
  });
});

describe('rapprochement de la caisse', () => {
  beforeEach(async () => {
    await initCaisse(c, '10000', ago(c, 30 * DAY));
    await entry(c, 'EXPENSE', '2000', ago(c, 3 * DAY));
  });
  const snapshot = async () =>
    JSON.stringify({
      e: await testPrisma().treasuryEntry.findMany({ orderBy: { id: 'asc' } }),
      c: await testPrisma().contribution.findMany({ orderBy: { id: 'asc' } }),
    });

  it('l’aperçu compare sans RIEN écrire : écart signé, sens, solde inchangé', async () => {
    const before = await snapshot();
    const up = await previewReconciliation(db(), { declared: '8500' });
    expect(up).toMatchObject({ ok: true, preview: { declared: '8500', computed: '8000', gap: '500', direction: 'game_higher' } });
    const down = await previewReconciliation(db(), { declared: '7000' });
    expect(down).toMatchObject({ ok: true, preview: { gap: '-1000', direction: 'site_higher' } });
    const eq = await previewReconciliation(db(), { declared: '8000' });
    expect(eq).toMatchObject({ ok: true, preview: { gap: '0', direction: 'equal' } });
    expect(await testPrisma().treasuryReconciliation.count()).toBe(0);
    expect(await snapshot()).toBe(before);
  });

  it('un constat SANS régularisation documente l’écart mais ne change NI le solde NI l’historique', async () => {
    const before = await snapshot();
    const r = await reconcileTreasury(db(), {
      actor: FOUNDER,
      declaredAmount: '8500',
      expectedComputed: '8000',
      regularize: false,
      note: 'à vérifier',
      idempotencyKey: newKey(),
      now: now(),
    });
    expect(r).toMatchObject({
      ok: true,
      reconciliation: { declaredAmount: '8500', computedAmount: '8000', gapAmount: '500', regularized: false },
    });
    expect(await balance()).toBe(8000n);
    expect(await snapshot()).toBe(before);
  });

  it('la régularisation est une opération DISTINCTE avec motif obligatoire ; le solde devient le montant déclaré ; l’historique n’est pas réécrit', async () => {
    const noReason = await reconcileTreasury(db(), {
      actor: FOUNDER,
      declaredAmount: '8500',
      expectedComputed: '8000',
      regularize: true,
      reason: '',
      idempotencyKey: newKey(),
      now: now(),
    });
    expect(noReason).toMatchObject({ ok: false, code: 'invalid' });
    expect(await testPrisma().treasuryEntry.count({ where: { kind: 'ADJUSTMENT' } })).toBe(0);

    const before = await testPrisma().treasuryEntry.findMany({ orderBy: { id: 'asc' } });
    const r = await reconcileTreasury(db(), {
      actor: FOUNDER,
      declaredAmount: '8500',
      expectedComputed: '8000',
      regularize: true,
      reason: 'butin non saisi récupéré en jeu',
      idempotencyKey: newKey(),
      now: now(),
    });
    expect(r).toMatchObject({
      ok: true,
      reconciliation: { regularized: true, gapAmount: '500', reason: 'butin non saisi récupéré en jeu' },
    });
    expect(await balance()).toBe(8500n);
    expect(await balance()).toBe(await oracleBalance());
    const adj = await testPrisma().treasuryEntry.findMany({ where: { kind: 'ADJUSTMENT' } });
    expect(adj).toHaveLength(1);
    expect(adj[0]).toMatchObject({ direction: 'IN', comment: 'butin non saisi récupéré en jeu', recordedByDiscordId: FOUNDER.discordId });
    expect(adj[0]!.amount.toFixed(0)).toBe('500');
    // Les lignes d'origine sont intactes.
    const after = await testPrisma().treasuryEntry.findMany({ where: { kind: { not: 'ADJUSTMENT' } }, orderBy: { id: 'asc' } });
    expect(JSON.stringify(after)).toBe(JSON.stringify(before));
    // Le journal ne contient pas le montant ni le motif.
    const logs = await testPrisma().auditLog.findMany({ where: { action: { in: ['treasury.reconciled', 'treasury.regularized'] } } });
    expect(logs.length).toBeGreaterThan(0);
    for (const l of logs) expect(JSON.stringify(l.details)).not.toMatch(/8500|500|butin/);
    expect(await listReconciliations(db())).toHaveLength(1);
  });

  it('écart négatif : la régularisation est une SORTIE', async () => {
    const r = await reconcileTreasury(db(), {
      actor: FOUNDER,
      declaredAmount: '7000',
      expectedComputed: '8000',
      regularize: true,
      reason: 'dépense oubliée en jeu',
      idempotencyKey: newKey(),
      now: now(),
    });
    expect(r.ok).toBe(true);
    expect(await balance()).toBe(7000n);
    expect(await testPrisma().treasuryEntry.findFirst({ where: { kind: 'ADJUSTMENT' } })).toMatchObject({ direction: 'OUT' });
  });

  it('aucun écart : rien à régulariser', async () => {
    const r = await reconcileTreasury(db(), {
      actor: FOUNDER,
      declaredAmount: '8000',
      expectedComputed: '8000',
      regularize: true,
      reason: 'sans écart réel',
      idempotencyKey: newKey(),
      now: now(),
    });
    expect(r).toEqual({ ok: false, code: 'no_gap' });
  });

  it('solde périmé : si le solde a bougé depuis l’aperçu, rien n’est enregistré (jamais corriger un écart périmé)', async () => {
    await entry(c, 'INCOME', '300', ago(c, 1000));
    const r = await reconcileTreasury(db(), {
      actor: FOUNDER,
      declaredAmount: '8500',
      expectedComputed: '8000',
      regularize: true,
      reason: 'aperçu devenu périmé',
      idempotencyKey: newKey(),
      now: now(),
    });
    expect(r).toEqual({ ok: false, code: 'balance_changed', computed: '8300' });
    expect(await testPrisma().treasuryReconciliation.count()).toBe(0);
    expect(await testPrisma().treasuryEntry.count({ where: { kind: 'ADJUSTMENT' } })).toBe(0);
  });

  it('une régularisation est immuable : ni correction ni annulation', async () => {
    await reconcileTreasury(db(), {
      actor: FOUNDER,
      declaredAmount: '8500',
      expectedComputed: '8000',
      regularize: true,
      reason: 'butin non saisi',
      idempotencyKey: newKey(),
      now: now(),
    });
    const adj = await testPrisma().treasuryEntry.findFirstOrThrow({ where: { kind: 'ADJUSTMENT' } });
    const fix = await correctTreasuryEntry(db(), {
      actor: FOUNDER,
      entryId: adj.id,
      expectedVersion: adj.version,
      reason: 'tentative de retouche',
      now: now(),
      changes: { amount: '1' },
    });
    expect(fix).toEqual({ ok: false, code: 'adjustment_immutable' });
    const del = await cancelTreasuryEntry(db(), {
      actor: FOUNDER,
      entryId: adj.id,
      expectedVersion: adj.version,
      reason: 'tentative d’annulation',
      now: now(),
    });
    expect(del).toEqual({ ok: false, code: 'adjustment_immutable' });
    expect(await balance()).toBe(8500n);
  });

  it('rejouer la même régularisation (même clé) ne l’applique pas deux fois', async () => {
    const key = newKey();
    const p = {
      actor: FOUNDER,
      declaredAmount: '8500',
      expectedComputed: '8000',
      regularize: true,
      reason: 'butin non saisi',
      idempotencyKey: key,
      now: now(),
    };
    const a = await reconcileTreasury(db(), p);
    const b = await reconcileTreasury(db(), p);
    expect(a.ok && !a.duplicate).toBe(true);
    expect(b.ok && b.duplicate).toBe(true);
    expect(await balance()).toBe(8500n);
    expect(await testPrisma().treasuryEntry.count({ where: { kind: 'ADJUSTMENT' } })).toBe(1);
  });
});

describe('transactions simultanées', () => {
  beforeEach(async () => {
    await initCaisse(c, '1000000', ago(c, 30 * DAY));
  });

  it('20 opérations simultanées (clés distinctes) : toutes comptées, somme exacte', async () => {
    await Promise.all(
      Array.from({ length: 20 }, (_, i) => entry(c, i % 2 === 0 ? 'INCOME' : 'EXPENSE', String(100 + i), ago(c, 1000 + i))),
    );
    let expected = 1_000_000n;
    for (let i = 0; i < 20; i++) expected += i % 2 === 0 ? BigInt(100 + i) : -BigInt(100 + i);
    expect(await balance()).toBe(expected);
    expect(await oracleBalance()).toBe(expected);
    expect(await testPrisma().treasuryEntry.count()).toBe(20);
  });

  it('la même clé envoyée 8 fois en parallèle : UNE seule opération', async () => {
    const key = newKey();
    const when = ago(c, 5000);
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        recordTreasuryEntry(db(), {
          actor: CAP_ACTOR,
          kind: 'EXPENSE',
          categoryId: 'tcat-armes',
          input: { amount: '777', occurredAt: when },
          idempotencyKey: key,
          now: now(),
        }),
      ),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    expect(results.filter((r) => r.ok && !r.duplicate)).toHaveLength(1);
    expect(await testPrisma().treasuryEntry.count()).toBe(1);
    expect(await balance()).toBe(1_000_000n - 777n);
  });

  it('deux corrections simultanées de la même version : une seule gagne', async () => {
    const e = await entry(c, 'EXPENSE', '500', ago(c, 5000));
    const attempt = (amount: string) =>
      correctTreasuryEntry(db(), {
        actor: CAP_ACTOR,
        entryId: e.id,
        expectedVersion: e.version,
        reason: 'correction concurrente',
        now: now(),
        changes: { amount },
      });
    const [a, b] = await Promise.all([attempt('600'), attempt('700')]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    const loser = a.ok ? b : a;
    expect(loser).toMatchObject({ ok: false, code: 'conflict' });
    expect(await testPrisma().treasuryEntryRevision.count()).toBe(1);
    expect(await balance()).toBe(await oracleBalance());
  });

  it('correction et annulation simultanées : une seule révision, état cohérent', async () => {
    const e = await entry(c, 'EXPENSE', '500', ago(c, 5000));
    const [a, b] = await Promise.all([
      correctTreasuryEntry(db(), {
        actor: CAP_ACTOR,
        entryId: e.id,
        expectedVersion: e.version,
        reason: 'correction en course',
        now: now(),
        changes: { amount: '900' },
      }),
      cancelTreasuryEntry(db(), {
        actor: CAP_ACTOR,
        entryId: e.id,
        expectedVersion: e.version,
        reason: 'annulation en course',
        now: now(),
      }),
    ]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    expect(await testPrisma().treasuryEntryRevision.count()).toBe(1);
    expect(await balance()).toBe(await oracleBalance());
  });

  it('deux rapprochements simultanés avec le même solde attendu : une seule régularisation s’applique', async () => {
    const attempt = (declared: string) =>
      reconcileTreasury(db(), {
        actor: FOUNDER,
        declaredAmount: declared,
        expectedComputed: '1000000',
        regularize: true,
        reason: 'régularisation concurrente',
        idempotencyKey: newKey(),
        now: now(),
      });
    const [a, b] = await Promise.all([attempt('1000500'), attempt('999000')]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    expect(await testPrisma().treasuryEntry.count({ where: { kind: 'ADJUSTMENT' } })).toBe(1);
    const loser = a.ok ? b : a;
    expect(loser).toMatchObject({ ok: false, code: 'balance_changed' });
    expect(await balance()).toBe(await oracleBalance());
  });

  it('contributions et opérations simultanées : le solde final correspond à l’oracle', async () => {
    const jobs: Promise<unknown>[] = [];
    for (let i = 0; i < 6; i++) {
      jobs.push(contrib(c, alice.id, i % 2 ? 'EXPENSE' : 'CONTRIBUTION', String(1000 + i), ago(c, 2000 + i)));
      jobs.push(entry(c, i % 2 ? 'INCOME' : 'EXPENSE', String(50 + i), ago(c, 3000 + i)));
    }
    await Promise.all(jobs);
    expect(await balance()).toBe(await oracleBalance());
  });
});

describe('garanties de la base de données (même contre un accès direct)', () => {
  beforeEach(async () => {
    await initCaisse(c, '1000', ago(c, 30 * DAY));
  });
  const raw = (sql: string) => testPrisma().$executeRawUnsafe(sql);

  it('une opération ne peut être ni supprimée ni modifiée sans révision', async () => {
    const e = await entry(c, 'EXPENSE', '100', ago(c, DAY));
    await expect(raw(`DELETE FROM "TreasuryEntry" WHERE "id" = '${e.id}'`)).rejects.toThrow(/jamais supprim/);
    await expect(raw(`UPDATE "TreasuryEntry" SET "amount" = 1 WHERE "id" = '${e.id}'`)).rejects.toThrow(/révision tracée/);
    await expect(raw(`UPDATE "TreasuryEntry" SET "originalAmount" = 5 WHERE "id" = '${e.id}'`)).rejects.toThrow(/immuables/);
    expect(await balance()).toBe(900n);
  });

  it('initialisations, rapprochements et révisions sont en ajout seul', async () => {
    const e = await entry(c, 'EXPENSE', '100', ago(c, DAY));
    await correctTreasuryEntry(db(), {
      actor: CAP_ACTOR,
      entryId: e.id,
      expectedVersion: e.version,
      reason: 'montant corrigé',
      now: now(),
      changes: { amount: '120' },
    });
    await reconcileTreasury(db(), {
      actor: FOUNDER,
      declaredAmount: '900',
      expectedComputed: '880',
      regularize: false,
      idempotencyKey: newKey(),
      now: now(),
    });
    for (const table of ['TreasuryInitialization', 'TreasuryEntryRevision', 'TreasuryReconciliation']) {
      await expect(raw(`DELETE FROM "${table}"`), table).rejects.toThrow(/ajout seul/);
      await expect(raw(`UPDATE "${table}" SET "id" = "id"`), table).rejects.toThrow(/ajout seul/);
    }
  });

  it('une catégorie n’est jamais supprimée et son sens est immuable ; une opération ne peut pas avoir une catégorie de sens contraire', async () => {
    await expect(raw(`DELETE FROM "TreasuryCategory" WHERE "id" = 'tcat-armes'`)).rejects.toThrow(/jamais supprim/);
    await expect(raw(`UPDATE "TreasuryCategory" SET "direction" = 'IN' WHERE "id" = 'tcat-armes'`)).rejects.toThrow(/immuable/);
    await expect(
      raw(
        `INSERT INTO "TreasuryEntry" ("id","kind","direction","categoryId","amount","originalAmount","occurredAt","status","version","idempotencyKey","recordedByDiscordId","recordedByName","recordedAt","source") VALUES ('x1','EXPENSE','OUT','tcat-recettes',5,5,now(),'ACTIVE',1,'0123456789abcdef0123','1','n',now(),'site')`,
      ),
    ).rejects.toThrow(/sens/);
  });

  it('les contraintes de montant et de cohérence écart/déclaré sont imposées par la base', async () => {
    await expect(
      raw(
        `INSERT INTO "TreasuryEntry" ("id","kind","direction","categoryId","amount","originalAmount","occurredAt","status","version","idempotencyKey","recordedByDiscordId","recordedByName","recordedAt","source") VALUES ('x2','EXPENSE','OUT','tcat-armes',0,0,now(),'ACTIVE',1,'0123456789abcdef0123','1','n',now(),'site')`,
      ),
    ).rejects.toThrow();
    await expect(
      raw(
        `INSERT INTO "TreasuryReconciliation" ("id","declaredAmount","computedAmount","gapAmount","idempotencyKey","createdByDiscordId","createdByName","createdAt") VALUES ('r1',10,4,99,'0123456789abcdef0123','1','n',now())`,
      ),
    ).rejects.toThrow();
  });

  it('les catégories par défaut de la base correspondent exactement à la liste du code', async () => {
    const rows = await testPrisma().treasuryCategory.findMany({ where: { isDefault: true }, orderBy: { id: 'asc' } });
    expect(
      rows
        .map((r) => ({ id: r.id, name: r.name, direction: r.direction, sortOrder: r.sortOrder }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    ).toEqual([...DEFAULT_TREASURY_CATEGORIES].sort((a, b) => a.id.localeCompare(b.id)));
    expect(rows.map((r) => r.name)).toEqual(
      expect.arrayContaining([
        'Armes',
        'Munitions',
        'Véhicules',
        'Équipements',
        'Amélioration de la base',
        'Recettes collectives',
        'Autres',
      ]),
    );
  });
});
