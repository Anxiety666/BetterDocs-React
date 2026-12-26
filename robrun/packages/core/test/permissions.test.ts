import { describe, expect, it } from 'vitest';
import {
  PERMISSION_DEFINITIONS,
  PERMISSION_KEYS,
  computeEffectivePermissions,
  diffPermissions,
  explainPermissions,
  forbiddenChanges,
  groupPermissionsByKind,
  hasAllPermissions,
  isPermissionKey,
  isSensitive,
  type PermissionKey,
} from '../src';

describe('catalogue de permissions', () => {
  it('contient les permissions initiales demandées', () => {
    for (const key of ['dashboard.view', 'profile.view', 'admin.access', 'permissions.manage', 'audit.view']) {
      expect(isPermissionKey(key)).toBe(true);
    }
  });
  it('a des clés uniques au format ressource.action', () => {
    expect(new Set(PERMISSION_KEYS).size).toBe(PERMISSION_KEYS.length);
    for (const d of PERMISSION_DEFINITIONS) expect(d.key).toMatch(/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9_-]*){1,2}$/);
  });
  it('couvre consultation et administration, et regroupe par type', () => {
    const kinds = groupPermissionsByKind().map((g) => g.kind);
    expect(kinds).toContain('view');
    expect(kinds).toContain('admin');
  });
  it("traite l'administration comme sensible, pas la consultation du tableau de bord", () => {
    expect(isSensitive('permissions.manage')).toBe(true);
    expect(isSensitive('admin.access')).toBe(true);
    expect(isSensitive('dashboard.view')).toBe(false);
  });
  it('rejette les valeurs inconnues ou non textuelles', () => {
    expect(isPermissionKey('nimportequoi')).toBe(false);
    expect(isPermissionKey(42)).toBe(false);
    expect(isPermissionKey('__proto__')).toBe(false);
  });
});

describe('calcul des permissions effectives', () => {
  const grants = [
    { roleId: 'A', permission: 'dashboard.view' },
    { roleId: 'B', permission: 'profile.view' },
    { roleId: 'B', permission: 'audit.view' },
    { roleId: 'C', permission: 'permissions.manage' },
  ];
  it('refuse tout par défaut', () => {
    expect(computeEffectivePermissions({ roleIds: [], grants }).size).toBe(0);
    expect(computeEffectivePermissions({ roleIds: ['Z'], grants }).size).toBe(0);
    expect(computeEffectivePermissions({ roleIds: ['A'], grants: [] }).size).toBe(0);
  });
  it('cumule les permissions de plusieurs rôles', () => {
    const p = computeEffectivePermissions({ roleIds: ['A', 'B'], grants });
    expect([...p].sort()).toEqual(['audit.view', 'dashboard.view', 'profile.view']);
  });
  it("n'utilise que les IDs de rôle : un nom de rôle ne confère rien", () => {
    expect(computeEffectivePermissions({ roleIds: ['Admin'], grants: [{ roleId: 'A', permission: 'admin.access' }] }).size).toBe(0);
  });
  it('ignore les permissions absentes du catalogue', () => {
    const p = computeEffectivePermissions({ roleIds: ['A'], grants: [{ roleId: 'A', permission: 'super.power' }] });
    expect(p.size).toBe(0);
  });
  it("accorde tout le catalogue à l'administrateur principal", () => {
    expect(computeEffectivePermissions({ roleIds: [], grants: [], isOwner: true }).size).toBe(PERMISSION_KEYS.length);
  });
  it('hasAllPermissions exige chaque permission', () => {
    const p = new Set<PermissionKey>(['dashboard.view']);
    expect(hasAllPermissions(p, ['dashboard.view'])).toBe(true);
    expect(hasAllPermissions(p, ['dashboard.view', 'admin.access'])).toBe(false);
  });
  it("explique l'origine de chaque permission", () => {
    const e = explainPermissions({ roleIds: ['A', 'B'], grants: [...grants, { roleId: 'B', permission: 'dashboard.view' }] });
    expect(e.get('dashboard.view')?.roleIds.sort()).toEqual(['A', 'B']);
  });
});

describe('délégation (anti-élévation)', () => {
  it('calcule la différence', () => {
    expect(diffPermissions(['dashboard.view', 'inconnue'], ['dashboard.view', 'audit.view'])).toEqual({ add: ['audit.view'], remove: [] });
    expect(diffPermissions(['dashboard.view'], [])).toEqual({ add: [], remove: ['dashboard.view'] });
  });
  it("interdit d'accorder ou de retirer une permission que l'on ne détient pas", () => {
    const actor = new Set<PermissionKey>(['permissions.manage', 'dashboard.view']);
    expect(forbiddenChanges({ add: ['dashboard.view'], remove: [] }, actor)).toEqual([]);
    expect(forbiddenChanges({ add: ['admin.access'], remove: [] }, actor)).toEqual(['admin.access']);
    expect(forbiddenChanges({ add: [], remove: ['audit.view'] }, actor)).toEqual(['audit.view']);
  });
});
