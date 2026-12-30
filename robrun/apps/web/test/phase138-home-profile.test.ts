import { describe, expect, it } from 'vitest';
import { PERMISSION_KEYS, type PermissionKey } from '@robrun/core';
import { homeProfile, officerActions, staffActions } from '@/lib/home-profile';
import { visibleRoutes } from '@/lib/routes';

const set = (...p: PermissionKey[]) => new Set<PermissionKey>(p);

/** PHASE 13.8 — accueil selon le rôle : profil déduit des droits, actions limitées aux pages autorisées. */
describe('13.8 — accueil par profil', () => {
  it('sans accès à l’administration, le profil est « membre » et aucune action de responsable n’est proposée', () => {
    const perms = set('dashboard.view', 'profile.view', 'events.view');
    expect(homeProfile(perms)).toBe('member');
    expect(staffActions(perms)).toEqual([]);
  });

  it('avec l’accès à l’administration, le profil est « responsable »', () => {
    expect(homeProfile(set('dashboard.view', 'admin.access'))).toBe('staff');
  });

  it('chaque action proposée correspond à une page que les droits ouvrent déjà (jamais de lien inutilisable)', () => {
    const all = new Set<PermissionKey>(PERMISSION_KEYS);
    const allowed = new Set(visibleRoutes(all).map((r) => r.href));
    for (const a of staffActions(all, 20)) expect(allowed.has(a.href), a.href).toBe(true);
    const few = set('dashboard.view', 'admin.access', 'announcements.view');
    const ok = new Set(visibleRoutes(few).map((r) => r.href));
    for (const a of staffActions(few, 20)) expect(ok.has(a.href), a.href).toBe(true);
  });

  it('un officier (organise des opérations, sans accès à l’administration) a son propre profil, limité à ses droits', () => {
    const perms = set('dashboard.view', 'events.view', 'events.update', 'members.view');
    expect(homeProfile(perms)).toBe('officer');
    const ok = new Set(visibleRoutes(perms).map((r) => r.href));
    const actions = officerActions(perms, 20);
    expect(actions.length).toBeGreaterThan(0);
    for (const a of actions) expect(ok.has(a.href), a.href).toBe(true);
    expect(actions.some((a) => a.href === '/finances')).toBe(false);
  });

  it('le nombre d’actions est borné', () => {
    expect(staffActions(new Set<PermissionKey>(PERMISSION_KEYS), 4).length).toBeLessThanOrEqual(4);
  });
});

describe('13.8 — retour vers la page parente', () => {
  it('une page imbriquée a pour parent la route la plus proche ; une page de premier niveau n’en a pas', async () => {
    const { parentRoute } = await import('@/lib/routes');
    expect(parentRoute('/admin/permissions')?.href).toBe('/admin');
    expect(parentRoute('/admin/automatisation/studio')?.href).toBe('/admin/automatisation');
    expect(parentRoute('/tableau-de-bord')).toBeNull();
    expect(parentRoute('/admin')).toBeNull();
  });
});
