import { describe, expect, it } from 'vitest';
import { canManageRole, permissionsLostByActor, topRolePosition } from '../src';

const pos = new Map([
  ['r1', 1],
  ['r2', 5],
  ['r3', 9],
]);

describe('hiérarchie des rôles (règles pures)', () => {
  it('topRolePosition : plus haut rôle détenu ; inconnu => −∞', () => {
    expect(topRolePosition(['r1', 'r2'], pos)).toBe(5);
    expect(topRolePosition(['zzz'], pos)).toBe(Number.NEGATIVE_INFINITY);
    expect(topRolePosition([], pos)).toBe(Number.NEGATIVE_INFINITY);
  });
  it('strictement inférieur uniquement (égal ou supérieur refusé)', () => {
    expect(canManageRole({ actorIsOwner: false, actorTopPosition: 5, targetPosition: 4 })).toBe(true);
    expect(canManageRole({ actorIsOwner: false, actorTopPosition: 5, targetPosition: 5 })).toBe(false);
    expect(canManageRole({ actorIsOwner: false, actorTopPosition: 5, targetPosition: 6 })).toBe(false);
  });
  it('un acteur sans rôle connu ne peut rien gérer', () => {
    expect(canManageRole({ actorIsOwner: false, actorTopPosition: Number.NEGATIVE_INFINITY, targetPosition: 0 })).toBe(false);
  });
  it("l'administrateur principal est hors hiérarchie", () => {
    expect(canManageRole({ actorIsOwner: true, actorTopPosition: Number.NEGATIVE_INFINITY, targetPosition: 99 })).toBe(true);
  });

  describe('permissionsLostByActor', () => {
    const grants = [
      { roleId: 'a', permission: 'dashboard.view' },
      { roleId: 'b', permission: 'dashboard.view' },
      { roleId: 'b', permission: 'profile.view' },
    ];
    it("rôle non détenu par l'acteur : aucune incidence", () => {
      expect(permissionsLostByActor({ actorRoleIds: ['a'], grantsBefore: grants, targetRoleId: 'b', targetPermissionsAfter: [] })).toEqual(
        [],
      );
    });
    it("retrait doublé par un autre rôle de l'acteur : aucune perte", () => {
      expect(
        permissionsLostByActor({
          actorRoleIds: ['a', 'b'],
          grantsBefore: grants,
          targetRoleId: 'b',
          targetPermissionsAfter: ['profile.view'],
        }),
      ).toEqual([]);
    });
    it("retrait d'une permission détenue uniquement via le rôle modifié : perte détectée", () => {
      expect(
        permissionsLostByActor({
          actorRoleIds: ['a', 'b'],
          grantsBefore: grants,
          targetRoleId: 'b',
          targetPermissionsAfter: ['dashboard.view'],
        }),
      ).toEqual(['profile.view']);
    });
    it('un ajout ne fait jamais perdre de permission', () => {
      expect(
        permissionsLostByActor({
          actorRoleIds: ['b'],
          grantsBefore: grants,
          targetRoleId: 'b',
          targetPermissionsAfter: ['dashboard.view', 'profile.view', 'admin.access'],
        }),
      ).toEqual([]);
    });
  });
});
