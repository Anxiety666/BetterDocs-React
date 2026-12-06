import { PERMISSION_DEFINITIONS, PERMISSION_KEYS, isPermissionKey, type PermissionKey } from './catalog';

/**
 * Modèles de permissions (phase 3) : « Membre », « Capitaine », « Fondateur ».
 *
 * Un modèle N'ACCORDE RIEN par lui-même et n'est lié à aucun rôle Discord tant qu'un administrateur ne l'a pas appliqué
 * explicitement à un rôle existant (la copie passe par `setRolePermissions` : hiérarchie, anti-élévation, audit).
 * Aucun rôle n'est créé sur Discord. Les valeurs ci-dessous sont les valeurs PAR DÉFAUT ; l'administrateur peut les modifier.
 */
export const TEMPLATE_KEYS = ['membre', 'capitaine', 'fondateur'] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

export function isTemplateKey(value: unknown): value is TemplateKey {
  return typeof value === 'string' && (TEMPLATE_KEYS as readonly string[]).includes(value);
}

export interface TemplateDefinition {
  key: TemplateKey;
  label: string;
  description: string;
}

export const TEMPLATE_DEFINITIONS: readonly TemplateDefinition[] = [
  {
    key: 'membre',
    label: 'Membre',
    description:
      'Consultation uniquement : espace, membres, annonces, finances des joueurs (argent rapporté et dépensé), historique et classements.',
  },
  {
    key: 'capitaine',
    label: 'Capitaine',
    description: 'Droits du Membre, plus enregistrement et correction de l’argent rapporté et dépensé.',
  },
  { key: 'fondateur', label: 'Fondateur', description: 'Toutes les permissions du catalogue, administration comprise.' },
];

/** Permissions du modèle « Membre » : exclusivement des droits de consultation. */
const MEMBER_DEFAULTS: readonly PermissionKey[] = [
  'dashboard.view',
  'profile.view',
  'members.view',
  'announcements.view',
  'contributions.view',
  'contributions.history.view',
  'contributions.leaderboard.view',
];

const CAPTAIN_EXTRA: readonly PermissionKey[] = ['contributions.create', 'contributions.correct'];

/**
 * Permissions des gestionnaires des finances du clan (rôles Capitaine et Officier) : consultation de base + gestion des
 * transactions financières. VALEUR FIXE (indépendante de la personnalisation des modèles) : aucune permission d'administration
 * générale du site (accès admin, permissions, configuration, audit, bot, annonces à écrire, détail des membres).
 */
export const FINANCE_MANAGER_PERMISSIONS: readonly PermissionKey[] = [...MEMBER_DEFAULTS, ...CAPTAIN_EXTRA];

/**
 * Permissions du rôle « Recrue » (phase 3.1) : consultation STRICTE des finances du clan. Valeur fixe, indépendante de la
 * personnalisation des modèles. Aucune écriture, aucune administration, PAS d'historique détaillé (`contributions.history.view` :
 * il expose motifs, commentaires et enregistreurs des responsables), PAS de détail des membres, PAS d'annonces ni de « mon profil ».
 *  - `dashboard.view` : accès à l'espace privé · `members.view` : liste et fiches des joueurs · `contributions.view` : argent rapporté
 *    et dépensé, bénéfice net, ratio, tableau de bord financier · `contributions.leaderboard.view` : classements financiers.
 */
export const FINANCE_READER_PERMISSIONS: readonly PermissionKey[] = [
  'dashboard.view',
  'members.view',
  'contributions.view',
  'contributions.leaderboard.view',
];

export function defaultTemplatePermissions(key: TemplateKey): PermissionKey[] {
  switch (key) {
    case 'membre':
      return [...MEMBER_DEFAULTS];
    case 'capitaine':
      return [...MEMBER_DEFAULTS, ...CAPTAIN_EXTRA];
    case 'fondateur':
      return [...PERMISSION_KEYS];
  }
}

/** Trie dans l'ordre du catalogue (affichage stable, comparaisons simples). */
export function sortPermissions(perms: Iterable<string>): PermissionKey[] {
  const set = new Set(perms);
  return PERMISSION_KEYS.filter((k) => set.has(k));
}

/** Permissions effectives d'un modèle : valeurs enregistrées si l'administrateur l'a personnalisé, sinon valeurs par défaut. */
export function effectiveTemplatePermissions(key: TemplateKey, stored: readonly string[] | null | undefined): PermissionKey[] {
  if (!stored) return defaultTemplatePermissions(key);
  return sortPermissions(stored.filter(isPermissionKey));
}

/**
 * Règles d'un modèle (appliquées côté serveur) :
 *  - « Membre » ne contient que des permissions de consultation (`kind = view`) ;
 *  - aucune clé hors catalogue.
 * Retourne la liste des problèmes (vide = valide).
 */
export function validateTemplatePermissions(key: TemplateKey, requested: readonly string[]): string[] {
  const issues: string[] = [];
  if (requested.some((p) => !isPermissionKey(p))) issues.push('Permission inconnue du catalogue.');
  if (key === 'membre') {
    const nonView = PERMISSION_DEFINITIONS.filter((d) => d.kind !== 'view' && requested.includes(d.key)).map((d) => d.label);
    if (nonView.length > 0)
      issues.push(`Le modèle Membre ne peut contenir que des droits de consultation (retirez : ${nonView.join(', ')}).`);
  }
  return issues;
}
