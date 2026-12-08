import type { PermissionKey } from '../permissions/catalog';

/**
 * Catalogue des commandes Discord (phase 4). UNE seule source : l'enregistrement sur le serveur, le contrôle d'accès, la
 * commande /aide et le panneau d'administration du site s'appuient sur cette liste.
 *
 * Les commandes ne portent AUCUNE règle métier : elles appellent les services de la phase 3 et vérifient, à chaque
 * utilisation, les mêmes permissions que le site. Les permissions exigées ci-dessous sont celles du catalogue du site.
 */
export const COMMAND_NAMES = [
  'profil',
  'rapporte',
  'depense',
  'classement',
  'finances',
  'historique',
  'site',
  'aide',
  'banque',
  'recette',
  'decaissement',
  // Phase 10 : renseignements sur le jeu (lecture seule, données publiques MetaForge et Steam)
  'serveurs',
  'wipe',
  'joueurs',
  'actualites',
] as const;
export type CommandName = (typeof COMMAND_NAMES)[number];

export function isCommandName(value: unknown): value is CommandName {
  return typeof value === 'string' && (COMMAND_NAMES as readonly string[]).includes(value);
}

/** Types d'options de l'API Discord utilisés. */
export const OPTION_TYPE = { STRING: 3, INTEGER: 4, BOOLEAN: 5, USER: 6 } as const;

export interface CommandOptionSpec {
  type: number;
  name: string;
  description: string;
  required?: boolean;
  choices?: readonly { name: string; value: string }[];
  min_length?: number;
  max_length?: number;
  min_value?: number;
  max_value?: number;
  /** Saisie assistée (liste de suggestions fournie par le bot). */
  autocomplete?: boolean;
}

export interface CommandSpec {
  name: CommandName;
  description: string;
  /** Texte de la commande /aide. */
  usage: string;
  /** Toutes ces permissions du SITE sont exigées. */
  required: readonly PermissionKey[];
  /** Permissions dont la commande tient compte pour filtrer sa réponse (fraîcheur contrôlée comme les exigées). */
  considered: readonly PermissionKey[];
  /** Écrit des données financières (confirmation obligatoire, vérification en direct). */
  writes: boolean;
  /**
   * Le contenu peut être publié dans le salon (option `publier`) SI l'administrateur l'a explicitement autorisé.
   * Jamais pour une écriture ni pour l'historique (motifs, auteurs, commentaires).
   */
  shareable: boolean;
  options: readonly CommandOptionSpec[];
}

export const PERIOD_CHOICES = [
  { name: 'Aujourd’hui', value: 'today' },
  { name: 'Cette semaine', value: 'week' },
  { name: 'Ce mois-ci', value: 'month' },
  { name: 'Depuis toujours', value: 'all' },
] as const;

export const SORT_CHOICES = [
  { name: 'Rentabilité (ratio)', value: 'ratio' },
  { name: 'Bénéfice net', value: 'net' },
  { name: 'Argent rapporté', value: 'earned' },
  { name: 'Argent dépensé', value: 'spent' },
  { name: 'Nombre de transactions', value: 'count' },
] as const;

const player = (description: string, required: boolean): CommandOptionSpec => ({
  type: OPTION_TYPE.USER,
  name: 'joueur',
  description,
  required,
});
const period: CommandOptionSpec = {
  type: OPTION_TYPE.STRING,
  name: 'periode',
  description: 'Période (par défaut : depuis toujours)',
  choices: PERIOD_CHOICES,
};
const page: CommandOptionSpec = { type: OPTION_TYPE.INTEGER, name: 'page', description: 'Numéro de page', min_value: 1, max_value: 1000 };

const amount: CommandOptionSpec = {
  type: OPTION_TYPE.STRING,
  name: 'montant',
  description: 'Montant en pièces (nombre entier, ex. 25000)',
  required: true,
  min_length: 1,
  max_length: 25,
};
const comment: CommandOptionSpec = {
  type: OPTION_TYPE.STRING,
  name: 'commentaire',
  description: 'Commentaire facultatif (300 caractères maximum)',
  max_length: 300,
};

const category: CommandOptionSpec = {
  type: OPTION_TYPE.STRING,
  name: 'categorie',
  description: 'Catégorie de l’opération (choisissez dans la liste)',
  required: true,
  autocomplete: true,
  min_length: 1,
  max_length: 80,
};

export const COMMANDS: readonly CommandSpec[] = [
  {
    name: 'profil',
    description: 'Profil financier d’un joueur (rapporté, dépensé, bénéfice net, ratio)',
    usage: '`/profil [joueur]` — profil financier d’un joueur (le vôtre par défaut).',
    required: ['contributions.view'],
    considered: ['contributions.leaderboard.view'],
    writes: false,
    shareable: true,
    options: [player('Le joueur (vous par défaut)', false)],
  },
  {
    name: 'rapporte',
    description: 'Enregistrer de l’argent rapporté par un joueur (confirmation demandée)',
    usage: '`/rapporte joueur montant [commentaire]` — enregistre de l’argent rapporté par un joueur de rang inférieur au vôtre.',
    required: ['contributions.create'],
    considered: [],
    writes: true,
    shareable: false,
    options: [player('Le joueur qui a rapporté l’argent', true), amount, comment],
  },
  {
    name: 'depense',
    description: 'Enregistrer de l’argent dépensé pour un joueur (confirmation demandée)',
    usage: '`/depense joueur montant [commentaire]` — enregistre de l’argent dépensé pour un joueur de rang inférieur au vôtre.',
    required: ['contributions.create'],
    considered: [],
    writes: true,
    shareable: false,
    options: [player('Le joueur pour qui l’argent a été dépensé', true), amount, comment],
  },
  {
    name: 'classement',
    description: 'Classement de rentabilité des joueurs (ou par net, rapporté, dépensé, transactions)',
    usage: '`/classement [tri] [periode] [page]` — classement de rentabilité des joueurs.',
    required: ['contributions.leaderboard.view'],
    considered: [],
    writes: false,
    shareable: true,
    options: [
      { type: OPTION_TYPE.STRING, name: 'tri', description: 'Critère de tri (rentabilité par défaut)', choices: SORT_CHOICES },
      period,
      page,
    ],
  },
  {
    name: 'finances',
    description: 'Bilan financier du clan (rapporté, dépensé, bénéfice net, ratio)',
    usage: '`/finances [periode]` — bilan financier du clan sur une période.',
    required: ['contributions.view'],
    considered: ['contributions.leaderboard.view'],
    writes: false,
    shareable: true,
    options: [period],
  },
  {
    name: 'historique',
    description: 'Historique des transactions d’un joueur',
    usage: '`/historique joueur [type] [page]` — transactions détaillées d’un joueur.',
    required: ['contributions.history.view'],
    considered: [],
    writes: false,
    shareable: false,
    options: [
      player('Le joueur', true),
      {
        type: OPTION_TYPE.STRING,
        name: 'type',
        description: 'Type de transaction',
        choices: [
          { name: 'Toutes', value: 'all' },
          { name: 'Argent rapporté', value: 'CONTRIBUTION' },
          { name: 'Argent dépensé', value: 'EXPENSE' },
        ],
      },
      page,
    ],
  },
  {
    name: 'site',
    description: 'Lien vers le site privé du clan',
    usage: '`/site` — lien vers le site du clan.',
    required: [],
    considered: ['dashboard.view'],
    writes: false,
    shareable: true,
    options: [],
  },
  {
    name: 'aide',
    description: 'Commandes accessibles avec vos droits',
    usage: '`/aide` — cette liste.',
    required: [],
    considered: [],
    writes: false,
    shareable: false,
    options: [],
  },
  {
    name: 'banque',
    description: 'Solde calculé de la caisse du clan et statistiques',
    usage: '`/banque [periode]` — solde calculé de la caisse du clan, recettes, dépenses et répartition (privé par défaut).',
    required: ['treasury.view'],
    considered: [],
    writes: false,
    shareable: true,
    options: [period],
  },
  {
    name: 'recette',
    description: 'Enregistrer une recette collective de la caisse du clan (confirmation demandée)',
    usage: '`/recette montant categorie [commentaire]` — enregistre une recette collective (indépendante des finances des joueurs).',
    required: ['treasury.create'],
    considered: [],
    writes: true,
    shareable: false,
    options: [amount, category, comment],
  },
  {
    name: 'decaissement',
    description: 'Enregistrer une dépense collective de la caisse du clan (confirmation demandée)',
    usage: '`/decaissement montant categorie [commentaire]` — enregistre une dépense collective (indépendante des finances des joueurs).',
    required: ['treasury.create'],
    considered: [],
    writes: true,
    shareable: false,
    options: [amount, category, comment],
  },
  // Phase 10 : renseignements sur le jeu. Lecture seule, données publiques (MetaForge, Steam), source et date d'actualisation affichées.
  {
    name: 'serveurs',
    description: 'Serveurs de jeu ouverts (MetaForge) : nombre par région et derniers serveurs ouverts',
    usage: '`/serveurs [region] [type]` — serveurs de jeu ouverts, derniers ouverts et serveur du clan.',
    required: ['intel.view'],
    considered: [],
    writes: false,
    shareable: true,
    options: [
      {
        type: OPTION_TYPE.STRING,
        name: 'region',
        description: 'Région (toutes par défaut)',
        choices: [
          { name: 'Europe', value: 'eu' },
          { name: 'Amérique du Nord', value: 'na' },
        ],
      },
      {
        type: OPTION_TYPE.STRING,
        name: 'type',
        description: 'Type de serveur (tous par défaut)',
        choices: [
          { name: 'Nouveaux joueurs', value: 'first-timers' },
          { name: 'Vétérans', value: 'veterans' },
        ],
      },
    ],
  },
  {
    name: 'wipe',
    description: 'Serveur du clan et Wipe ESTIMÉ (estimation, jamais une date annoncée)',
    usage: '`/wipe` — serveur actuel du clan et estimation de sa fin. Aucun Wipe n’est lancé par cette commande.',
    required: ['intel.view'],
    considered: [],
    writes: false,
    shareable: true,
    options: [],
  },
  {
    name: 'joueurs',
    description: 'Joueurs connectés sur Steam et tendance sur 24 heures',
    usage: '`/joueurs` — nombre de joueurs connectés sur Steam, tendance et pic sur 24 h.',
    required: ['intel.view'],
    considered: [],
    writes: false,
    shareable: true,
    options: [],
  },
  {
    name: 'actualites',
    description: 'Dernières actualités et mises à jour du jeu (Steam)',
    usage: '`/actualites [nombre]` — dernières actualités du jeu avec le lien vers la publication originale.',
    required: ['intel.view'],
    considered: [],
    writes: false,
    shareable: true,
    options: [
      { type: OPTION_TYPE.INTEGER, name: 'nombre', description: 'Nombre d’articles (1 à 5, défaut 3)', min_value: 1, max_value: 5 },
    ],
  },
];

const BY_NAME: ReadonlyMap<string, CommandSpec> = new Map(COMMANDS.map((c) => [c.name, c]));
export function getCommandSpec(name: string): CommandSpec | undefined {
  return BY_NAME.get(name);
}

/** Option facultative « publier », ajoutée UNIQUEMENT aux commandes publiables dont la publication est autorisée par l'administrateur. */
export const PUBLISH_OPTION: CommandOptionSpec = {
  type: OPTION_TYPE.BOOLEAN,
  name: 'publier',
  description: 'Publier la réponse dans le salon (sinon, réponse privée)',
};
