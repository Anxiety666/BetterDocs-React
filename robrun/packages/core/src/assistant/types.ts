import type { Difficulty } from '../knowledge/constants';

/**
 * ZOBIUM INTELLIGENCE (phase 12.1) : assistant À RÈGLES. Aucun modèle de langage, aucun appel externe : les réponses sont composées par des
 * modèles de phrases à partir des fiches PUBLIÉES de l'encyclopédie et de calculs déterministes. `ENGINE_ID` est affiché tel quel à
 * l'utilisateur pour ne jamais laisser croire à une IA générative.
 */
export const ENGINE_ID = 'rules-v1';
export const ENGINE_LABEL_FR =
  'Assistant à règles : réponses composées à partir des fiches de l’encyclopédie et de calculs déterministes, sans modèle de langage.';

export const INTENTS = [
  'WEAPON_BUDGET',
  'COMPARE',
  'ITEM_INFO',
  'KEY_INFO',
  'HEIST_ADVICE',
  'LOOT',
  'PROFIT',
  'VEHICLE',
  'BASE',
  'RESEARCH',
  'MAP',
  'TIP',
  'BEGINNER',
  'POLICE',
  'PRISON',
  'GUIDE',
  'STRATEGY',
  'GENERAL',
] as const;
export type Intent = (typeof INTENTS)[number];

export type WipePhase = 'START' | 'MID' | 'LATE';
export type RangePref = 'SHORT' | 'LONG';

/** Contexte temporaire d'une conversation : uniquement des préférences de jeu saisies par le joueur (jamais d'identité). */
export interface AssistantContext {
  budget?: number;
  players?: number;
  experience?: Difficulty;
  wipePhase?: WipePhase;
  range?: RangePref;
  intent?: Intent;
  /** Dernières fiches citées (pour « Et pour celle-ci ? »). */
  slugs?: string[];
}

export interface ParsedQuestion {
  text: string;
  intent: Intent;
  /** true quand aucune intention n'a été reconnue et que celle du tour précédent a été reprise. */
  inherited: boolean;
  budget?: number;
  quantity?: number;
  players?: number;
  experience?: Difficulty;
  wipePhase?: WipePhase;
  range?: RangePref;
  /** Noms candidats (comparaison : un par côté). */
  names: string[];
  /** Termes de recherche débarrassés des mots d'intention et des montants. */
  topic: string;
  /** Champs repris du contexte (affichés comme hypothèses). */
  fromContext: (keyof AssistantContext)[];
}

export interface AnswerSource {
  slug: string;
  title: string;
  kind: string;
  reliability: string;
  reliabilityLabel: string;
  outdated: boolean;
}
export interface AnswerTable {
  caption: string;
  columns: string[];
  rows: { cells: string[]; slug?: string }[];
}
export interface AnswerSection {
  heading: string;
  lines: string[];
}
export type Confidence = 'HIGH' | 'MEDIUM' | 'LOW';

export interface Answer {
  engine: typeof ENGINE_ID;
  status: 'ANSWER' | 'CLARIFY' | 'NO_ANSWER';
  intent: Intent;
  title: string;
  summary: string;
  sections: AnswerSection[];
  tables: AnswerTable[];
  sources: AnswerSource[];
  assumptions: string[];
  /** Contradictions entre sources, fiches possiblement obsolètes. */
  warnings: string[];
  followUps: string[];
  clarify?: { question: string; choices: string[] };
  confidence: Confidence;
  context: AssistantContext;
  /** Présent quand la question a été rapprochée d'une fiche par la recherche sémantique (modèle d'embeddings local, jamais un modèle de langage). */
  /** Refus volontaire (sujet connu comme absent de l'encyclopédie) : jamais « sauvé » par la recherche sémantique. */
  knownGap?: boolean;
  semantic?: { similarity: number; matched: string; mode: 'rescue' | 'replace' };
}

/** Fiche réduite aux champs utiles aux calculs (purs, testables sans base). */
export interface EntryLite {
  slug: string;
  kind: string;
  nameEn: string;
  nameFr: string | null;
  summary: string;
  body: string | null;
  data: Record<string, unknown> | null;
  reliability: string;
  outdatedNote: string | null;
  verifiedAt: Date | null;
}
