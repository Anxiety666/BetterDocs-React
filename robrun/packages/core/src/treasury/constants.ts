import type { PermissionKey } from '../permissions/catalog';

/**
 * Banque et trésorerie du clan (phase 5). Argent VIRTUEL du jeu : le solde est un CALCUL du site à partir des opérations saisies,
 * jamais une lecture du jeu (aucune API ROB RUN n'est utilisée) et jamais présenté comme tel.
 */

/** Les cinq permissions indépendantes de la trésorerie. */
export const TREASURY_PERMISSIONS = [
  'treasury.view',
  'treasury.history.view',
  'treasury.create',
  'treasury.correct',
  'treasury.reconcile',
] as const satisfies readonly PermissionKey[];

/**
 * Droits de trésorerie proposés aux responsables (rôles Capitaine et Officier) : consulter, enregistrer, corriger. PAS le
 * rapprochement ni l'initialisation de la caisse (autorité du fondateur). Valeur fixe ; appliquée uniquement sur confirmation explicite.
 */
export const TREASURY_MANAGER_PERMISSIONS = [
  'treasury.view',
  'treasury.history.view',
  'treasury.create',
  'treasury.correct',
] as const satisfies readonly PermissionKey[];

/** Droits de trésorerie du fondateur : les cinq. */
export const TREASURY_FOUNDER_PERMISSIONS: readonly PermissionKey[] = TREASURY_PERMISSIONS;

/** Plafond d'un montant déclaré (initialisation, constat en jeu) : au-delà d'une opération (10¹⁵), une caisse peut cumuler. */
export const MAX_DECLARED_AMOUNT = 1_000_000_000_000_000_000n;

export const CATEGORY_NAME_MIN = 2;
export const CATEGORY_NAME_MAX = 40;
export const MAX_ENTRY_COMMENT = 300;

export type TreasuryDirectionName = 'IN' | 'OUT';
export type TreasuryEntryKindName = 'INCOME' | 'EXPENSE' | 'ADJUSTMENT';

/** Catégories proposées par défaut (mêmes valeurs que celles insérées par la migration ; vérifié par un test). */
export const DEFAULT_TREASURY_CATEGORIES: readonly { id: string; name: string; direction: TreasuryDirectionName; sortOrder: number }[] = [
  { id: 'tcat-armes', name: 'Armes', direction: 'OUT', sortOrder: 10 },
  { id: 'tcat-munitions', name: 'Munitions', direction: 'OUT', sortOrder: 20 },
  { id: 'tcat-vehicules', name: 'Véhicules', direction: 'OUT', sortOrder: 30 },
  { id: 'tcat-equipements', name: 'Équipements', direction: 'OUT', sortOrder: 40 },
  { id: 'tcat-base', name: 'Amélioration de la base', direction: 'OUT', sortOrder: 50 },
  { id: 'tcat-autres', name: 'Autres', direction: 'OUT', sortOrder: 90 },
  { id: 'tcat-recettes', name: 'Recettes collectives', direction: 'IN', sortOrder: 10 },
  { id: 'tcat-autres-recettes', name: 'Autres recettes', direction: 'IN', sortOrder: 90 },
];

/** Clé de comparaison d'un nom de catégorie : sans accents, minuscules, espaces réduits (« Véhicules » = « vehicules »). */
export function categoryKey(name: string): string {
  return name.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr').replace(/\s+/g, ' ').trim();
}

export const SOURCE_LABEL = { site: 'Site', discord: 'Discord' } as const;
