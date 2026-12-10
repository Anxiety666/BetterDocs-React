/**
 * Encyclopédie ROB RUN (phase 12) : vocabulaire partagé site + bot. Connaissances du JEU uniquement : aucune donnée de membre ni du clan.
 */
export const KNOWLEDGE_KINDS = [
  'ITEM',
  'KEY',
  'WEAPON',
  'ARMOR',
  'VEHICLE',
  'HEIST',
  'GUIDE',
  'TIP',
  'GLOSSARY',
  'MECHANIC',
  'LOCATION',
] as const;
export type KnowledgeKind = (typeof KNOWLEDGE_KINDS)[number];
export const KIND_LABELS_FR: Record<KnowledgeKind, string> = {
  ITEM: 'Objet',
  KEY: 'Clé ou carte',
  WEAPON: 'Arme',
  ARMOR: 'Protection',
  VEHICLE: 'Véhicule',
  HEIST: 'Braquage',
  GUIDE: 'Guide',
  TIP: 'Astuce',
  GLOSSARY: 'Glossaire',
  MECHANIC: 'Mécanique',
  LOCATION: 'Lieu',
};

export const RELIABILITIES = ['OFFICIAL', 'MULTI_SOURCE', 'COMMUNITY_TESTED', 'TO_CONFIRM', 'OUTDATED'] as const;
export type Reliability = (typeof RELIABILITIES)[number];
export const RELIABILITY_LABELS_FR: Record<Reliability, string> = {
  OFFICIAL: 'Officiel',
  MULTI_SOURCE: 'Vérifié par plusieurs sources',
  COMMUNITY_TESTED: 'Testé par la communauté',
  TO_CONFIRM: 'À confirmer',
  OUTDATED: 'Potentiellement obsolète',
};
export const RELIABILITY_HELP_FR: Record<Reliability, string> = {
  OFFICIAL: 'Annoncé par l’éditeur du jeu.',
  MULTI_SOURCE: 'Retrouvé à l’identique dans au moins deux sources indépendantes.',
  COMMUNITY_TESTED: 'Constaté en jeu par des joueurs, sans confirmation officielle.',
  TO_CONFIRM: 'Une seule source ou une source non recoupée : à vérifier en jeu avant de s’y fier.',
  OUTDATED: 'Le jeu a changé depuis la vérification : la donnée peut ne plus être exacte.',
};

export const DIFFICULTIES = ['BEGINNER', 'INTERMEDIATE', 'EXPERT'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
export const DIFFICULTY_LABELS_FR: Record<Difficulty, string> = { BEGINNER: 'Débutant', INTERMEDIATE: 'Intermédiaire', EXPERT: 'Expert' };

export const STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export type KnowledgeStatus = (typeof STATUSES)[number];
export const STATUS_LABELS_FR: Record<KnowledgeStatus, string> = { DRAFT: 'Brouillon', PUBLISHED: 'Publié', ARCHIVED: 'Archivé' };

export const RELATION_TYPES = ['OPENS', 'REQUIRES', 'DROPS_IN', 'USES_AMMO', 'RELATED'] as const;
export type RelationType = (typeof RELATION_TYPES)[number];
export const RELATION_LABELS_FR: Record<RelationType, string> = {
  OPENS: 'Ouvre',
  REQUIRES: 'Nécessite',
  DROPS_IN: 'Se trouve dans',
  USES_AMMO: 'Munitions',
  RELATED: 'Voir aussi',
};

/** Catégories d'objets de la source MetaForge → libellés français (seuls les libellés sont traduits, jamais les noms d'objets). */
export const ITEM_CATEGORY_LABELS_FR: Record<string, string> = {
  weapons: 'Armes',
  'ammo-grenades': 'Munitions et grenades',
  'armor-bags': 'Protections et sacs',
  medicine: 'Médicaments',
  'keys-tools': 'Clés et outils',
  drugs: 'Drogues',
  valuables: 'Objets de valeur',
  vehicles: 'Véhicules',
  'car-upgrades': 'Améliorations de véhicule',
  base: 'Construction de base',
};

export const RARITY_LABELS_FR = ['Commun', 'Peu commun', 'Rare', 'Épique', 'Légendaire', 'Mythique'] as const;

export const SOURCE_METAFORGE = { publisher: 'MetaForge', url: 'https://metaforge.app/rob-run', language: 'en' } as const;
export const SLUG_RE = /^[a-z0-9][a-z0-9._-]{0,120}$/;
export const MAX_QUERY = 80;
