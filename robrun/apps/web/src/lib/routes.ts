import type { PermissionKey } from '@robrun/core';

/**
 * Table unique des routes privées et des permissions requises (TOUTES sont exigées).
 * Source de vérité commune : barre latérale (affichage) ET gardes de pages (contrôle serveur).
 * Masquer un lien n'est jamais une protection : chaque page appelle requirePage() avec cette même table.
 */
export interface RouteDef {
  href: string;
  label: string;
  description: string;
  requires: readonly PermissionKey[];
  section: 'general' | 'admin';
  icon: 'dashboard' | 'profile' | 'shield' | 'keys' | 'scroll';
}

export const ROUTES = [
  {
    href: '/tableau-de-bord',
    label: 'Tableau de bord',
    description: "Vue d'ensemble de votre espace privé.",
    requires: ['dashboard.view'],
    section: 'general',
    icon: 'dashboard',
  },
  {
    href: '/profil',
    label: 'Mon profil',
    description: 'Votre identité Discord, vos rôles et vos accès.',
    requires: ['profile.view'],
    section: 'general',
    icon: 'profile',
  },
  {
    href: '/admin',
    label: 'Administration',
    description: 'Espace réservé aux administrateurs.',
    requires: ['admin.access'],
    section: 'admin',
    icon: 'shield',
  },
  {
    href: '/admin/permissions',
    label: 'Permissions',
    description: 'Associer des permissions aux rôles Discord.',
    requires: ['admin.access', 'permissions.manage'],
    section: 'admin',
    icon: 'keys',
  },
  {
    href: '/admin/audit',
    label: "Journal d'audit",
    description: 'Historique des modifications de permissions.',
    requires: ['admin.access', 'audit.view'],
    section: 'admin',
    icon: 'scroll',
  },
] as const satisfies readonly RouteDef[];

export type RoutePath = (typeof ROUTES)[number]['href'];

export function routeRequirements(href: RoutePath): readonly PermissionKey[] {
  return ROUTES.find((r) => r.href === href)!.requires;
}

export function visibleRoutes(perms: ReadonlySet<PermissionKey>): RouteDef[] {
  return ROUTES.filter((r) => r.requires.every((p) => perms.has(p)));
}

/** Première page accessible (cible de la page d'accueil après connexion). */
export function firstAccessibleRoute(perms: ReadonlySet<PermissionKey>): string | null {
  return visibleRoutes(perms)[0]?.href ?? null;
}
