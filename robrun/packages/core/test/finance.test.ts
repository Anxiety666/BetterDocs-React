import { describe, expect, it } from 'vitest';
import {
  FINANCE_MANAGER_PERMISSIONS,
  FINANCE_ROLES,
  PERMISSION_KEYS,
  computeClanRatio,
  computeFinance,
  defaultTemplatePermissions,
  formatRatio,
  rankPlayers,
  resolvePeriod,
  todayRange,
  type RankingSort,
} from '../src';

const raw = (earned: bigint | number, spent: bigint | number, c = 1, e = 1) => ({
  earned: BigInt(earned),
  spent: BigInt(spent),
  contributionCount: c,
  expenseCount: e,
});

describe('indicateurs financiers d’un joueur — cas limites exacts', () => {
  it('rapporté > 0 et aucune dépense : ratio INFINI, jamais de division par zéro', () => {
    const f = computeFinance(raw(5000, 0, 2, 0));
    expect(f).toMatchObject({ ratioKind: 'infinite', ratio: null, net: '5000', status: 'profitable', earned: '5000', spent: '0' });
  });

  it('aucune contribution et des dépenses : ratio 0, déficit', () => {
    const f = computeFinance(raw(0, 3000, 0, 2));
    expect(f).toMatchObject({ ratioKind: 'finite', ratio: '0.0000', net: '-3000', status: 'deficit' });
  });

  it('aucune transaction : « non classé » (ni ratio, ni bilan)', () => {
    const f = computeFinance(raw(0, 0, 0, 0));
    expect(f).toMatchObject({ ratioKind: 'unclassified', ratio: null, net: '0', status: 'unclassified' });
  });

  it('montants identiques : ratio 1 et équilibré', () => {
    expect(computeFinance(raw(1234, 1234))).toMatchObject({ ratioKind: 'finite', ratio: '1.0000', net: '0', status: 'balanced' });
  });

  it('bénéfice net = rapporté − dépensé ; nombres de contributions et de dépenses conservés', () => {
    const f = computeFinance(raw(7000, 2000, 3, 4));
    expect(f).toMatchObject({ net: '5000', ratio: '3.5000', contributionCount: 3, expenseCount: 4, status: 'profitable' });
    expect(computeFinance(raw(1000, 4000, 1, 1))).toMatchObject({ net: '-3000', ratio: '0.2500', status: 'deficit' });
  });

  it('arrondi exact à 4 décimales, à la demi-unité supérieure, sans flottant', () => {
    expect(formatRatio(1n, 3n)).toBe('0.3333');
    expect(formatRatio(2n, 3n)).toBe('0.6667');
    expect(formatRatio(1n, 8n)).toBe('0.1250');
    expect(formatRatio(1n, 20000n)).toBe('0.0001'); // 0.00005 -> arrondi vers le haut
    expect(formatRatio(1n, 30000n)).toBe('0.0000');
    expect(formatRatio(10n, 3n)).toBe('3.3333');
  });

  it('montants très grands (au-delà de 2^53) : calculs BigInt exacts', () => {
    const big = 999_999_999_999_999n * 1000n; // somme de nombreuses transactions
    const f = computeFinance({ earned: big, spent: big - 1n, contributionCount: 9, expenseCount: 9 });
    expect(f.net).toBe('1');
    expect(f.status).toBe('profitable');
    expect(f.ratio).toBe('1.0000');
    expect(computeFinance({ earned: big + 1n, spent: big, contributionCount: 1, expenseCount: 1 }).net).toBe('1');
  });

  it('ratio global du clan : mêmes règles', () => {
    expect(computeClanRatio(0n, 0n, false)).toEqual({ kind: 'unclassified', ratio: null });
    expect(computeClanRatio(10n, 0n, true)).toEqual({ kind: 'infinite', ratio: null });
    expect(computeClanRatio(0n, 10n, true)).toEqual({ kind: 'finite', ratio: '0.0000' });
    expect(computeClanRatio(30n, 20n, true)).toEqual({ kind: 'finite', ratio: '1.5000' });
  });
});

describe('classement — ordre et rangs', () => {
  const P = (did: string, earned: number, spent: number, c = 1, e = 1) => {
    const r = raw(earned, spent, c, e);
    return { did, raw: r, fig: computeFinance(r) };
  };
  const order = (list: ReturnType<typeof P>[], sort: RankingSort) => rankPlayers(list, sort).map((x) => `${x.rank}:${x.player.did}`);

  it('par défaut : ratio décroissant, puis bénéfice net décroissant en cas d’égalité de ratio', () => {
    const list = [
      P('a', 2000, 1000), // ratio 2, net 1000
      P('b', 4000, 2000), // ratio 2, net 2000 -> devant a
      P('c', 900, 1000), // ratio 0.9
      P('d', 3000, 1000), // ratio 3
    ];
    expect(order(list, 'ratio')).toEqual(['1:d', '2:b', '3:a', '4:c']);
  });

  it('les ratios infinis sont en tête (départagés par le bénéfice net) ; un ratio 0 reste devant rien d’autre que les déficits plus profonds', () => {
    const list = [P('a', 100, 1000), P('b', 500, 0, 1, 0), P('c', 9000, 0, 3, 0), P('d', 0, 50, 0, 1), P('e', 0, 500, 0, 1)];
    expect(order(list, 'ratio')).toEqual(['1:c', '2:b', '3:a', '4:d', '5:e']);
  });

  it('égalité parfaite de ratio ET de bénéfice net : même rang', () => {
    const list = [P('a', 2000, 1000), P('b', 2000, 1000), P('c', 100, 1000)];
    expect(order(list, 'ratio')).toEqual(['1:a', '1:b', '3:c']);
  });

  it('comparaison exacte du ratio (produits croisés) sur de très grands montants', () => {
    const big = 10n ** 15n;
    const a = { earned: big, spent: big - 1n, contributionCount: 1, expenseCount: 1 };
    const b = { earned: big - 1n, spent: big - 2n, contributionCount: 1, expenseCount: 1 };
    // a = big/(big-1) < b = (big-1)/(big-2) : le flottant les confondrait, pas BigInt.
    const res = rankPlayers(
      [
        { did: 'a', raw: a, fig: computeFinance(a) },
        { did: 'b', raw: b, fig: computeFinance(b) },
      ],
      'ratio',
    );
    expect(res.map((x) => x.player.did)).toEqual(['b', 'a']);
  });

  it('classements alternatifs : bénéfice net, rapporté, dépensé, nombre de contributions', () => {
    const list = [P('a', 1000, 100, 5, 1), P('b', 3000, 2900, 1, 1), P('c', 500, 5000, 9, 1)];
    expect(order(list, 'net')).toEqual(['1:a', '2:b', '3:c']);
    expect(order(list, 'earned')).toEqual(['1:b', '2:a', '3:c']);
    expect(order(list, 'spent')).toEqual(['1:c', '2:b', '3:a']);
    expect(order(list, 'count')).toEqual(['1:c', '2:a', '3:b']);
  });
});

describe('périodes — « Aujourd’hui »', () => {
  it('du minuit parisien (inclus) au minuit suivant (exclu)', () => {
    const r = todayRange(new Date('2026-07-15T10:30:00Z'));
    expect(r.from.toISOString()).toBe('2026-07-14T22:00:00.000Z'); // UTC+2 en été
    expect(r.to.toISOString()).toBe('2026-07-15T22:00:00.000Z');
  });
  it('un jour de changement d’heure fait 23 h ou 25 h', () => {
    const spring = todayRange(new Date('2026-03-29T12:00:00Z'));
    expect((spring.to.getTime() - spring.from.getTime()) / 3_600_000).toBe(23);
    const autumn = todayRange(new Date('2026-10-25T12:00:00Z'));
    expect((autumn.to.getTime() - autumn.from.getTime()) / 3_600_000).toBe(25);
  });
  it('resolvePeriod accepte today', () => {
    const r = resolvePeriod({ kind: 'today', now: new Date('2026-12-06T12:00:00Z') });
    expect(r.ok && r.period.kind).toBe('today');
  });
});

describe('rôles financiers réels', () => {
  it('deux identifiants exacts, distincts', () => {
    expect(FINANCE_ROLES.map((r) => r.id)).toEqual(['1571924444367028272', '1571926147065847938']);
    expect(FINANCE_ROLES.map((r) => r.label)).toEqual(['Capitaine', 'Officier']);
  });
  it('permissions financières = modèle Capitaine : les 5 clés contributions.* y figurent, AUCUNE permission d’administration ni de gestion', () => {
    expect([...FINANCE_MANAGER_PERMISSIONS].sort()).toEqual([...defaultTemplatePermissions('capitaine')].sort());
    for (const k of [
      'contributions.view',
      'contributions.history.view',
      'contributions.leaderboard.view',
      'contributions.create',
      'contributions.correct',
    ] as const) {
      expect(FINANCE_MANAGER_PERMISSIONS).toContain(k);
    }
    for (const k of FINANCE_MANAGER_PERMISSIONS) expect(PERMISSION_KEYS).toContain(k);
    const forbidden = ['admin.access', 'permissions.manage', 'audit.view', 'settings.manage', 'settings.view', 'bot.status.view'];
    for (const k of forbidden) expect(FINANCE_MANAGER_PERMISSIONS as readonly string[]).not.toContain(k);
  });
});
