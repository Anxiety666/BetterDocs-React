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
  /** Catégorie d'affichage dans le menu (compréhensible par un nouveau membre). */
  group: 'home' | 'explore' | 'prepare' | 'clan' | 'help' | 'admin-content' | 'admin-access' | 'admin-site';
  /** Libellé court du menu, si différent du titre de la page. */
  navLabel?: string;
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
    | 'calendar'
    | 'bell'
    | 'info';
}

/** Catégories du menu, dans l'ordre d'affichage. Chaque `group` de ROUTES doit y figurer (test) : sinon la page n'apparaît pas dans le menu. */
export const NAV_GROUPS: readonly { id: RouteDef['group']; title: string; admin?: boolean }[] = [
  { id: 'home', title: 'Communauté' },
  { id: 'explore', title: 'Explorer' },
  { id: 'prepare', title: 'Préparer' },
  { id: 'clan', title: 'Clan et finances' },
  { id: 'help', title: 'Compte et aide' },
  { id: 'admin-content', title: 'Gérer le contenu', admin: true },
  { id: 'admin-access', title: 'Accès et sécurité', admin: true },
  { id: 'admin-site', title: 'Site et bot', admin: true },
];

/** Ordre d'affichage des pages dans leur catégorie (les autres suivent l'ordre de ROUTES). */
const NAV_RANK = [
  '/tableau-de-bord',
  '/annonces',
  '/notifications',
  '/commandement',
  '/operations',
  '/membres',
  '/progression',
  '/encyclopedie',
  '/academie',
  '/live',
  '/renseignements',
  '/zobium-intelligence',
  '/strategie',
  '/finances',
  '/classement',
  '/banque',
  '/corrections',
  '/sessions',
  '/profil',
  '/profil/atelier',
  '/aide',
];
export function navItems(routes: readonly RouteDef[], group: RouteDef['group']): RouteDef[] {
  const rank = (h: string) => {
    const i = NAV_RANK.indexOf(h);
    return i === -1 ? 999 : i;
  };
  return routes.filter((r) => r.group === group).sort((a, b) => rank(a.href) - rank(b.href));
}

export const ROUTES = [
  {
    href: '/tableau-de-bord',
    label: 'Tableau de bord',
    description: "Vue d'ensemble de votre espace privé.",
    requires: ['dashboard.view'],
    section: 'general',
    group: 'home',
    icon: 'dashboard',
  },
  {
    href: '/notifications',
    label: 'Notifications',
    description: 'Vos notifications du site : non lues, historique, filtres par catégorie, préférences et horaires silencieux.',
    requires: ['dashboard.view'],
    section: 'general',
    group: 'home',
    icon: 'bell',
  },
  {
    href: '/en-partie',
    label: 'En partie',
    description: 'Écran de poche pour jouer : prochaine opération, chronomètres, aide-mémoire et accès rapides, sur un seul écran.',
    requires: ['dashboard.view'],
    section: 'general',
    group: 'home',
    icon: 'calendar',
  },
  {
    href: '/membres',
    label: 'Membres',
    description: 'Annuaire des membres du serveur : rôles, pseudos, statut.',
    requires: ['members.view'],
    section: 'general',
    group: 'home',
    navLabel: 'Annuaire des membres',
    icon: 'members',
  },
  {
    href: '/classement',
    label: 'Classement de rentabilité',
    description:
      'Classement des joueurs par rentabilité (rapporté ÷ dépensé), bénéfice net, argent rapporté ou dépensé, sur la période choisie.',
    requires: ['contributions.leaderboard.view'],
    section: 'general',
    group: 'clan',
    navLabel: 'Classement des joueurs',
    icon: 'trophy',
  },
  {
    href: '/finances',
    label: 'Finances du clan',
    description: 'Bilan financier du clan : argent rapporté, argent dépensé, ratio global, meilleurs contributeurs.',
    requires: ['contributions.view'],
    section: 'general',
    group: 'clan',
    navLabel: 'Finances du clan',
    icon: 'coin',
  },
  {
    href: '/banque',
    label: 'Banque du clan',
    description:
      'Trésorerie du clan : solde calculé, solde initial déclaré, recettes, dépenses, évolution, répartition par catégorie et historique.',
    requires: ['treasury.view'],
    section: 'general',
    group: 'clan',
    navLabel: 'Banque et trésorerie',
    icon: 'bank',
  },
  {
    href: '/corrections',
    label: 'Corrections financières',
    description: 'Ajouter, retirer, corriger, annuler ou refaire une écriture financière, avec aperçu, motif et historique.',
    requires: [],
    anyOf: ['corrections.view', 'corrections.apply'],
    section: 'general',
    group: 'clan',
    navLabel: 'Corrections financières',
    icon: 'scroll',
  },
  {
    href: '/sessions',
    label: 'Sessions de jeu',
    description: 'Sessions de jeu successives du clan (un serveur = une session) : archives en lecture seule, statistiques et comparaison.',
    requires: ['sessions.view'],
    section: 'general',
    group: 'clan',
    navLabel: 'Sessions et archives',
    icon: 'scroll',
  },
  {
    href: '/annonces',
    label: 'Annonces',
    description: 'Annonces internes qui vous concernent.',
    requires: ['announcements.view'],
    section: 'general',
    group: 'home',
    icon: 'megaphone',
  },
  {
    href: '/commandement',
    label: 'COMMAND CENTER',
    description:
      'Le centre de commandement du clan : opérations à venir et état de préparation, calendrier, disponibilités déclarées, escouades, missions et préparation du Wipe. Une escouade ou une mission ne donne jamais de droit ni de rôle Discord.',
    requires: ['events.view'],
    section: 'general',
    group: 'home',
    navLabel: 'COMMAND CENTER',
    icon: 'shield',
  },
  {
    href: '/operations',
    label: 'Opérations',
    description: 'Calendrier des opérations du clan : s’inscrire, voir les participants, consulter l’historique.',
    requires: ['events.view'],
    section: 'general',
    group: 'home',
    icon: 'calendar',
  },
  {
    href: '/zobium-intelligence',
    label: 'ZOBIUM INTELLIGENCE',
    description:
      'L’assistant du clan : posez vos questions sur ROB RUN en français, il croise les fiches de l’encyclopédie, calcule (armes, véhicules, braquages) et cite ses sources. Assistant à règles, sans modèle de langage.',
    requires: ['wiki.view'],
    section: 'general',
    group: 'prepare',
    navLabel: 'ZOBIUM INTELLIGENCE',
    icon: 'bot',
  },
  {
    href: '/strategie',
    label: 'ZOBIUM STRATEGY',
    description:
      'Centre de stratégie : comparateur d’armes et de véhicules, rentabilité, planificateur de braquage, équipement, progression et début de Wipe. Calculs exacts à partir des fiches publiées, hypothèses affichées, aucune donnée inventée.',
    requires: ['wiki.view'],
    section: 'general',
    group: 'prepare',
    navLabel: 'ZOBIUM STRATEGY',
    icon: 'trophy',
  },
  {
    href: '/progression',
    label: 'PROGRESSION',
    description:
      'Votre niveau, vos trophées, vos titres, vos défis et les objectifs du clan. Une progression qui récompense ce que vous faites réellement : aucun rôle Discord ni droit n’est jamais attribué.',
    requires: ['profile.view'],
    section: 'general',
    group: 'home',
    navLabel: 'PROGRESSION',
    icon: 'trophy',
  },
  {
    href: '/academie',
    label: 'ZOBIUM ACADEMY',
    description:
      'Cinq parcours pour progresser dans ROB RUN, de la recrue au commandement : modules courts, objectifs, astuces, listes de contrôle et quiz corrigés. Suivi facultatif, aucun rôle Discord attribué.',
    requires: ['wiki.view'],
    section: 'general',
    group: 'explore',
    navLabel: 'ZOBIUM ACADEMY',
    icon: 'scroll',
  },
  {
    href: '/encyclopedie',
    label: 'Encyclopédie ROB RUN',
    description:
      'Objets, clés, armes, braquages et guides du jeu, avec sources, date de vérification et niveau de fiabilité. Recherche tolérante aux fautes, favoris et consultation confortable sur téléphone.',
    requires: ['wiki.view'],
    section: 'general',
    group: 'explore',
    navLabel: 'Encyclopédie',
    icon: 'scroll',
  },
  {
    href: '/live',
    label: 'ZOBIUM LIVE',
    description:
      'Le jeu en direct : à la une, ouvertures de serveurs avec compte à rebours, mises à jour, actualités et fiches publiées, avec leurs sources et dates de vérification.',
    requires: ['intel.view'],
    section: 'general',
    group: 'explore',
    navLabel: 'ZOBIUM LIVE',
    icon: 'megaphone',
  },
  {
    href: '/renseignements',
    label: 'Renseignements',
    description:
      'Le jeu en un coup d’œil : joueurs connectés, serveurs, serveur du clan, Wipe estimé, actualités et fiches du jeu (données publiques MetaForge et Steam).',
    requires: ['intel.view'],
    section: 'general',
    group: 'explore',
    navLabel: 'Renseignements',
    icon: 'info',
  },
  {
    href: '/aide',
    label: 'Aide et guide',
    navLabel: 'Aide',
    description: 'Comprendre le site : à quoi sert chaque page, les mots employés, les questions fréquentes.',
    requires: [],
    section: 'general',
    group: 'help',
    icon: 'info',
  },
  {
    href: '/profil',
    label: 'Mon profil',
    description: 'Votre identité Discord, vos rôles et vos accès.',
    requires: ['profile.view'],
    section: 'general',
    group: 'help',
    icon: 'profile',
  },
  {
    href: '/profil/atelier',
    label: 'Atelier d’identité',
    description:
      'Personnalisez votre carte de joueur : bannière, cadre, couleur, titre, vitrine et préférences. Parcourez votre collection de cosmétiques. Aucun changement n’est enregistré avant votre validation.',
    requires: ['profile.view'],
    section: 'general',
    group: 'help',
    navLabel: 'Atelier d’identité',
    icon: 'profile',
  },
  {
    href: '/admin',
    label: 'Administration',
    description: 'Espace réservé aux administrateurs.',
    requires: ['admin.access'],
    section: 'admin',
    group: 'admin-content',
    navLabel: 'Centre d’administration',
    icon: 'shield',
  },
  {
    href: '/admin/permissions',
    label: 'Permissions',
    description: 'Associer des permissions aux rôles Discord.',
    requires: ['admin.access', 'permissions.manage'],
    section: 'admin',
    group: 'admin-access',
    icon: 'keys',
  },
  {
    href: '/admin/operations',
    label: 'Gestion des opérations',
    description: 'Créer, modifier et annuler les opérations du clan, marquer les présences, régler Discord.',
    requires: ['admin.access'],
    anyOf: ['events.create', 'events.update', 'events.manage'],
    section: 'admin',
    group: 'admin-content',
    icon: 'calendar',
  },
  {
    href: '/admin/commandement',
    label: 'Réglages du COMMAND CENTER',
    description:
      'Places par défaut, nombre d’opérations aux inscriptions ouvertes, longueur des séries et taille des escouades. Ne donne aucun droit et ne touche à aucune donnée existante.',
    requires: ['admin.access', 'events.manage'],
    section: 'admin',
    group: 'admin-content',
    navLabel: 'Réglages du QG',
    icon: 'calendar',
  },
  {
    href: '/admin/depart-collectif',
    label: 'Départ collectif du clan',
    description:
      'Planifier le prochain départ du clan (date, heure, serveur), suivre les réponses, régler le salon Discord et les rappels. Ne lance aucun Wipe et ne touche pas aux finances.',
    requires: ['admin.access', 'departures.plan'],
    section: 'admin',
    group: 'admin-content',
    navLabel: 'Départ collectif',
    icon: 'calendar',
  },
  {
    href: '/admin/annonces',
    label: 'Gestion des annonces',
    description: 'Créer, modifier, programmer et archiver les annonces.',
    requires: ['admin.access'],
    anyOf: ['announcements.create', 'announcements.update', 'announcements.archive'],
    section: 'admin',
    group: 'admin-content',
    icon: 'megaphone',
  },
  {
    href: '/admin/configuration',
    label: 'Configuration du site',
    description: "Nom, logo, couleur principale, message d'accueil.",
    requires: ['admin.access', 'settings.view'],
    section: 'admin',
    group: 'admin-site',
    navLabel: 'Réglages du site',
    icon: 'cog',
  },
  {
    href: '/admin/discord',
    label: 'DISCORD CONTROL CENTER',
    description:
      'Lire les salons du serveur à la demande et publier sous l’identité d’El Zobbot : réponses, embeds, pièces jointes, brouillons et journal attribué.',
    requires: ['admin.access', 'discord.channels.view'],
    section: 'admin',
    group: 'admin-site',
    navLabel: 'Discord',
    icon: 'cog',
  },
  {
    href: '/admin/discord/diagnostic',
    label: 'Diagnostic du centre Discord',
    description:
      'Vérifier sans rien envoyer pourquoi l’envoi depuis le site fonctionne ou non : jeton du bot, serveur, droits, intents, liaison avec le bot, automatisations, base de données et dernières erreurs, avec la marche à suivre pour chaque problème.',
    requires: ['admin.access', 'discord.channels.view', 'discord.settings.manage'],
    section: 'admin',
    group: 'admin-site',
    navLabel: 'Diagnostic Discord',
    icon: 'cog',
  },
  {
    href: '/admin/autopilot',
    label: 'SMART AUTOPILOT',
    description:
      'Analyser le serveur Discord, proposer un plan d’installation personnalisé, créer les salons manquants et configurer toutes les automatisations en quelques clics, avec sauvegarde et restauration.',
    requires: ['admin.access', 'automation.view', 'discord.channels.manage'],
    section: 'admin',
    group: 'admin-site',
    navLabel: 'Autopilot',
    icon: 'bot',
  },
  {
    href: '/admin/serveur',
    label: 'DISCORD SERVER MANAGER',
    description:
      'Administrer le serveur depuis le site : rôles et permissions, salons et catégories, accueil, tickets, recrutement, salons vocaux temporaires, statistiques et sauvegardes de configuration.',
    requires: ['admin.access'],
    anyOf: [
      'discord.roles.view',
      'discord.channels.manage',
      'discord.welcome.manage',
      'discord.tickets.view',
      'discord.recruitment.view',
      'discord.voice.manage',
      'discord.stats.view',
      'discord.backup.view',
    ],
    section: 'admin',
    group: 'admin-site',
    navLabel: 'Serveur Discord',
    icon: 'shield',
  },
  {
    href: '/admin/moderation',
    label: 'Centre de modération',
    description:
      'Signalements internes, avertissements, exclusions temporaires, expulsions et bannissements avec confirmation, hiérarchie des rôles et historique attribué.',
    requires: ['admin.access', 'discord.moderation.view'],
    section: 'admin',
    group: 'admin-site',
    navLabel: 'Modération',
    icon: 'cog',
  },
  {
    href: '/admin/automatisation',
    label: 'Centre d’automatisation',
    description:
      'Bilans, rapports, rappels et alertes automatiques sur Discord : activation, horaires, seuils, salons, test et historique.',
    requires: ['admin.access', 'automation.view'],
    section: 'admin',
    group: 'admin-site',
    navLabel: 'Automatisations',
    icon: 'cog',
  },
  {
    href: '/admin/automatisation/studio',
    label: 'Atelier SMART',
    description:
      'Supervision des automatisations, conditions ET/OU, simulation, historique expliqué, atelier de messages Discord avec aperçu, import et export.',
    requires: ['admin.access', 'automation.view'],
    section: 'admin',
    group: 'admin-site',
    navLabel: 'Atelier SMART',
    icon: 'cog',
  },
  {
    href: '/admin/rappels',
    label: 'Rappels privés aux membres',
    description:
      'Inviter par message privé les membres qui n’ont jamais utilisé le site : sélection, aperçu, envoi, rappels automatiques et historique.',
    requires: ['admin.access', 'reminders.manage', 'members.view'],
    section: 'admin',
    group: 'admin-site',
    navLabel: 'Rappels privés',
    icon: 'megaphone',
  },
  {
    href: '/admin/encyclopedie',
    label: 'Gestion de l’encyclopédie',
    description:
      'Rédiger, corriger, publier et archiver les fiches de l’encyclopédie ; consulter l’historique des modifications et relancer l’import des données du jeu.',
    requires: ['wiki.edit'],
    section: 'admin',
    group: 'admin-site',
    navLabel: 'Encyclopédie',
    icon: 'scroll',
  },
  {
    href: '/admin/progression',
    label: 'Gestion de la progression',
    description:
      'Règles d’expérience, défis, objectifs collectifs, saisons, reprise historique, corrections motivées et détection d’abus. Tout est désactivé par défaut ; aucun rôle Discord n’est jamais modifié.',
    requires: ['settings.view'],
    section: 'admin',
    group: 'admin-site',
    navLabel: 'Progression',
    icon: 'trophy',
  },
  {
    href: '/admin/identite',
    label: 'Gestion de l’identité',
    description:
      'Catalogue des cosmétiques (cadres, bannières, couleurs, titres), conditions de déblocage, éléments retirés, usage anonymisé et incohérences. Un cosmétique ne donne jamais de permission ni de rôle Discord.',
    requires: ['settings.view'],
    section: 'admin',
    group: 'admin-site',
    navLabel: 'Identité',
    icon: 'trophy',
  },
  {
    href: '/admin/academie',
    label: 'Gestion de l’académie',
    description:
      'Créer et corriger les modules des cinq parcours, relire les propositions des membres (astuces, corrections, questions) et publier. Les brouillons ne sont visibles que du staff.',
    requires: ['wiki.edit'],
    section: 'admin',
    group: 'admin-site',
    navLabel: 'Académie',
    icon: 'scroll',
  },
  {
    href: '/admin/veille',
    label: 'Veille des données du jeu',
    description:
      'ZOBIUM LIVE : rafraîchir les données MetaForge de façon contrôlée, comparer l’ancien et le nouveau, valider chaque nouveauté et revérifier les fiches douteuses. Rien n’est publié sans validation.',
    requires: ['wiki.edit'],
    section: 'admin',
    group: 'admin-site',
    navLabel: 'Veille du jeu',
    icon: 'info',
  },
  {
    href: '/admin/ressources',
    label: 'Ressources du jeu',
    description:
      'Catalogue central des objets du jeu : combien ont une image autorisée, associations incertaines, licences à vérifier. Proposer, valider ou rejeter une image ; rien n’est téléchargé ni affiché sans licence décrite.',
    requires: ['wiki.edit'],
    section: 'admin',
    group: 'admin-site',
    navLabel: 'Ressources du jeu',
    icon: 'info',
  },
  {
    href: '/admin/wipe',
    label: 'Wipe (changement de serveur)',
    description: 'Clôturer la session de jeu et repartir de zéro : administrateurs principaux, validation par un second administrateur.',
    requires: ['admin.access', 'sessions.view'],
    section: 'admin',
    group: 'admin-site',
    navLabel: 'Wipe (nouveau serveur)',
    icon: 'shield',
  },
  {
    href: '/admin/confidentialite',
    label: 'Confidentialité et RGPD',
    description: 'Demandes des personnes, échéances légales, simulations d’effacement, conservation et purges.',
    requires: ['admin.access', 'privacy.manage'],
    section: 'admin',
    group: 'admin-access',
    navLabel: 'Données personnelles (RGPD)',
    icon: 'shield',
  },
  {
    href: '/admin/bot',
    label: 'Bot et synchronisation',
    description: 'État du bot Discord et de la dernière synchronisation.',
    requires: ['admin.access', 'bot.status.view'],
    section: 'admin',
    group: 'admin-site',
    navLabel: 'Bot Discord',
    icon: 'bot',
  },
  {
    href: '/admin/sante',
    label: 'Centre de supervision',
    description: 'Santé du site, du bot, de la base et des sauvegardes, avec les actions recommandées.',
    requires: ['admin.access', 'bot.status.view'],
    section: 'admin',
    group: 'admin-site',
    navLabel: 'Supervision',
    icon: 'shield',
  },
  {
    href: '/admin/audit',
    label: "Journal d'audit",
    description: 'Historique des modifications de permissions.',
    requires: ['admin.access', 'audit.view'],
    section: 'admin',
    group: 'admin-access',
    navLabel: 'Journal d’audit',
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
  return visibleRoutes(perms).find((r) => r.href !== '/aide')?.href ?? null; // l'aide seule n'est pas une destination
}

/**
 * Page « parente » d'une route imbriquée (ex. `/admin/automatisation/studio` → `/admin/automatisation`, `/admin/permissions` → `/admin`),
 * pour le lien de retour. `null` pour une page de premier niveau. Ne regarde que la table des routes : aucun droit n'est supposé ici
 * (l'appelant vérifie que la page parente est visible pour le membre).
 */
export function parentRoute(href: string): RouteDef | null {
  const parts = href.split('/').filter(Boolean);
  while (parts.length > 1) {
    parts.pop();
    const candidate = `/${parts.join('/')}`;
    const found = ROUTES.find((r) => r.href === candidate);
    if (found) return found;
  }
  return null;
}
