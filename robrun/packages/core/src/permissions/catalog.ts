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
