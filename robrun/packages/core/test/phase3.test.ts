import { describe, expect, it } from 'vitest';
import {
  CLAN_TIMEZONE,
  MAX_CONTRIBUTION_AMOUNT,
  PERMISSION_DEFINITIONS,
  PERMISSION_KEYS,
  TEMPLATE_KEYS,
  defaultTemplatePermissions,
  effectiveTemplatePermissions,
  evaluateContributionActor,
  monthRange,
  parseAmount,
  parseDay,
  resolvePeriod,
  validateTemplatePermissions,
  weekRange,
  zonedMidnight,
} from '../src';

describe('montants (entiers exacts, jamais de flottant)', () => {
  it('accepte les entiers positifs jusqu’à la borne, y compris au-delà de 2^53 comme chaîne exacte', () => {
    expect(parseAmount('1')).toEqual({ ok: true, value: '1' });
    expect(parseAmount('007')).toEqual({ ok: true, value: '7' });
    expect(parseAmount('1 250 000')).toEqual({ ok: true, value: '1250000' }); // groupes d'espaces tolérés
    expect(parseAmount('999999999999999')).toEqual({ ok: true, value: '999999999999999' });
    expect(parseAmount(MAX_CONTRIBUTION_AMOUNT.toString())).toEqual({ ok: true, value: '1000000000000000' });
  });

  it.each([
    '0',
    '00',
    '-5',
    '+5',
    '1.5',
    '1,5',
    '1e3',
    '0x10',
    '',
    ' ',
    'abc',
    '١٢٣',
    '1000000000000001',
    '99999999999999999999',
    'NaN',
    'Infinity',
  ])('refuse %j', (v) => {
    expect(parseAmount(v).ok).toBe(false);
  });

  it('refuse tout ce qui n’est pas une chaîne (un nombre JSON pourrait déjà avoir perdu en précision)', () => {
    for (const v of [5, 1.5, null, undefined, {}, [], true, 10n]) expect(parseAmount(v).ok).toBe(false);
  });
});

describe('périodes du clan (fuseau Europe/Paris)', () => {
  const at = (iso: string) => new Date(iso);

  it('la semaine commence le lundi 00:00 heure de Paris et dure 7 jours (été : UTC+2)', () => {
    // Mercredi 17 juin 2026, 14:00 UTC.
    const w = weekRange(at('2026-06-17T14:00:00Z'));
    expect(w.from.toISOString()).toBe('2026-06-14T22:00:00.000Z'); // lundi 15 juin 00:00 CEST
    expect(w.to.toISOString()).toBe('2026-06-21T22:00:00.000Z');
  });

  it('un dimanche appartient à la semaine qui s’achève ; le lundi 00:00 ouvre la suivante', () => {
    const sunday = weekRange(at('2026-06-21T21:59:59Z')); // dimanche 23:59:59 Paris
    expect(sunday.from.toISOString()).toBe('2026-06-14T22:00:00.000Z');
    const monday = weekRange(at('2026-06-21T22:00:00Z')); // lundi 00:00:00 Paris
    expect(monday.from.toISOString()).toBe('2026-06-21T22:00:00.000Z');
  });

  it('le mois suit le calendrier de Paris : 23:30 UTC le 31 décembre est déjà le 1er janvier à Paris', () => {
    const m = monthRange(at('2026-12-31T23:30:00Z'));
    expect(m.from.toISOString()).toBe('2026-12-31T23:00:00.000Z');
    expect(m.to.toISOString()).toBe('2027-01-31T23:00:00.000Z');
  });

  it('mois de janvier 2027 : de 2026-12-31T23:00Z à 2027-01-31T23:00Z', () => {
    const m = monthRange(at('2027-01-15T12:00:00Z'));
    expect(m.from.toISOString()).toBe('2026-12-31T23:00:00.000Z');
    expect(m.to.toISOString()).toBe('2027-01-31T23:00:00.000Z');
  });

  it('les changements d’heure ne décalent pas les bornes (mars : 23 h ; octobre : 25 h)', () => {
    // Semaine du lundi 23 mars au lundi 30 mars 2026 : le changement d'heure a lieu le dimanche 29 mars.
    const w = weekRange(at('2026-03-25T12:00:00Z'));
    expect(w.from.toISOString()).toBe('2026-03-22T23:00:00.000Z'); // lundi 23 mars 00:00 CET
    expect(w.to.toISOString()).toBe('2026-03-29T22:00:00.000Z'); // lundi 30 mars 00:00 CEST
    expect((w.to.getTime() - w.from.getTime()) / 3_600_000).toBe(167); // 7 jours moins une heure
    const oct = weekRange(at('2026-10-22T12:00:00Z'));
    expect((oct.to.getTime() - oct.from.getTime()) / 3_600_000).toBe(169); // 7 jours plus une heure
    expect(oct.from.toISOString()).toBe('2026-10-18T22:00:00.000Z'); // lundi 19 oct 00:00 CEST
    expect(oct.to.toISOString()).toBe('2026-10-25T23:00:00.000Z'); // lundi 26 oct 00:00 CET
  });

  it('zonedMidnight : minuit local exact des deux côtés d’un changement d’heure', () => {
    expect(zonedMidnight(2026, 3, 29).toISOString()).toBe('2026-03-28T23:00:00.000Z'); // dimanche du changement : encore CET
    expect(zonedMidnight(2026, 3, 30).toISOString()).toBe('2026-03-29T22:00:00.000Z'); // lundi : CEST
    expect(zonedMidnight(2026, 7, 1, 'UTC').toISOString()).toBe('2026-07-01T00:00:00.000Z');
    expect(CLAN_TIMEZONE).toBe('Europe/Paris');
  });

  it('parseDay refuse les jours inexistants et les formats approximatifs', () => {
    expect(parseDay('2026-02-28')).toEqual({ y: 2026, m: 2, d: 28 });
    expect(parseDay('2028-02-29')).toEqual({ y: 2028, m: 2, d: 29 });
    for (const bad of [
      '2026-02-29',
      '2026-13-01',
      '2026-00-10',
      '2026-1-1',
      '26-01-01',
      '1999-12-31',
      '2201-01-01',
      '2026-01-01T00:00',
      'demain',
      '',
    ]) {
      expect(parseDay(bad), bad).toBeNull();
    }
  });

  it('resolvePeriod : « tout » sans bornes ; personnalisée = jours entiers, fin incluse', () => {
    const now = new Date('2026-06-17T14:00:00Z');
    expect(resolvePeriod({ kind: 'all', now })).toEqual({ ok: true, period: { kind: 'all', from: null, to: null } });
    const c = resolvePeriod({ kind: 'custom', from: '2026-06-01', to: '2026-06-01', now });
    expect(c.ok && c.period.from?.toISOString()).toBe('2026-05-31T22:00:00.000Z');
    expect(c.ok && c.period.to?.toISOString()).toBe('2026-06-01T22:00:00.000Z');
    const open = resolvePeriod({ kind: 'custom', from: '2026-06-01', now });
    expect(open.ok && open.period.to).toBeNull();
  });

  it.each([
    [{ from: '2026-06-10', to: '2026-06-09' }],
    [{}],
    [{ from: 'x' }],
    [{ from: '2026-02-30' }],
    [{ from: '2000-01-01', to: '2020-01-01' }],
  ])('resolvePeriod refuse la période personnalisée invalide %j', (p) => {
    expect(resolvePeriod({ kind: 'custom', ...p, now: new Date() }).ok).toBe(false);
  });
});

describe('hiérarchie des contributions', () => {
  const positions = new Map([
    ['membre', 10],
    ['capitaine', 30],
    ['capitaine2', 30],
    ['fondateur', 50],
  ]);
  const decide = (over: Partial<Parameters<typeof evaluateContributionActor>[0]>) =>
    evaluateContributionActor({
      actorIsOwner: false,
      actorDiscordId: 'actor',
      targetDiscordId: 'target',
      actorRoleIds: ['capitaine'],
      targetRoleIds: ['membre'],
      positions,
      ...over,
    });

  it('un capitaine agit sur un membre strictement inférieur', () => {
    expect(decide({})).toEqual({ allowed: true });
  });
  it('refuse à rang égal, pour un rang supérieur et pour soi-même', () => {
    expect(decide({ targetRoleIds: ['capitaine2'] })).toEqual({ allowed: false, reason: 'hierarchy' });
    expect(decide({ targetRoleIds: ['fondateur'] })).toEqual({ allowed: false, reason: 'hierarchy' });
    expect(decide({ targetDiscordId: 'actor' })).toEqual({ allowed: false, reason: 'self' });
  });
  it('le plus haut rôle du donateur compte, pas son premier rôle', () => {
    expect(decide({ targetRoleIds: ['membre', 'capitaine'] })).toEqual({ allowed: false, reason: 'hierarchy' });
  });
  it('un acteur sans rôle connu ne peut rien (refus par défaut), un rôle inconnu du donateur ne lui donne aucune protection', () => {
    expect(decide({ actorRoleIds: [] })).toEqual({ allowed: false, reason: 'hierarchy' });
    expect(decide({ actorRoleIds: ['inconnu'] })).toEqual({ allowed: false, reason: 'hierarchy' });
    expect(decide({ targetRoleIds: [] })).toEqual({ allowed: true });
  });
  it('le propriétaire du serveur est exempté de la hiérarchie et de l’interdiction de soi-même', () => {
    expect(decide({ actorIsOwner: true, targetRoleIds: ['fondateur'] })).toEqual({ allowed: true });
    expect(decide({ actorIsOwner: true, targetDiscordId: 'actor' })).toEqual({ allowed: true });
  });
});

describe('modèles de permissions', () => {
  const view = PERMISSION_DEFINITIONS.filter((p) => p.kind === 'view').map((p) => p.key);

  it('trois modèles exactement', () => {
    expect([...TEMPLATE_KEYS]).toEqual(['membre', 'capitaine', 'fondateur']);
  });

  it('Membre : consultation seule, y compris contributions, historique et classement ; aucune écriture', () => {
    const m = defaultTemplatePermissions('membre');
    for (const k of ['contributions.view', 'contributions.history.view', 'contributions.leaderboard.view'] as const) expect(m).toContain(k);
    for (const k of ['contributions.create', 'contributions.correct'] as const) expect(m).not.toContain(k);
    for (const k of m) expect(view, k).toContain(k);
  });

  it('Capitaine = Membre + enregistrer + corriger, rien d’autre', () => {
    const c = defaultTemplatePermissions('capitaine');
    const extra = c.filter((k) => !defaultTemplatePermissions('membre').includes(k));
    expect(extra.sort()).toEqual(['contributions.correct', 'contributions.create']);
    for (const k of defaultTemplatePermissions('membre')) expect(c).toContain(k);
  });

  it('Fondateur = toutes les permissions du catalogue', () => {
    expect([...defaultTemplatePermissions('fondateur')].sort()).toEqual([...PERMISSION_KEYS].sort());
  });

  it('les nouvelles permissions sont toutes sensibles (revérifiées en direct)', () => {
    for (const k of [
      'contributions.view',
      'contributions.history.view',
      'contributions.leaderboard.view',
      'contributions.create',
      'contributions.correct',
    ]) {
      expect(PERMISSION_DEFINITIONS.find((p) => p.key === k)?.sensitive, k).toBe(true);
    }
  });

  it('la personnalisation enregistrée remplace le défaut ; sans enregistrement, le défaut s’applique ; clés inconnues ignorées', () => {
    expect(effectiveTemplatePermissions('membre', null)).toEqual(defaultTemplatePermissions('membre'));
    expect(effectiveTemplatePermissions('membre', ['dashboard.view', 'contributions.view'])).toEqual([
      'dashboard.view',
      'contributions.view',
    ]);
    expect(effectiveTemplatePermissions('membre', ['dashboard.view', 'n.importe.quoi'])).toEqual(['dashboard.view']);
  });

  it('validateTemplatePermissions : clés inconnues refusées ; le modèle Membre refuse toute permission d’écriture', () => {
    expect(validateTemplatePermissions('capitaine', ['contributions.create'])).toEqual([]);
    expect(validateTemplatePermissions('capitaine', ['n.importe.quoi']).length).toBeGreaterThan(0);
    expect(validateTemplatePermissions('membre', ['contributions.view']).length).toBe(0);
    expect(validateTemplatePermissions('membre', ['contributions.create']).length).toBeGreaterThan(0);
    expect(validateTemplatePermissions('membre', ['admin.access']).length).toBeGreaterThan(0);
  });
});
