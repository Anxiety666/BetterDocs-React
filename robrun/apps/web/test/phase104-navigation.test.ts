import { describe, expect, it } from 'vitest';
import { PERMISSION_KEYS, type PermissionKey } from '@robrun/core';
import { NAV_GROUPS, ROUTES, visibleRoutes } from '@/lib/routes';

/** PHASE 10.4 — navigation : toute page autorisée doit apparaître dans le menu (aucune page accessible seulement par son URL). */
describe('10.4 — navigation', () => {
  it('chaque groupe de ROUTES est pris en charge par le menu, sans doublon', () => {
    const ids = NAV_GROUPS.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of ROUTES) expect(ids, `${r.href} : groupe « ${r.group} » absent du menu`).toContain(r.group);
  });

  it('chaque catégorie du menu contient au moins une page, et les pages d’administration vont dans des groupes d’administration', () => {
    for (const g of NAV_GROUPS)
      expect(
        ROUTES.some((r) => r.group === g.id),
        g.id,
      ).toBe(true);
    for (const r of ROUTES.filter((x) => x.section === 'admin'))
      expect(NAV_GROUPS.find((g) => g.id === r.group)?.admin, `${r.href} (admin)`).toBe(true);
  });

  it('avec tous les droits, toutes les pages sont visibles ; avec un droit, ses pages apparaissent', () => {
    const all = new Set<PermissionKey>(PERMISSION_KEYS);
    expect(visibleRoutes(all).map((r) => r.href)).toEqual(ROUTES.map((r) => r.href));
    const intel = visibleRoutes(new Set<PermissionKey>(['intel.view'])).map((r) => r.href);
    expect(intel).toContain('/renseignements');
    const auto = visibleRoutes(new Set<PermissionKey>(['admin.access', 'automation.view'])).map((r) => r.href);
    expect(auto).toEqual(expect.arrayContaining(['/admin', '/admin/automatisation']));
  });

  it('les pages à droit d’accès unique sont toutes déclarées (aucun doublon d’adresse)', () => {
    const hrefs = ROUTES.map((r) => r.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
});
