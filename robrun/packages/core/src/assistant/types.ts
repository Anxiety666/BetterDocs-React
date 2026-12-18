import type { Difficulty } from '../knowledge/constants';

/**
 * ZOBIUM INTELLIGENCE (phase 12.1) : assistant À RÈGLES. Aucun modèle de langage, aucun appel externe : les réponses sont composées par des
 * modèles de phrases à partir des fiches PUBLIÉES de l'encyclopédie et de calculs déterministes. `ENGINE_ID` est affiché tel quel à
 * l'utilisateur pour ne jamais laisser croire à une IA générative.
 */
export const ENGINE_ID = 'rules-v1';
export const ENGINE_LABEL_FR =
  'Assistant à règles : réponses composées à partir des fiches de l’encyclopédie et de calculs déterministes, sans modèle de langage.';

/** Libellé quand un modèle de langage est réellement activable (réglage administrateur ET clé serveur) : chaque réponse concernée est marquée. */
export const ENGINE_LABEL_LLM_FR =
  'Assistant à règles : réponses composées à partir des fiches de l’encyclopédie et de calculs déterministes. Un modèle de langage peut reformuler certaines réponses ; c’est alors indiqué sur la réponse.';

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
  /** Mémo de la dernière réponse (références « la première », « résume ta réponse »). Titres et slugs PUBLICS seulement. */
  last?: LastAnswerMemo;
  /** Sujets abordés dans la conversation (pile bornée) : permet « revenons au wipe », « pour le gilet… ». */
  topics?: TopicFrame[];
  /** Objectifs déclarés par le joueur (liste fermée). */
  goals?: PlayerGoal[];
  /** Équipement déjà possédé, libellés libres saisis par le joueur (affichage et personnalisation seulement). */
  equipment?: string[];
}

export const PLAYER_GOALS = ['ARGENT', 'COMBAT', 'BASE', 'APPRENDRE'] as const;
export type PlayerGoal = (typeof PLAYER_GOALS)[number];
export const PLAYER_GOAL_LABELS: Record<PlayerGoal, string> = {
  ARGENT: 'gagner de l’argent',
  COMBAT: 'le combat',
  BASE: 'construire une base',
  APPRENDRE: 'apprendre le jeu',
};
export interface LastAnswerMemo {
  title: string;
  summary: string;
  intent: Intent;
  items: { slug: string; title: string }[];
  /** Sources de la réponse mémorisée (déjà publiques) : un résumé de réponse reste sourcé. */
  refs?: AnswerSource[];
}
export interface TopicFrame {
  label: string;
  slugs: string[];
  /** Titres des éléments du sujet (même ordre que `slugs`, au plus 4) pour pouvoir les comparer plus tard. */
  titles?: string[];
  intent: Intent;
}

/** Voie de traitement choisie par le routeur (phase 13.2.1). */
export type RouteKind = 'deterministic' | 'document_search' | 'calculator' | 'semantic' | 'llm' | 'clarify' | 'memory';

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
  /** Lien interne du site (ex. module de l'Académie) quand la source n'est pas une fiche d'encyclopédie. */
  href?: string;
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
  /** Voie choisie par le routeur et, si la question a été reformulée pour la comprendre, la lecture retenue (affichée au membre). */
  route?: RouteKind;
  interpretedAs?: string;
  tool?: string;
  /** Liens internes du site (réponses du compagnon du QG) : toujours des chemins du site, jamais d'URL externe. */
  links?: { label: string; href: string }[];
  /** Rédaction par un vrai modèle de langage : jamais présent sans que la passerelle l'ait réellement appelé. */
  llm?: { providerId: string; model: string; simulated: boolean; cached: boolean };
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
