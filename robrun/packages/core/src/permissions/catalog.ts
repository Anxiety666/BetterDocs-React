/**
 * Catalogue central des permissions du site.
 *
 * Convention de nommage : `<ressource>.<action>` en minuscules ; actions normalisées :
 *   view (consultation) · create (création) · update (modification) · delete (suppression)
 *   · manage / access (administration).
 *
 * AJOUTER UNE PERMISSION = ajouter une entrée ci-dessous. Rien d'autre à modifier : le RBAC, l'API
 * d'administration et l'interface (matrice de permissions) se basent sur ce catalogue. Les droits accordés
 * sont stockés sous forme de chaînes ; une clé inconnue du catalogue est ignorée (donc refusée).
 */

export const PERMISSION_KINDS = ['view', 'create', 'update', 'delete', 'admin'] as const;
export type PermissionKind = (typeof PERMISSION_KINDS)[number];

export const KIND_LABELS: Record<PermissionKind, string> = {
  view: 'Consultation',
  create: 'Création',
  update: 'Modification',
  delete: 'Suppression',
  admin: 'Administration',
};

export interface PermissionDefinition {
  readonly key: string;
  readonly kind: PermissionKind;
  readonly label: string;
  readonly description: string;
  /**
   * Une permission sensible impose une vérification de rôles très récente (ou en direct auprès de Discord)
   * et n'est jamais tolérée sur des données périmées si Discord est injoignable.
   */
  readonly sensitive: boolean;
}

export const PERMISSION_DEFINITIONS = [
  {
    key: 'dashboard.view',
    kind: 'view',
    label: 'Voir le tableau de bord',
    description: "Accès au tableau de bord de l'espace privé.",
    sensitive: false,
  },
  { key: 'profile.view', kind: 'view', label: 'Voir son profil', description: 'Accès à sa propre page de profil.', sensitive: false },
  {
    key: 'admin.access',
    kind: 'admin',
    label: "Accéder à l'administration",
    description: "Accès à l'espace d'administration (nécessaire en plus de la permission propre à chaque page d'administration).",
    sensitive: true,
  },
  {
    key: 'permissions.manage',
    kind: 'admin',
    label: 'Gérer les permissions',
    description: 'Associer des permissions du site aux rôles Discord et consulter les permissions effectives des membres.',
    sensitive: true,
  },
  {
    key: 'audit.view',
    kind: 'view',
    label: "Consulter le journal d'audit",
    description: "Consulter l'historique des modifications de permissions et des actions administratives.",
    sensitive: true,
  },
  {
    key: 'members.view',
    kind: 'view',
    label: 'Voir la liste des membres',
    description: 'Consulter la liste des membres du serveur (avatar, pseudos, rôles, statut sur le serveur).',
    sensitive: false,
  },
  {
    key: 'members.details.view',
    kind: 'view',
    label: 'Voir le détail des membres',
    description:
      'Voir les données personnelles détaillées : identifiant Discord, dates de connexion au site, date d’arrivée, permissions effectives.',
    sensitive: true,
  },
  {
    key: 'profile.update',
    kind: 'update',
    label: 'Modifier son profil',
    description: 'Renseigner son pseudo ROB RUN (déclaratif) et sa courte présentation.',
    sensitive: true,
  },
  {
    key: 'announcements.view',
    kind: 'view',
    label: 'Voir les annonces',
    description: 'Lire les annonces internes qui visent ses rôles (ou tout le monde).',
    sensitive: false,
  },
  {
    key: 'announcements.create',
    kind: 'create',
    label: 'Créer des annonces',
    description: 'Rédiger et publier des annonces internes, ciblées ou non par rôle.',
    sensitive: true,
  },
  {
    key: 'announcements.update',
    kind: 'update',
    label: 'Modifier des annonces',
    description: 'Modifier les annonces existantes (texte, importance, épinglage, dates, rôles visés) et voir celles de tous les rôles.',
    sensitive: true,
  },
  {
    key: 'announcements.archive',
    kind: 'update',
    label: 'Archiver des annonces',
    description: 'Archiver ou restaurer des annonces (elles ne sont jamais supprimées).',
    sensitive: true,
  },
  {
    key: 'settings.view',
    kind: 'view',
    label: 'Voir la configuration du site',
    description: "Consulter les réglages d'affichage du site (nom, logo, couleur, messages).",
    sensitive: true,
  },
  {
    key: 'settings.manage',
    kind: 'admin',
    label: 'Gérer la configuration du site',
    description: "Modifier le nom, le logo, la couleur principale, le message d'accueil et la description du serveur.",
    sensitive: true,
  },
  {
    key: 'bot.status.view',
    kind: 'view',
    label: "Voir l'état du bot",
    description: "Consulter l'état du bot et de la synchronisation Discord (signal de vie, dernière synchronisation, dernière erreur).",
    sensitive: true,
  },
  {
    key: 'contributions.view',
    kind: 'view',
    label: 'Voir les contributions (totaux)',
    description:
      'Voir, pour chaque membre, le montant total donné, le nombre de contributions et la dernière contribution (argent virtuel du jeu). Lecture seule, y compris pour son propre compte.',
    sensitive: true,
  },
  {
    key: 'contributions.history.view',
    kind: 'view',
    label: "Voir l'historique des contributions",
    description:
      "Voir l'historique détaillé de chaque membre : montant et date de chaque don, commentaire, auteur de l'enregistrement, annulations et corrections. Lecture seule.",
    sensitive: true,
  },
  {
    key: 'contributions.leaderboard.view',
    kind: 'view',
    label: 'Voir le classement des contributeurs',
    description: 'Voir le classement général, hebdomadaire, mensuel ou par période, avec le total et le nombre de dons de chaque membre.',
    sensitive: true,
  },
  {
    key: 'contributions.create',
    kind: 'create',
    label: 'Enregistrer des contributions',
    description:
      "Enregistrer un don d'un membre moins élevé que soi dans la hiérarchie (jamais pour soi-même, sauf l'administrateur principal).",
    sensitive: true,
  },
  {
    key: 'contributions.correct',
    kind: 'update',
    label: 'Corriger ou annuler des contributions',
    description:
      "Corriger ou annuler une contribution avec un motif (jamais supprimée : l'original est conservé). Exige de pouvoir consulter l'historique ; impossible sur ses propres contributions et sur celles d'un membre de rang égal ou supérieur.",
    sensitive: true,
  },
] as const satisfies readonly PermissionDefinition[];

export type PermissionKey = (typeof PERMISSION_DEFINITIONS)[number]['key'];

export const PERMISSION_KEYS: readonly PermissionKey[] = PERMISSION_DEFINITIONS.map((p) => p.key);

const BY_KEY: ReadonlyMap<string, PermissionDefinition> = new Map(PERMISSION_DEFINITIONS.map((p) => [p.key, p]));

export function isPermissionKey(value: unknown): value is PermissionKey {
  return typeof value === 'string' && BY_KEY.has(value);
}

export function getPermissionDefinition(key: string): PermissionDefinition | undefined {
  return BY_KEY.get(key);
}

export function isSensitive(key: PermissionKey): boolean {
  return BY_KEY.get(key)?.sensitive ?? true; // par prudence, l'inconnu est traité comme sensible
}

/** Permissions regroupées par type d'action, dans l'ordre d'affichage. */
export function groupPermissionsByKind(): { kind: PermissionKind; label: string; permissions: PermissionDefinition[] }[] {
  return PERMISSION_KINDS.map((kind) => ({
    kind,
    label: KIND_LABELS[kind],
    permissions: PERMISSION_DEFINITIONS.filter((p) => p.kind === kind),
  })).filter((g) => g.permissions.length > 0);
}
