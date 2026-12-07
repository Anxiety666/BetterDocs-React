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
  /** Si présent : au moins UNE de ces permissions est exigée en plus de `requires`. */
  anyOf?: readonly PermissionKey[];
  section: 'general' | 'admin';
  icon:
    | 'dashboard'
    | 'coin'
    | 'bank'
    | 'trophy'
    | 'profile'
    | 'shield'
    | 'keys'
    | 'scroll'
    | 'members'
    | 'megaphone'
    | 'cog'
    | 'bot'
    | 'calendar';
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
    href: '/membres',
    label: 'Membres',
    description: 'Annuaire des membres du serveur : rôles, pseudos, statut.',
    requires: ['members.view'],
    section: 'general',
    icon: 'members',
  },
  {
    href: '/classement',
    label: 'Classement de rentabilité',
    description:
      'Classement des joueurs par rentabilité (rapporté ÷ dépensé), bénéfice net, argent rapporté ou dépensé, sur la période choisie.',
    requires: ['contributions.leaderboard.view'],
    section: 'general',
    icon: 'trophy',
  },
  {
    href: '/finances',
    label: 'Finances du clan',
    description: 'Bilan financier du clan : argent rapporté, argent dépensé, ratio global, meilleurs contributeurs.',
    requires: ['contributions.view'],
    section: 'general',
    icon: 'coin',
  },
  {
    href: '/banque',
    label: 'Banque du clan',
    description:
      'Trésorerie du clan : solde calculé, solde initial déclaré, recettes, dépenses, évolution, répartition par catégorie et historique.',
    requires: ['treasury.view'],
    section: 'general',
    icon: 'bank',
  },
  {
    href: '/annonces',
    label: 'Annonces',
    description: 'Annonces internes qui vous concernent.',
    requires: ['announcements.view'],
    section: 'general',
    icon: 'megaphone',
  },
  {
    href: '/operations',
    label: 'Opérations',
    description: 'Calendrier des opérations du clan : s’inscrire, voir les participants, consulter l’historique.',
    requires: ['events.view'],
    section: 'general',
    icon: 'calendar',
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
    href: '/admin/operations',
    label: 'Gestion des opérations',
    description: 'Créer, modifier et annuler les opérations du clan, marquer les présences, régler Discord.',
    requires: ['admin.access'],
    anyOf: ['events.create', 'events.update', 'events.manage'],
    section: 'admin',
    icon: 'calendar',
  },
  {
    href: '/admin/annonces',
    label: 'Gestion des annonces',
    description: 'Créer, modifier, programmer et archiver les annonces.',
    requires: ['admin.access'],
    anyOf: ['announcements.create', 'announcements.update', 'announcements.archive'],
    section: 'admin',
    icon: 'megaphone',
  },
  {
    href: '/admin/configuration',
    label: 'Configuration du site',
    description: "Nom, logo, couleur principale, message d'accueil.",
    requires: ['admin.access', 'settings.view'],
    section: 'admin',
    icon: 'cog',
  },
  {
    href: '/admin/confidentialite',
    label: 'Confidentialité et RGPD',
    description: 'Demandes des personnes, échéances légales, simulations d’effacement, conservation et purges.',
    requires: ['admin.access', 'privacy.manage'],
    section: 'admin',
    icon: 'shield',
  },
  {
    href: '/admin/bot',
    label: 'Bot et synchronisation',
    description: 'État du bot Discord et de la dernière synchronisation.',
    requires: ['admin.access', 'bot.status.view'],
    section: 'admin',
    icon: 'bot',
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

export function routeAnyOf(href: RoutePath): readonly PermissionKey[] | undefined {
  return (ROUTES.find((r) => r.href === href) as RouteDef | undefined)?.anyOf;
}

export function visibleRoutes(perms: ReadonlySet<PermissionKey>): RouteDef[] {
  return ROUTES.filter((r: RouteDef) => r.requires.every((p) => perms.has(p)) && (!r.anyOf || r.anyOf.some((p) => perms.has(p))));
}

/** Première page accessible (cible de la page d'accueil après connexion). */
export function firstAccessibleRoute(perms: ReadonlySet<PermissionKey>): string | null {
  return visibleRoutes(perms)[0]?.href ?? null;
}
