/** Parcours pédagogiques de ZOBIUM ACADEMY. Ils n'attribuent JAMAIS de rôle Discord : ce sont de simples niveaux de lecture. */
export const TRACK_IDS = ['recrue', 'combattant', 'veteran', 'expert', 'commandement'] as const;
export type TrackId = (typeof TRACK_IDS)[number];

export interface TrackDef {
  id: TrackId;
  title: string;
  /** Une phrase : ce que le parcours apprend. */
  promise: string;
  /** Pour qui. */
  audience: string;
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
