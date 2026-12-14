/** Parcours pédagogiques de ZOBIUM ACADEMY. Ils n'attribuent JAMAIS de rôle Discord : ce sont de simples niveaux de lecture. */
export const TRACK_IDS = ['recrue', 'combattant', 'veteran', 'expert', 'commandement'] as const;
export type TrackId = (typeof TRACK_IDS)[number];

export const ACADEMY_LEVELS = ['DEBUTANT', 'INTERMEDIAIRE', 'EXPERT'] as const;
export type AcademyLevel = (typeof ACADEMY_LEVELS)[number];
export const ACADEMY_LEVEL_LABELS: Record<AcademyLevel, string> = {
  DEBUTANT: 'Débutant',
  INTERMEDIAIRE: 'Intermédiaire',
  EXPERT: 'Expert',
};

export interface TrackDef {
  id: TrackId;
  /** Niveau de lecture : trois niveaux regroupent les cinq parcours. */
  level: AcademyLevel;
  title: string;
  /** Une phrase : ce que le parcours apprend. */
  promise: string;
  /** Pour qui. */
  audience: string;
  /** Fiche pédagogique du parcours (objectif, acquis, ordre, exemple, exercice, suite). Reprend uniquement des faits déjà présents dans les modules. */
  guide: TrackGuide;
}

export interface TrackGuide {
  /** Ce que vous saurez faire à la fin. */
  objective: string;
  /** Ce que vous allez apprendre, point par point (dans l'ordre des modules). */
  learn: string[];
  /** Pourquoi cet ordre. */
  order: string;
  /** Un fait concret du parcours, pour fixer l'idée. */
  example: string;
  /** Mise en pratique en jeu. */
  exercise: string;
  /** Parcours conseillé ensuite (null = dernier). */
  next: TrackId | null;
}

export interface QuizQuestion {
  q: string;
  choices: string[];
  /** Indice (0-based) de la bonne réponse. */
  answer: number;
  /** Correction expliquée, toujours affichée après la réponse. */
  explain: string;
}

export interface ModuleDef {
  slug: string;
  trackId: TrackId;
  position: number;
  title: string;
  summary: string;
  objectives: string[];
  body: string;
  tips: string[];
  checklist: string[];
  quiz: QuizQuestion[];
  /** Fiches de l'encyclopédie à lire ensuite (slugs). */
  readingSlugs: string[];
  minutes: number;
}

export const MODULE_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export type ModuleStatus = (typeof MODULE_STATUSES)[number];
