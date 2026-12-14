import { PERMISSION_DEFINITIONS, type PermissionKey } from './catalog';

/**
 * Packs de permissions RECOMMANDÉS pour les joueurs (phase 12.8). Ce sont des suggestions : rien n'est appliqué sans qu'un
 * administrateur confirme, rôle par rôle, après avoir lu les conséquences ; l'application passe par `setRolePermissions`
 * (hiérarchie, anti-élévation, audit). Un pack ne contient JAMAIS de permission sensible, financière ou d'administration,
 * et n'ajoute que des droits : il ne retire rien.
 */
export interface RecommendedPack {
  id: string;
  label: string;
  /** Ce que le pack permet, en une phrase. */
  summary: string;
  permissions: readonly PermissionKey[];
  /** Conséquences concrètes à lire avant d'appliquer. */
  consequences: readonly string[];
}

export const RECOMMENDED_PACKS: readonly RecommendedPack[] = [
  {
    id: 'savoir',
    label: 'Savoir et entraînement',
    summary: 'Encyclopédie, ZOBIUM ACADEMY, ZOBIUM STRATEGY et ZOBIUM INTELLIGENCE (site et commandes du bot).',
    permissions: ['wiki.view'],
    consequences: [
      'Le rôle peut lire les fiches publiées, suivre les parcours de l’Académie, utiliser les outils de stratégie et poser des questions à ZOBIUM INTELLIGENCE.',
      'Aucune donnée du clan ni des membres n’est exposée : ce sont uniquement des connaissances publiques sur le jeu.',
      'Aucune écriture : le rôle ne peut ni rédiger, ni publier, ni relire des signalements.',
    ],
  },
  {
    id: 'veille',
    label: 'Veille du jeu',
    summary: 'Renseignements publics sur les serveurs, les Wipes et les actualités du jeu.',
    permissions: ['intel.view'],
    consequences: [
      'Le rôle peut consulter la page Renseignements et les commandes /serveurs, /wipe et /actualites en lecture.',
      'Données publiques (MetaForge, Steam) ; le serveur choisi par le clan n’est pas modifiable.',
    ],
  },
  {
    id: 'operations',
    label: 'Voir les opérations',
    summary: 'Consulter les opérations et départs collectifs du clan.',
    permissions: ['events.view'],
    consequences: [
      'Le rôle voit les opérations qui le concernent (le ciblage par rôle reste appliqué) mais ne peut pas répondre : « répondre » est un droit sensible, à accorder à part si vous le souhaitez.',
    ],
  },
];

/** Vérifie qu'un pack ne contient que des droits non sensibles (utilisé par un test et avant tout calcul). */
export function packIsSafe(pack: RecommendedPack): boolean {
  return pack.permissions.every((k) => PERMISSION_DEFINITIONS.some((def) => def.key === k && !def.sensitive));
}

export interface PackSuggestion {
  pack: RecommendedPack;
  /** Droits à ajouter au rôle (absents aujourd'hui). */
  toAdd: PermissionKey[];
  alreadyHas: PermissionKey[];
}

/** Ce qu'il manque à un rôle pour un pack. Pur : ne modifie rien. */
export function suggestPack(current: readonly string[], pack: RecommendedPack): PackSuggestion {
  const has = new Set(current);
  return {
    pack,
    toAdd: pack.permissions.filter((k) => !has.has(k)),
    alreadyHas: pack.permissions.filter((k) => has.has(k)),
  };
}
