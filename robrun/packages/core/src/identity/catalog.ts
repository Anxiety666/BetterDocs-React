/**
 * Catalogue cosmétique d'EL ZOBIUM IDENTITY (phase 13.5) : données PURES (aucune dépendance à Prisma ni à Next), importables par le navigateur.
 *
 * Principes :
 *  - AUCUN second système de progression ni de récompenses : un cosmétique est DÉBLOQUÉ par un accomplissement qui existe déjà
 *    (niveau, palier de trophée, mesure de PROGRESSION : opérations, Académie, défis, objectifs collectifs, saisons).
 *    Le déblocage est DÉRIVÉ à chaque lecture (aucune table de déblocages) : un ancien membre récupère donc automatiquement tout ce
 *    à quoi il a droit, sans écriture dans le registre d'expérience.
 *  - Aucun achat (argent réel ou virtuel), aucune loterie, aucun avantage compétitif : un cosmétique ne donne jamais de permission,
 *    de rôle Discord ni d'expérience.
 *  - Les titres, trophées, écussons de niveau et médailles NE SONT PAS redéfinis ici : ils viennent des catalogues de PROGRESSION.
 */
import type { MetricKey, Rarity } from '../progression/catalog';

export type { Rarity };

export const COSMETIC_KINDS = ['frame', 'banner', 'accent', 'title', 'emblem', 'medal', 'trophy', 'seasonal', 'special'] as const;
export type CosmeticKind = (typeof COSMETIC_KINDS)[number];

export const KIND_LABEL: Record<CosmeticKind, string> = {
  frame: 'Cadres',
  banner: 'Bannières',
  accent: 'Couleurs',
  title: 'Titres',
  emblem: 'Emblèmes',
  medal: 'Médailles',
  trophy: 'Trophées',
  seasonal: 'Récompenses saisonnières',
  special: 'Récompenses spéciales',
};
/** À quoi sert concrètement chaque catégorie : où elle apparaît (affiché dans la collection). Aucune catégorie ne donne de pouvoir. */
export const KIND_USE: Record<CosmeticKind, string> = {
  frame:
    'Entoure votre avatar partout où les autres membres vous voient : classements, escouades, participants, annuaire, fiche de joueur.',
  banner: 'Fond de votre fiche de joueur et de votre carte exportée.',
  accent: 'Colore votre fiche, votre aperçu et l’embed Discord de /niveau.',
  title: 'S’affiche sous votre nom dans les classements, la fiche de joueur, la carte exportée et /niveau.',
  emblem: 'L’écusson de votre palier de niveau suit votre nom dans la fiche, la carte exportée et Discord ; il se porte tout seul.',
  medal: 'Marque vos accomplissements dans la liste de vos trophées ; elle se porte toute seule.',
  trophy: 'Se choisit pour la vitrine de votre fiche de joueur et de votre carte exportée (jusqu’à six).',
  seasonal: 'Distinction de collection : elle raconte votre parcours de saisons, sans effet sur l’apparence.',
  special: 'Distinction de collection : elle marque un accomplissement collectif ou secret, sans effet sur l’apparence.',
};
/** Catégories qu'un membre peut équiper (les trophées se choisissent via la vitrine ; emblèmes et médailles se portent d'eux-mêmes). */
export const EQUIPPABLE_KINDS = ['frame', 'banner', 'accent', 'title'] as const;
export type EquippableKind = (typeof EQUIPPABLE_KINDS)[number];

/** Condition de déblocage : toujours une donnée de PROGRESSION existante. */
export type UnlockCondition =
  | { kind: 'always' }
  | { kind: 'level'; level: number }
  | { kind: 'trophy'; key: string; tier: number }
  | { kind: 'metric'; metric: MetricKey; at: number }
  | { kind: 'rarity'; rarity: Rarity };

export interface CosmeticDef {
  /** `<catégorie>:<clé>` : identifiant stable, utilisé par l'API, les réglages et le journal d'audit. */
  id: string;
  kind: CosmeticKind;
  label: string;
  description: string;
  rarity: Rarity;
  condition: UnlockCondition;
  /** Secret : ni le nom, ni la description, ni la condition avant le déblocage. */
  secret?: boolean;
  /** Icône premium (identifiant du manifeste), facultative. */
  icon?: string;
  /** Cadres : forme et teinte du contour. */
  frameStyle?: 'plain' | 'double' | 'notched' | 'crown' | 'ring';
  /** Cadres à anneau illustré : diamètre de l'ouverture centrale, en fraction de la largeur de l'image (l'avatar s'y place). */
  hole?: number;
  /** Bannières : illustration de scène (fichier de `public/scenes`, sans extension) et positionnement. */
  scene?: string;
  position?: string;
  /** Teinte (hexadécimal) : contour d'un cadre, voile d'une bannière, couleur d'accent. */
  tint: string;
}

const id = (kind: string, key: string): string => `${kind}:${key}`;

// ------------------------------------------------------------------------------------------------------------------ cadres
export const FRAMES: readonly CosmeticDef[] = [
  {
    id: id('frame', 'recrue'),
    kind: 'frame',
    label: 'Cadre de recrue',
    description: 'Le cadre de base, remis à chaque membre.',
    rarity: 'COMMON',
    condition: { kind: 'always' },
    frameStyle: 'plain',
    tint: '#8a8a92',
  },
  {
    id: id('frame', 'acier'),
    kind: 'frame',
    label: 'Cadre d’acier',
    description: 'Un contour renforcé pour les membres qui ont pris leurs marques.',
    rarity: 'UNCOMMON',
    condition: { kind: 'level', level: 10 },
    frameStyle: 'plain',
    tint: '#a6b4c4',
  },
  {
    id: id('frame', 'operateur'),
    kind: 'frame',
    label: 'Cadre d’opérateur',
    description: 'Réservé aux membres présents sur le terrain.',
    rarity: 'RARE',
    condition: { kind: 'trophy', key: 'presence', tier: 3 },
    frameStyle: 'notched',
    tint: '#ef7d3c',
  },
  {
    id: id('frame', 'diplome'),
    kind: 'frame',
    label: 'Cadre du diplômé',
    description: 'Pour celles et ceux qui ont terminé un parcours complet de l’Académie.',
    rarity: 'RARE',
    condition: { kind: 'trophy', key: 'diplome', tier: 1 },
    frameStyle: 'double',
    tint: '#36c2b4',
  },
  {
    id: id('frame', 'veteran'),
    kind: 'frame',
    label: 'Cadre de vétéran',
    description: 'Le cadre des membres de niveau 30.',
    rarity: 'EPIC',
    condition: { kind: 'level', level: 30 },
    frameStyle: 'double',
    icon: 'profil-cadre-vitrine',
    tint: '#d9a73f',
  },
  {
    id: id('frame', 'couronne'),
    kind: 'frame',
    label: 'Cadre couronné',
    description: 'Le plus haut cadre : réservé aux légendes du clan.',
    rarity: 'LEGENDARY',
    condition: { kind: 'level', level: 75 },
    frameStyle: 'crown',
    icon: 'profil-cadre-legendaire',
    tint: '#f2c75c',
  },
  // Cadres à anneau illustré (13.6.1) : l'image détourée entoure l'avatar, qui se place dans son ouverture (`hole` = diamètre de l'ouverture
  // en fraction de la largeur de l'image, mesuré au détourage). `tint` reste le repli (listes minuscules, image indisponible).
  ...(
    [
      [
        'ronce',
        'Cadre de ronces',
        'Un fil barbelé sombre, pour ceux qui tiennent leur position.',
        'UNCOMMON',
        { kind: 'level', level: 5 },
        0.576,
        '#8d95a3',
      ],
      [
        'sentinelle',
        'Cadre de sentinelle',
        'Le hublot d’acier de celles et ceux qui montent la garde : dix opérations effectuées.',
        'RARE',
        { kind: 'metric', metric: 'events_attended', at: 10 },
        0.595,
        '#b4becb',
      ],
      [
        'forge',
        'Cadre de forge',
        'Un anneau chauffé à blanc, pour les membres de niveau 20.',
        'RARE',
        { kind: 'level', level: 20 },
        0.601,
        '#e0703a',
      ],
      [
        'cartographe',
        'Cadre du cartographe',
        'Une rose des vents : trois objectifs collectifs auxquels vous avez contribué.',
        'RARE',
        { kind: 'metric', metric: 'goals_helped', at: 3 },
        0.435,
        '#c9a45a',
      ],
      [
        'givre',
        'Cadre de givre',
        'Un anneau de glace pour votre première saison jouée.',
        'EPIC',
        { kind: 'metric', metric: 'seasons_played', at: 1 },
        0.579,
        '#9fd4f2',
      ],
      [
        'laurier',
        'Cadre de laurier',
        'La couronne de l’érudit : quinze quiz réussis.',
        'EPIC',
        { kind: 'trophy', key: 'erudit', tier: 3 },
        0.544,
        '#d2a94a',
      ],
      [
        'phare',
        'Cadre du phare',
        'Des balises allumées autour de votre avatar : niveau 50.',
        'EPIC',
        { kind: 'level', level: 50 },
        0.536,
        '#f0a640',
      ],
      [
        'aube',
        'Cadre de l’aube',
        'L’anneau d’or des légendes du clan : niveau 90.',
        'LEGENDARY',
        { kind: 'level', level: 90 },
        0.56,
        '#f2c75c',
      ],
    ] as const
  ).map(([key, label, description, rarity, condition, hole, tint]): CosmeticDef => ({
    id: id('frame', key),
    kind: 'frame',
    label,
    description,
    rarity,
    condition,
    frameStyle: 'ring',
    icon: `cadre-${key}`,
    hole,
    tint,
  })),
];

// ---------------------------------------------------------------------------------------------------------------- bannières
/** Bannières composées à partir des illustrations de scène DÉJÀ présentes sur le site (aucune génération), recadrées et teintées. */
export const BANNERS: readonly CosmeticDef[] = [
  {
    id: id('banner', 'quartier-general'),
    kind: 'banner',
    label: 'Quartier général',
    description: 'La bannière de départ : la salle de commandement.',
    rarity: 'COMMON',
    condition: { kind: 'always' },
    scene: 'home',
    position: '50% 40%',
    tint: '#e5483a',
  },
  {
    id: id('banner', 'bibliotheque'),
    kind: 'banner',
    label: 'Bibliothèque',
    description: 'Pour les curieux qui ont terminé leur premier module d’Académie.',
    rarity: 'UNCOMMON',
    condition: { kind: 'metric', metric: 'academy_modules', at: 1 },
    scene: 'wiki',
    position: '50% 45%',
    tint: '#62aee6',
  },
  {
    id: id('banner', 'amphitheatre'),
    kind: 'banner',
    label: 'Amphithéâtre',
    description: 'Pour les élèves assidus : cinq modules d’Académie terminés.',
    rarity: 'RARE',
    condition: { kind: 'trophy', key: 'etudiant', tier: 2 },
    scene: 'academy',
    position: '50% 35%',
    tint: '#36c2b4',
  },
  {
    id: id('banner', 'table-de-guerre'),
    kind: 'banner',
    label: 'Table de guerre',
    description: 'Pour les membres qui ont déjà effectué cinq opérations.',
    rarity: 'UNCOMMON',
    condition: { kind: 'metric', metric: 'events_attended', at: 5 },
    scene: 'strategy',
    position: '45% 50%',
    tint: '#e3a53c',
  },
  {
    id: id('banner', 'salle-des-veilles'),
    kind: 'banner',
    label: 'Salle des veilles',
    description: 'Pour les membres actifs pendant quatre semaines différentes.',
    rarity: 'UNCOMMON',
    condition: { kind: 'metric', metric: 'weeks_active', at: 4 },
    scene: 'live',
    position: '55% 40%',
    tint: '#ee6aa7',
  },
  {
    id: id('banner', 'poste-de-renseignement'),
    kind: 'banner',
    label: 'Poste de renseignement',
    description: 'Pour les membres qui ont réussi dix quiz.',
    rarity: 'RARE',
    condition: { kind: 'trophy', key: 'erudit', tier: 2 },
    scene: 'intel',
    position: '50% 45%',
    tint: '#a794ee',
  },
  {
    id: id('banner', 'nuit-du-clan'),
    kind: 'banner',
    label: 'Nuit du clan',
    description: 'La bannière des membres de niveau 25.',
    rarity: 'EPIC',
    condition: { kind: 'level', level: 25 },
    scene: 'login',
    position: '50% 55%',
    tint: '#9aa6bb',
  },
  {
    id: id('banner', 'aube-legendaire'),
    kind: 'banner',
    label: 'Aube légendaire',
    description: 'Le sommet de la collection : niveau 75.',
    rarity: 'LEGENDARY',
    condition: { kind: 'level', level: 75 },
    scene: 'home',
    position: '50% 20%',
    tint: '#f2c75c',
  },
  // Fonds de carte illustrés (13.6.1) : six scènes dédiées (`public/scenes/card-*.webp`, variante téléphone `-tel`).
  ...(
    [
      [
        'forge',
        'Forge du clan',
        'Un atelier en pleine chauffe : dix défis accomplis.',
        'RARE',
        { kind: 'metric', metric: 'challenges_completed', at: 10 },
        '#e0703a',
      ],
      [
        'veille',
        'Veille radio',
        'Une table de radio dans la nuit : huit semaines actives.',
        'UNCOMMON',
        { kind: 'metric', metric: 'weeks_active', at: 8 },
        '#62aee6',
      ],
      [
        'archives',
        'Archives',
        'Des rayonnages à perte de vue : dix modules d’Académie terminés.',
        'RARE',
        { kind: 'metric', metric: 'academy_modules', at: 10 },
        '#c9a45a',
      ],
      [
        'convoi',
        'Convoi',
        'Un convoi sur la route : deux départs collectifs effectués.',
        'RARE',
        { kind: 'metric', metric: 'departures_attended', at: 2 },
        '#e3a53c',
      ],
      [
        'givre',
        'Avant-poste gelé',
        'Un campement sous la neige : deux saisons jouées.',
        'EPIC',
        { kind: 'metric', metric: 'seasons_played', at: 2 },
        '#9fd4f2',
      ],
      ['legende', 'Légende', 'La plus belle scène de la collection : niveau 90.', 'LEGENDARY', { kind: 'level', level: 90 }, '#f2c75c'],
    ] as const
  ).map(([key, label, description, rarity, condition, tint]): CosmeticDef => ({
    id: id('banner', `carte-${key}`),
    kind: 'banner',
    label,
    description,
    rarity,
    condition,
    scene: `card-${key}`,
    position: '50% 50%',
    tint,
  })),
];

// ------------------------------------------------------------------------------------------------------------------ couleurs
/** Couleurs d'accent : toutes lisibles sur le fond sombre du site (contraste ≥ 4,5 pour du texte de 14 px). */
export const ACCENTS: readonly CosmeticDef[] = [
  {
    id: id('accent', 'braise'),
    kind: 'accent',
    label: 'Braise',
    description: 'La couleur du clan.',
    rarity: 'COMMON',
    condition: { kind: 'always' },
    tint: '#ec6b5e',
  },
  {
    id: id('accent', 'ambre'),
    kind: 'accent',
    label: 'Ambre',
    description: 'Un orange chaud, disponible pour tous.',
    rarity: 'COMMON',
    condition: { kind: 'always' },
    tint: '#e3a53c',
  },
  {
    id: id('accent', 'sauge'),
    kind: 'accent',
    label: 'Sauge',
    description: 'Un vert posé, disponible pour tous.',
    rarity: 'COMMON',
    condition: { kind: 'always' },
    tint: '#52c48f',
  },
  {
    id: id('accent', 'azur'),
    kind: 'accent',
    label: 'Azur',
    description: 'Un bleu clair, disponible pour tous.',
    rarity: 'COMMON',
    condition: { kind: 'always' },
    tint: '#62aee6',
  },
  {
    id: id('accent', 'lagon'),
    kind: 'accent',
    label: 'Lagon',
    description: 'Un turquoise réservé aux membres de niveau 5.',
    rarity: 'UNCOMMON',
    condition: { kind: 'level', level: 5 },
    tint: '#36c2b4',
  },
  {
    id: id('accent', 'orchidee'),
    kind: 'accent',
    label: 'Orchidée',
    description: 'Un violet réservé aux membres de niveau 15.',
    rarity: 'RARE',
    condition: { kind: 'level', level: 15 },
    tint: '#a794ee',
  },
  {
    id: id('accent', 'camelia'),
    kind: 'accent',
    label: 'Camélia',
    description: 'Un rose vif pour les membres qui ont terminé un parcours d’Académie.',
    rarity: 'RARE',
    condition: { kind: 'metric', metric: 'academy_tracks', at: 1 },
    tint: '#ee6aa7',
  },
  {
    id: id('accent', 'or-ancien'),
    kind: 'accent',
    label: 'Or ancien',
    description: 'Un doré réservé aux membres de niveau 50.',
    rarity: 'EPIC',
    condition: { kind: 'level', level: 50 },
    tint: '#f2c75c',
  },
];

// ---------------------------------------------------------------------------------------- récompenses saisonnières et spéciales
/** Distinctions de collection (non équipables) : elles racontent un parcours ; le cadre ou la bannière correspondants sont ailleurs. */
export const SEASONAL: readonly CosmeticDef[] = [
  {
    id: id('seasonal', 'premiere-saison'),
    kind: 'seasonal',
    label: 'Première saison',
    description: 'Avoir joué une saison de PROGRESSION.',
    rarity: 'RARE',
    condition: { kind: 'metric', metric: 'seasons_played', at: 1 },
    icon: 'trophee-argent',
    tint: '#e3a53c',
  },
  {
    id: id('seasonal', 'habitue-des-saisons'),
    kind: 'seasonal',
    label: 'Habitué des saisons',
    description: 'Avoir joué trois saisons de PROGRESSION.',
    rarity: 'EPIC',
    condition: { kind: 'metric', metric: 'seasons_played', at: 3 },
    icon: 'trophee-or',
    tint: '#e3a53c',
  },
  {
    id: id('seasonal', 'veteran-des-saisons'),
    kind: 'seasonal',
    label: 'Vétéran des saisons',
    description: 'Avoir joué six saisons de PROGRESSION.',
    rarity: 'LEGENDARY',
    condition: { kind: 'metric', metric: 'seasons_played', at: 6 },
    icon: 'trophee-couronne',
    tint: '#f2c75c',
  },
];
export const SPECIAL: readonly CosmeticDef[] = [
  {
    id: id('special', 'esprit-de-clan'),
    kind: 'special',
    label: 'Esprit de clan',
    description: 'Avoir contribué à trois objectifs collectifs.',
    rarity: 'RARE',
    condition: { kind: 'metric', metric: 'goals_helped', at: 3 },
    icon: 'clan-objectif',
    tint: '#52c48f',
  },
  {
    id: id('special', 'defis-releves'),
    kind: 'special',
    label: 'Défis relevés',
    description: 'Avoir accompli vingt défis.',
    rarity: 'EPIC',
    condition: { kind: 'metric', metric: 'challenges_completed', at: 20 },
    icon: 'defi-hebdo',
    tint: '#ef7d3c',
  },
  {
    id: id('special', 'bibliothecaire'),
    kind: 'special',
    label: 'Sceau du bibliothécaire',
    description: 'Une distinction secrète liée à l’Académie.',
    rarity: 'LEGENDARY',
    condition: { kind: 'trophy', key: 'secret-bibliothecaire', tier: 1 },
    secret: true,
    icon: 'academie-diplome',
    tint: '#f2c75c',
  },
  {
    id: id('special', 'semaine-de-feu'),
    kind: 'special',
    label: 'Flamme de la semaine de feu',
    description: 'Une distinction secrète liée aux opérations.',
    rarity: 'EPIC',
    condition: { kind: 'trophy', key: 'secret-semaine-de-feu', tier: 1 },
    secret: true,
    icon: 'cc-operations',
    tint: '#e5483a',
  },
];

/** Cosmétiques propres à l'identité (les titres, trophées, écussons et médailles viennent de PROGRESSION). */
export const OWN_COSMETICS: readonly CosmeticDef[] = [...FRAMES, ...BANNERS, ...ACCENTS, ...SEASONAL, ...SPECIAL];
export const OWN_BY_ID: ReadonlyMap<string, CosmeticDef> = new Map(OWN_COSMETICS.map((c) => [c.id, c]));

/** Valeurs par défaut (toujours disponibles, jamais verrouillées). */
export const DEFAULT_FRAME = 'frame:recrue';
export const DEFAULT_BANNER = 'banner:quartier-general';
export const DEFAULT_ACCENT = 'accent:braise';

/** Identifiants d'icônes référencés par ce catalogue (contrôlés contre le manifeste par un test). */
export const IDENTITY_ICON_IDS: readonly string[] = [...new Set(OWN_COSMETICS.flatMap((c) => (c.icon ? [c.icon] : [])))];

/** Clé courte (sans catégorie) stockée en base : `frame:acier` → `acier`. */
export const shortKey = (cosmeticId: string): string => cosmeticId.slice(cosmeticId.indexOf(':') + 1);
export const fullId = (kind: 'frame' | 'banner' | 'accent', key: string | null | undefined, fallback: string): string => {
  if (!key) return fallback;
  const candidate = `${kind}:${key}`;
  return OWN_BY_ID.has(candidate) ? candidate : fallback;
};

// ------------------------------------------------------------------------------------------------------------------ préférences
export const UNIVERSE_IDS = ['home', 'wiki', 'strategy', 'academy', 'intel', 'live', 'command', 'clan', 'progress'] as const;
export const DENSITIES = ['compact', 'detailed'] as const;
export type Density = (typeof DENSITIES)[number];
export interface IdentityPrefs {
  /** Pages favorites, dans l'ordre choisi (chemins internes ; le serveur ne les expose que si la page reste autorisée). */
  shortcuts: string[];
  /** Univers favoris (jamais un droit : ordre et mise en avant seulement). */
  universes: string[];
  density: Density;
  /** `null` = suivre le réglage du système. */
  reduceMotion: boolean | null;
}
export const DEFAULT_PREFS: IdentityPrefs = { shortcuts: [], universes: [], density: 'detailed', reduceMotion: null };
export const MAX_SHORTCUTS = 12;
export const MAX_UNIVERSES = 4;
export const BIO_MAX = 200;
