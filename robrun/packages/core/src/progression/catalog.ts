/**
 * Catalogue d'EL ZOBIUM PROGRESSION (phase 13.3) : données PURES (aucune dépendance à Prisma ni à Next), importables par le navigateur.
 * Rien ici n'attribue de rôle Discord ni de permission. Aucune statistique du jeu : seules des données que la plateforme possède réellement
 * (Académie, opérations avec présence marquée par l'organisateur, contributions validées — comptées, jamais en montant —, ancienneté).
 */

// ---------------------------------------------------------------------------------------------------------------------- raretés
export const RARITIES = ['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY'] as const;
export type Rarity = (typeof RARITIES)[number];
export const RARITY_LABEL: Record<Rarity, string> = {
  COMMON: 'Commun',
  UNCOMMON: 'Peu commun',
  RARE: 'Rare',
  EPIC: 'Épique',
  LEGENDARY: 'Légendaire',
};
export const RARITY_RANK: Record<Rarity, number> = { COMMON: 0, UNCOMMON: 1, RARE: 2, EPIC: 3, LEGENDARY: 4 };
/** Bonus d'expérience unique à l'obtention d'un palier de trophée, proportionnel à la difficulté. */
export const RARITY_XP: Record<Rarity, number> = { COMMON: 10, UNCOMMON: 25, RARE: 50, EPIC: 100, LEGENDARY: 250 };

// ---------------------------------------------------------------------------------------------------------------------- mesures
/** Mesures disponibles (calculées à partir des données de la plateforme). `financial` : ne s'affiche qu'avec le droit de consulter les finances. */
export const METRICS = {
  academy_modules: { label: 'Modules d’Académie terminés', financial: false, windowed: true },
  academy_quiz_pass: { label: 'Quiz réussis (70 % ou plus)', financial: false, windowed: true },
  academy_quiz_perfect: { label: 'Quiz sans faute', financial: false, windowed: true },
  academy_tracks: { label: 'Parcours d’Académie terminés', financial: false, windowed: true },
  academy_proposals: { label: 'Propositions retenues par le staff', financial: false, windowed: true },
  events_attended: { label: 'Opérations réellement effectuées', financial: false, windowed: true },
  departures_attended: { label: 'Départs collectifs effectués', financial: false, windowed: true },
  ops_best_week: { label: 'Opérations dans une même semaine', financial: false, windowed: false },
  contributions_validated: { label: 'Jours avec une contribution validée', financial: true, windowed: true },
  tenure_days: { label: 'Jours dans le clan', financial: false, windowed: false },
  weeks_active: { label: 'Semaines actives', financial: false, windowed: false },
  challenges_completed: { label: 'Défis accomplis', financial: false, windowed: false },
  goals_helped: { label: 'Objectifs collectifs auxquels vous avez contribué', financial: false, windowed: false },
  seasons_played: { label: 'Saisons jouées', financial: false, windowed: false },
  level: { label: 'Niveau', financial: false, windowed: false },
  all_tracks_done: { label: 'Tous les parcours terminés', financial: false, windowed: false },
  fast_start: { label: 'Démarrage express', financial: false, windowed: false },
} as const;
export type MetricKey = keyof typeof METRICS;

/** Action directe qui fait progresser une mesure (lien interne du site). Les mesures sans action propre n'en ont pas. */
export const METRIC_ACTION: Partial<Record<MetricKey, { href: string; label: string }>> = {
  academy_modules: { href: '/academie', label: 'Ouvrir l’Académie' },
  academy_quiz_pass: { href: '/academie', label: 'Passer un quiz' },
  academy_quiz_perfect: { href: '/academie', label: 'Passer un quiz' },
  academy_tracks: { href: '/academie', label: 'Reprendre un parcours' },
  academy_proposals: { href: '/academie', label: 'Proposer une amélioration' },
  events_attended: { href: '/commandement?vue=calendrier', label: 'Voir les opérations à venir' },
  departures_attended: { href: '/commandement?vue=wipe', label: 'Préparer le prochain Wipe' },
  ops_best_week: { href: '/commandement?vue=calendrier', label: 'Voir les opérations à venir' },
  challenges_completed: { href: '/progression?onglet=defis', label: 'Voir les défis' },
  goals_helped: { href: '/progression?onglet=objectifs', label: 'Voir les objectifs' },
  seasons_played: { href: '/progression?onglet=saisons', label: 'Voir la saison' },
};
export const WINDOWED_METRICS = (Object.keys(METRICS) as MetricKey[]).filter((k) => METRICS[k].windowed);
export type Facts = Record<MetricKey, number>;
export function emptyFacts(): Facts {
  return Object.fromEntries((Object.keys(METRICS) as MetricKey[]).map((k) => [k, 0])) as Facts;
}

// ---------------------------------------------------------------------------------------------------------------------- règles d'expérience
export interface XpRuleDef {
  key: string;
  label: string;
  /** D'où vient l'événement (affiché à l'administration et au membre). */
  source: string;
  points: number;
  /** Plafond hebdomadaire de points pour cette règle (null = aucun). */
  weeklyCap: number | null;
  /** Après ce nombre d'attributions dans la semaine, les suivantes valent la moitié (rendement décroissant). */
  diminishAfter: number | null;
  /** Une correction de la source (annulation, présence retirée…) entraîne une écriture inverse. L'Académie reste acquise même après une remise à zéro. */
  reversible: boolean;
  financial: boolean;
}

export const XP_RULES: readonly XpRuleDef[] = [
  {
    key: 'academy.module',
    label: 'Module d’Académie terminé',
    source: 'Académie',
    points: 30,
    weeklyCap: 300,
    diminishAfter: null,
    reversible: false,
    financial: false,
  },
  {
    key: 'academy.quiz_pass',
    label: 'Quiz réussi (70 % ou plus)',
    source: 'Académie',
    points: 20,
    weeklyCap: 200,
    diminishAfter: null,
    reversible: false,
    financial: false,
  },
  {
    key: 'academy.quiz_perfect',
    label: 'Quiz sans faute',
    source: 'Académie',
    points: 15,
    weeklyCap: 150,
    diminishAfter: null,
    reversible: false,
    financial: false,
  },
  {
    key: 'academy.track',
    label: 'Parcours d’Académie terminé',
    source: 'Académie',
    points: 150,
    weeklyCap: null,
    diminishAfter: null,
    reversible: false,
    financial: false,
  },
  {
    key: 'academy.proposal',
    label: 'Proposition retenue par le staff',
    source: 'Académie',
    points: 25,
    weeklyCap: 100,
    diminishAfter: null,
    reversible: false,
    financial: false,
  },
  {
    key: 'event.attended',
    label: 'Opération effectuée (présence marquée)',
    source: 'Opérations',
    points: 30,
    weeklyCap: 120,
    diminishAfter: null,
    reversible: true,
    financial: false,
  },
  {
    key: 'event.departure',
    label: 'Départ collectif effectué',
    source: 'Opérations',
    points: 20,
    weeklyCap: 40,
    diminishAfter: null,
    reversible: true,
    financial: false,
  },
  {
    key: 'contribution.validated',
    label: 'Contribution validée (une par jour, jamais le montant)',
    source: 'Finances',
    points: 10,
    weeklyCap: 40,
    diminishAfter: 2,
    reversible: true,
    financial: true,
  },
  {
    key: 'challenge.reward',
    label: 'Défi accompli',
    source: 'Défis',
    points: 0,
    weeklyCap: null,
    diminishAfter: null,
    reversible: false,
    financial: false,
  },
  {
    key: 'goal.reward',
    label: 'Objectif collectif atteint',
    source: 'Objectifs collectifs',
    points: 0,
    weeklyCap: null,
    diminishAfter: null,
    reversible: false,
    financial: false,
  },
  {
    key: 'trophy.award',
    label: 'Trophée obtenu',
    source: 'Trophées',
    points: 0,
    weeklyCap: null,
    diminishAfter: null,
    reversible: true,
    financial: false,
  },
] as const;
export const XP_RULE_KEYS: ReadonlySet<string> = new Set(XP_RULES.map((r) => r.key));
export function ruleDef(key: string): XpRuleDef | undefined {
  return XP_RULES.find((r) => r.key === key);
}
/** Règles dont les points sont fixés par le défi, l'objectif ou le trophée lui-même (non modifiables ici). */
export const VARIABLE_RULES: ReadonlySet<string> = new Set(['challenge.reward', 'goal.reward', 'trophy.award']);

// ---------------------------------------------------------------------------------------------------------------------- trophées
export const TROPHY_CATEGORIES = [
  'Ancienneté',
  'Participation',
  'Opérations',
  'Finances',
  'Contributions',
  'Académie',
  'Connaissances',
  'Coopération',
  'Objectifs collectifs',
  'Événements spéciaux',
  'Progression personnelle',
] as const;
export type TrophyCategory = (typeof TROPHY_CATEGORIES)[number];

export interface TrophyTier {
  at: number;
  rarity: Rarity;
}
export interface TrophyDef {
  key: string;
  category: TrophyCategory;
  name: string;
  /** Texte avec `{n}` remplacé par le seuil du palier. */
  description: string;
  metric: MetricKey;
  tiers: TrophyTier[];
  /** Secret : ni le nom ni les conditions ne sont montrés avant le déblocage. */
  secret?: boolean;
  /** Glyphe d'emblème (nom d'un emblème de `components/ui/emblems`, ou « générique »). */
  emblem: string;
}

const t = (...pairs: [number, Rarity][]): TrophyTier[] => pairs.map(([at, rarity]) => ({ at, rarity }));

export const TROPHIES: readonly TrophyDef[] = [
  {
    key: 'anciennete',
    category: 'Ancienneté',
    name: 'Fidèle au poste',
    description: '{n} jours passés dans le clan.',
    metric: 'tenure_days',
    emblem: 'time',
    tiers: t([30, 'COMMON'], [90, 'UNCOMMON'], [180, 'RARE'], [365, 'EPIC'], [730, 'LEGENDARY']),
  },
  {
    key: 'regulier',
    category: 'Participation',
    name: 'Régulier',
    description: 'Actif pendant {n} semaines différentes (opération, Académie ou contribution).',
    metric: 'weeks_active',
    emblem: 'flame',
    tiers: t([4, 'UNCOMMON'], [12, 'RARE'], [26, 'EPIC'], [52, 'LEGENDARY']),
  },
  {
    key: 'presence',
    category: 'Opérations',
    name: 'Toujours présent',
    description: '{n} opérations réellement effectuées.',
    metric: 'events_attended',
    emblem: 'target',
    tiers: t([1, 'COMMON'], [5, 'UNCOMMON'], [15, 'RARE'], [40, 'EPIC'], [100, 'LEGENDARY']),
  },
  {
    key: 'depart-groupe',
    category: 'Opérations',
    name: 'Départ groupé',
    description: '{n} départs collectifs effectués avec le clan.',
    metric: 'departures_attended',
    emblem: 'banner',
    tiers: t([1, 'UNCOMMON'], [3, 'RARE'], [8, 'EPIC']),
  },
  {
    key: 'bienfaiteur',
    category: 'Finances',
    name: 'Bienfaiteur',
    description: '{n} contributions validées en argent virtuel.',
    metric: 'contributions_validated',
    emblem: 'coin',
    tiers: t([1, 'COMMON'], [10, 'UNCOMMON'], [30, 'RARE'], [75, 'EPIC'], [150, 'LEGENDARY']),
  },
  {
    key: 'contributeur',
    category: 'Contributions',
    name: 'Plume du clan',
    description: '{n} propositions retenues par le staff (encyclopédie, Académie).',
    metric: 'academy_proposals',
    emblem: 'quill',
    tiers: t([1, 'UNCOMMON'], [5, 'RARE'], [15, 'EPIC']),
  },
  {
    key: 'etudiant',
    category: 'Académie',
    name: 'Studieux',
    description: '{n} modules d’Académie terminés.',
    metric: 'academy_modules',
    emblem: 'book',
    tiers: t([1, 'COMMON'], [5, 'UNCOMMON'], [15, 'RARE'], [30, 'EPIC']),
  },
  {
    key: 'diplome',
    category: 'Académie',
    name: 'Diplômé',
    description: '{n} parcours d’Académie terminés en entier.',
    metric: 'academy_tracks',
    emblem: 'cap',
    tiers: t([1, 'RARE'], [3, 'EPIC']),
  },
  {
    key: 'erudit',
    category: 'Connaissances',
    name: 'Érudit',
    description: '{n} quiz réussis (70 % ou plus).',
    metric: 'academy_quiz_pass',
    emblem: 'scroll',
    tiers: t([3, 'COMMON'], [10, 'UNCOMMON'], [15, 'RARE'], [30, 'EPIC']),
  },
  {
    key: 'sans-faute',
    category: 'Connaissances',
    name: 'Sans faute',
    description: '{n} quiz terminés sans aucune erreur.',
    metric: 'academy_quiz_perfect',
    emblem: 'star',
    tiers: t([1, 'UNCOMMON'], [5, 'RARE'], [15, 'EPIC']),
  },
  {
    key: 'esprit-equipe',
    category: 'Coopération',
    name: 'Esprit d’équipe',
    description: 'A contribué à {n} objectifs collectifs atteints.',
    metric: 'goals_helped',
    emblem: 'link',
    tiers: t([1, 'UNCOMMON'], [3, 'RARE'], [10, 'EPIC']),
  },
  {
    key: 'releve-defis',
    category: 'Progression personnelle',
    name: 'Relève-défis',
    description: '{n} défis accomplis.',
    metric: 'challenges_completed',
    emblem: 'bolt',
    tiers: t([1, 'COMMON'], [10, 'UNCOMMON'], [30, 'RARE'], [100, 'EPIC']),
  },
  {
    key: 'ascension',
    category: 'Progression personnelle',
    name: 'Ascension',
    description: 'Niveau {n} atteint.',
    metric: 'level',
    emblem: 'peak',
    tiers: t([5, 'COMMON'], [10, 'UNCOMMON'], [25, 'RARE'], [50, 'EPIC'], [100, 'LEGENDARY']),
  },
  {
    key: 'saisonnier',
    category: 'Événements spéciaux',
    name: 'Saisonnier',
    description: 'A participé à {n} saisons.',
    metric: 'seasons_played',
    emblem: 'cycle',
    tiers: t([1, 'UNCOMMON'], [3, 'RARE'], [6, 'EPIC']),
  },
  // Secrets : conditions révélées seulement au déblocage.
  {
    key: 'secret-bibliothecaire',
    category: 'Académie',
    name: 'Bibliothécaire',
    description: 'Avoir terminé tous les parcours de l’Académie.',
    metric: 'all_tracks_done',
    emblem: 'book',
    secret: true,
    tiers: t([1, 'LEGENDARY']),
  },
  {
    key: 'secret-semaine-de-feu',
    category: 'Opérations',
    name: 'Semaine de feu',
    description: 'Avoir effectué {n} opérations au cours d’une même semaine.',
    metric: 'ops_best_week',
    emblem: 'flame',
    secret: true,
    tiers: t([4, 'EPIC']),
  },
  {
    key: 'secret-demarrage',
    category: 'Académie',
    name: 'Démarrage express',
    description: 'Avoir terminé un module dans les 24 heures suivant la première connexion.',
    metric: 'fast_start',
    emblem: 'bolt',
    secret: true,
    tiers: t([1, 'RARE']),
  },
];
export const TROPHY_BY_KEY: ReadonlyMap<string, TrophyDef> = new Map(TROPHIES.map((x) => [x.key, x]));
export function trophyFinancial(def: TrophyDef): boolean {
  return METRICS[def.metric].financial;
}
/** Accords du singulier pour « 1 » (le gabarit est écrit au pluriel : « {n} départs collectifs effectués »). */
const SINGULAR: readonly [RegExp, string][] = [
  [/départs collectifs effectués/, 'départ collectif effectué'],
  [/propositions retenues/, 'proposition retenue'],
  [/objectifs collectifs atteints/, 'objectif collectif atteint'],
  [/contributions validées/, 'contribution validée'],
  [/opérations réellement effectuées/, 'opération réellement effectuée'],
  [/modules d’Académie terminés/, 'module d’Académie terminé'],
  [/parcours d’Académie terminés/, 'parcours d’Académie terminé'],
  [/quiz réussis/, 'quiz réussi'],
  [/quiz terminés/, 'quiz terminé'],
  [/défis accomplis/, 'défi accompli'],
  [/jours passés/, 'jour passé'],
  [/semaines différentes/, 'semaine différente'],
  [/saisons/, 'saison'],
  [/opérations au cours/, 'opération au cours'],
];
/** Remplace `{n}` par le seuil et accorde le texte quand le seuil vaut 1. */
export function fillCount(template: string, n: number): string {
  let text = template.replace('{n}', String(n));
  if (n === 1) for (const [re, one] of SINGULAR) text = text.replace(re, one);
  return text;
}
export function describeTier(def: TrophyDef, tier: number): string {
  return fillCount(def.description, def.tiers[tier - 1]?.at ?? 0);
}

// ---------------------------------------------------------------------------------------------------------------------- titres (cosmétiques)
export type TitleCondition = { kind: 'always' } | { kind: 'level'; level: number } | { kind: 'trophy'; key: string; tier: number };
export interface TitleDef {
  key: string;
  label: string;
  hint: string;
  condition: TitleCondition;
  secret?: boolean;
}
export const TITLES: readonly TitleDef[] = [
  { key: 'nouvelle-recrue', label: 'Nouvelle recrue', hint: 'Disponible pour tous.', condition: { kind: 'always' } },
  { key: 'studieux', label: 'Studieux', hint: 'Terminer 5 modules d’Académie.', condition: { kind: 'trophy', key: 'etudiant', tier: 2 } },
  {
    key: 'stratege',
    label: 'Stratège',
    hint: 'Terminer un parcours d’Académie en entier.',
    condition: { kind: 'trophy', key: 'diplome', tier: 1 },
  },
  { key: 'erudit', label: 'Érudit', hint: 'Réussir 10 quiz.', condition: { kind: 'trophy', key: 'erudit', tier: 2 } },
  { key: 'fidele', label: 'Toujours présent', hint: 'Effectuer 15 opérations.', condition: { kind: 'trophy', key: 'presence', tier: 3 } },
  {
    key: 'pilier-du-clan',
    label: 'Pilier du clan',
    hint: 'Passer 180 jours dans le clan.',
    condition: { kind: 'trophy', key: 'anciennete', tier: 3 },
  },
  {
    key: 'batisseur',
    label: 'Bâtisseur',
    hint: 'Contribuer à 3 objectifs collectifs.',
    condition: { kind: 'trophy', key: 'esprit-equipe', tier: 2 },
  },
  {
    key: 'bienfaiteur',
    label: 'Bienfaiteur',
    hint: 'Faire valider 30 contributions.',
    condition: { kind: 'trophy', key: 'bienfaiteur', tier: 3 },
  },
  { key: 'veteran', label: 'Vétéran', hint: 'Atteindre le niveau 30.', condition: { kind: 'level', level: 30 } },
  { key: 'maitre-tacticien', label: 'Maître tacticien', hint: 'Atteindre le niveau 50.', condition: { kind: 'level', level: 50 } },
  { key: 'legende-du-clan', label: 'Légende du clan', hint: 'Atteindre le niveau 75.', condition: { kind: 'level', level: 75 } },
  {
    key: 'bibliothecaire',
    label: 'Bibliothécaire',
    hint: 'Titre secret.',
    condition: { kind: 'trophy', key: 'secret-bibliothecaire', tier: 1 },
    secret: true,
  },
];
export const TITLE_BY_KEY: ReadonlyMap<string, TitleDef> = new Map(TITLES.map((x) => [x.key, x]));
export const FINANCIAL_TITLES: ReadonlySet<string> = new Set(['bienfaiteur']);

// ---------------------------------------------------------------------------------------------------------------------- défis
export const CHALLENGE_PERIODS = ['DAILY', 'WEEKLY', 'MONTHLY', 'PERMANENT', 'EVENT'] as const;
export type ChallengePeriod = (typeof CHALLENGE_PERIODS)[number];
export const PERIOD_LABEL: Record<ChallengePeriod, string> = {
  DAILY: 'Quotidien',
  WEEKLY: 'Hebdomadaire',
  MONTHLY: 'Mensuel',
  PERMANENT: 'Permanent',
  EVENT: 'Événement',
};
export interface ChallengeSeed {
  key: string;
  title: string;
  description: string;
  period: ChallengePeriod;
  metric: MetricKey;
  target: number;
  rewardXp: number;
  active: boolean;
}
/** Défis du catalogue système (modifiables ou désactivables par l'administration). Aucun défi quotidien n'est actif par défaut : pas d'obligation artificielle. */
export const SYSTEM_CHALLENGES: readonly ChallengeSeed[] = [
  {
    key: 'w-ops',
    title: 'Sur le pont',
    description: 'Effectuer une opération cette semaine.',
    period: 'WEEKLY',
    metric: 'events_attended',
    target: 1,
    rewardXp: 20,
    active: true,
  },
  {
    key: 'w-academy',
    title: 'Une leçon par semaine',
    description: 'Terminer un module d’Académie cette semaine.',
    period: 'WEEKLY',
    metric: 'academy_modules',
    target: 1,
    rewardXp: 20,
    active: true,
  },
  {
    key: 'w-quiz',
    title: 'Tête chercheuse',
    description: 'Réussir 2 quiz cette semaine.',
    period: 'WEEKLY',
    metric: 'academy_quiz_pass',
    target: 2,
    rewardXp: 30,
    active: true,
  },
  {
    key: 'm-ops',
    title: 'Mois d’opérations',
    description: 'Effectuer 3 opérations ce mois-ci.',
    period: 'MONTHLY',
    metric: 'events_attended',
    target: 3,
    rewardXp: 60,
    active: true,
  },
  {
    key: 'm-academy',
    title: 'Mois d’étude',
    description: 'Terminer 3 modules d’Académie ce mois-ci.',
    period: 'MONTHLY',
    metric: 'academy_modules',
    target: 3,
    rewardXp: 80,
    active: true,
  },
  {
    key: 'm-contrib',
    title: 'Un geste pour la banque',
    description: 'Faire valider une contribution ce mois-ci.',
    period: 'MONTHLY',
    metric: 'contributions_validated',
    target: 1,
    rewardXp: 25,
    active: true,
  },
  {
    key: 'p-first',
    title: 'Premier pas',
    description: 'Terminer votre premier module d’Académie.',
    period: 'PERMANENT',
    metric: 'academy_modules',
    target: 1,
    rewardXp: 20,
    active: true,
  },
  {
    key: 'p-track',
    title: 'Cap sur le diplôme',
    description: 'Terminer un parcours d’Académie en entier.',
    period: 'PERMANENT',
    metric: 'academy_tracks',
    target: 1,
    rewardXp: 100,
    active: true,
  },
  {
    key: 'p-ops10',
    title: 'Dix opérations',
    description: 'Effectuer 10 opérations avec le clan.',
    period: 'PERMANENT',
    metric: 'events_attended',
    target: 10,
    rewardXp: 150,
    active: true,
  },
  {
    key: 'd-quiz',
    title: 'Quiz du jour',
    description: 'Réussir un quiz aujourd’hui.',
    period: 'DAILY',
    metric: 'academy_quiz_pass',
    target: 1,
    rewardXp: 5,
    active: false,
  },
];

// ---------------------------------------------------------------------------------------------------------------------- objectifs collectifs
export const CLAN_METRICS = {
  clan_events_attended: { label: 'Présences à des opérations', financial: false },
  clan_departures: { label: 'Départs collectifs effectués', financial: false },
  clan_academy_modules: { label: 'Modules d’Académie terminés', financial: false },
  clan_members_trained: { label: 'Membres ayant terminé au moins un module', financial: false },
  clan_contributions: { label: 'Jours de contribution validée (un par membre et par jour)', financial: true },
} as const;
export type ClanMetricKey = keyof typeof CLAN_METRICS;

export interface GoalSeed {
  key: string;
  title: string;
  description: string;
  metric: ClanMetricKey;
  target: number;
  stages: { at: number; label: string }[];
  rewardXp: number;
  /** Durée par défaut proposée à la création (jours). */
  days: number;
}
/** Objectifs proposés (création en un clic par l'administration ; jamais activés tout seuls). */
export const GOAL_SUGGESTIONS: readonly GoalSeed[] = [
  {
    key: 'ops-20',
    title: 'Vingt présences en opération',
    description: 'Le clan cumule 20 présences à des opérations.',
    metric: 'clan_events_attended',
    target: 20,
    stages: [
      { at: 5, label: 'Échauffement' },
      { at: 10, label: 'À mi-chemin' },
      { at: 15, label: 'Dernière ligne droite' },
    ],
    rewardXp: 50,
    days: 30,
  },
  {
    key: 'formation-5',
    title: 'Cinq membres formés',
    description: 'Cinq membres terminent au moins un module d’Académie.',
    metric: 'clan_members_trained',
    target: 5,
    stages: [
      { at: 2, label: 'Premiers diplômés' },
      { at: 4, label: 'Presque là' },
    ],
    rewardXp: 60,
    days: 45,
  },
  {
    key: 'depart-prepare',
    title: 'Départ collectif préparé',
    description: 'Dix présences à un départ collectif.',
    metric: 'clan_departures',
    target: 10,
    stages: [
      { at: 4, label: 'Les premiers sont prêts' },
      { at: 7, label: 'Le groupe se forme' },
    ],
    rewardXp: 80,
    days: 30,
  },
  {
    key: 'contrib-30',
    title: 'Trente contributions validées',
    description: 'Objectif financier VIRTUEL : lecture seule, aucun effet sur la banque.',
    metric: 'clan_contributions',
    target: 30,
    stages: [
      { at: 10, label: 'Un tiers' },
      { at: 20, label: 'Deux tiers' },
    ],
    rewardXp: 40,
    days: 30,
  },
];

/** Accomplissements collectifs du clan (calculés sur les mesures du clan, conservés après un Wipe car cumulés sur la durée de vie). */
export interface ClanMilestone {
  key: string;
  name: string;
  metric: ClanMetricKey;
  at: number;
  rarity: Rarity;
}
export const CLAN_MILESTONES: readonly ClanMilestone[] = [
  { key: 'c-ops-50', name: 'Cinquante présences', metric: 'clan_events_attended', at: 50, rarity: 'UNCOMMON' },
  { key: 'c-ops-250', name: 'Deux cent cinquante présences', metric: 'clan_events_attended', at: 250, rarity: 'EPIC' },
  { key: 'c-mod-100', name: 'Cent modules terminés', metric: 'clan_academy_modules', at: 100, rarity: 'RARE' },
  { key: 'c-train-15', name: 'Quinze membres formés', metric: 'clan_members_trained', at: 15, rarity: 'RARE' },
  { key: 'c-dep-30', name: 'Trente présences en départ collectif', metric: 'clan_departures', at: 30, rarity: 'EPIC' },
];

// ---------------------------------------------------------------------------------------------------------------------- périodes (heure du clan : Europe/Paris)
const TZ = 'Europe/Paris';
const partsFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});
function parisParts(d: Date): { y: number; m: number; d: number; h: number } {
  const o: Record<string, number> = {};
  for (const p of partsFmt.formatToParts(d)) if (p.type !== 'literal') o[p.type] = Number(p.value);
  return { y: o.year!, m: o.month!, d: o.day!, h: o.hour! };
}
/** Minuit (heure de Paris) du jour civil y-m-d, en instant UTC. */
export function parisMidnight(y: number, m: number, d: number): Date {
  const guess = Date.UTC(y, m - 1, d, 0, 0, 0);
  for (const off of [2, 1, 0]) {
    const cand = new Date(guess - off * 3_600_000);
    const p = parisParts(cand);
    if (p.y === y && p.m === m && p.d === d && p.h === 0) return cand;
  }
  return new Date(guess - 3_600_000);
}
const z = (n: number, w = 2): string => String(n).padStart(w, '0');
/** Semaine ISO (lundi → dimanche) du jour civil de Paris : { year, week, start (lundi 00:00 Paris) }. */
export function isoWeekOf(date: Date): { key: string; start: Date; end: Date } {
  const p = parisParts(date);
  const utcDay = new Date(Date.UTC(p.y, p.m - 1, p.d));
  const dow = (utcDay.getUTCDay() + 6) % 7; // 0 = lundi
  const monday = new Date(Date.UTC(p.y, p.m - 1, p.d - dow));
  const thursday = new Date(Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate() + 3));
  const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  const week = Math.floor((thursday.getTime() - yearStart) / 86_400_000 / 7) + 1;
  const start = parisMidnight(monday.getUTCFullYear(), monday.getUTCMonth() + 1, monday.getUTCDate());
  const next = new Date(Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate() + 7));
  const end = parisMidnight(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
  return { key: `${thursday.getUTCFullYear()}-W${z(week)}`, start, end };
}
export interface PeriodWindow {
  key: string;
  start: Date | null;
  end: Date | null;
}
/** Fenêtre de la période qui contient `at` (ou la période PERMANENT/EVENT sans bornes propres). */
export function periodWindow(period: ChallengePeriod, at: Date, bounds?: { startsAt?: Date | null; endsAt?: Date | null }): PeriodWindow {
  const p = parisParts(at);
  if (period === 'DAILY') {
    const start = parisMidnight(p.y, p.m, p.d);
    const nx = new Date(Date.UTC(p.y, p.m - 1, p.d + 1));
    return { key: `${p.y}-${z(p.m)}-${z(p.d)}`, start, end: parisMidnight(nx.getUTCFullYear(), nx.getUTCMonth() + 1, nx.getUTCDate()) };
  }
  if (period === 'WEEKLY') return isoWeekOf(at);
  if (period === 'MONTHLY') {
    const ny = p.m === 12 ? p.y + 1 : p.y;
    const nm = p.m === 12 ? 1 : p.m + 1;
    return { key: `${p.y}-${z(p.m)}`, start: parisMidnight(p.y, p.m, 1), end: parisMidnight(ny, nm, 1) };
  }
  return { key: 'ONCE', start: bounds?.startsAt ?? null, end: bounds?.endsAt ?? null };
}
