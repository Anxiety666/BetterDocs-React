import { describe, expect, it } from 'vitest';
import {
  FINANCE_MANAGER_PERMISSIONS,
  FINANCE_READER_PERMISSIONS,
  PERMISSION_DEFINITIONS,
  RECRUIT_ROLE,
  computeEffectivePermissions,
  defaultTemplatePermissions,
  incompatibleRecruitPermissions,
} from '../src';

describe('rôle Recrue (phase 3.1) — règles pures', () => {
  it('le jeu de lecture ne contient que des permissions de consultation connues du catalogue', () => {
    const kinds = new Map<string, string>(PERMISSION_DEFINITIONS.map((d) => [d.key, d.kind]));
    for (const k of FINANCE_READER_PERMISSIONS) expect(kinds.get(k)).toBe('view');
    expect(new Set(FINANCE_READER_PERMISSIONS).size).toBe(FINANCE_READER_PERMISSIONS.length);
  });

  it('la Recrue est incluse dans le modèle Membre (consultation) et strictement plus restreinte : ni historique détaillé, ni détail des membres', () => {
    const membre = defaultTemplatePermissions('membre');
    for (const k of FINANCE_READER_PERMISSIONS) expect(membre).toContain(k);
    expect(FINANCE_READER_PERMISSIONS.length).toBeLessThan(membre.length);
    expect(FINANCE_READER_PERMISSIONS).not.toContain('contributions.history.view');
    expect(FINANCE_READER_PERMISSIONS).not.toContain('members.details.view');
  });

  it('les droits des responsables sont inchangés (9 permissions, toutes celles de la Recrue plus créer/corriger/historique)', () => {
    expect([...FINANCE_MANAGER_PERMISSIONS].sort()).toEqual(
      [
        'dashboard.view',
        'profile.view',
        'members.view',
        'announcements.view',
        'contributions.view',
        'contributions.history.view',
        'contributions.leaderboard.view',
        'contributions.create',
        'contributions.correct',
      ].sort(),
    );
  });

  it('permissions incompatibles : toute écriture/administration et toute lecture sensible hors jeu de la Recrue ; les lectures ordinaires sont tolérées', () => {
    expect(incompatibleRecruitPermissions(FINANCE_READER_PERMISSIONS)).toEqual([]);
    expect(incompatibleRecruitPermissions(['announcements.view', 'profile.view'])).toEqual([]);
    expect(incompatibleRecruitPermissions(['contributions.create', 'contributions.correct'])).toEqual([
      'contributions.create',
      'contributions.correct',
    ]);
    expect(
      incompatibleRecruitPermissions([
        'contributions.history.view',
        'members.details.view',
        'audit.view',
        'bot.status.view',
        'settings.view',
      ]),
    ).toHaveLength(5);
    expect(
      incompatibleRecruitPermissions(['admin.access', 'permissions.manage', 'settings.manage', 'announcements.create', 'profile.update']),
    ).toHaveLength(5);
    expect(incompatibleRecruitPermissions(['n.existe.pas', 'contributions.view'])).toEqual([]); // clé inconnue : ignorée (donc refusée à l'évaluation)
  });

  it('les droits sont additifs : le calcul n’a aucune notion de refus ; Recrue + Capitaine = droits du Capitaine', () => {
    const grants = [
      ...FINANCE_READER_PERMISSIONS.map((permission) => ({ roleId: RECRUIT_ROLE.id, permission })),
      ...FINANCE_MANAGER_PERMISSIONS.map((permission) => ({ roleId: 'cap', permission })),
    ];
    const both = computeEffectivePermissions({ roleIds: [RECRUIT_ROLE.id, 'cap'], grants, isOwner: false });
    const capOnly = computeEffectivePermissions({ roleIds: ['cap'], grants, isOwner: false });
    const recruitOnly = computeEffectivePermissions({ roleIds: [RECRUIT_ROLE.id], grants, isOwner: false });
    expect([...both].sort()).toEqual([...capOnly].sort());
    expect([...recruitOnly].sort()).toEqual([...FINANCE_READER_PERMISSIONS].sort());
    expect(recruitOnly.has('contributions.create')).toBe(false);
  });
});
