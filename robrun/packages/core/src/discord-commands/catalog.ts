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
  // Phase 12.1 : ZOBIUM INTELLIGENCE (assistant à règles, connaissances du jeu uniquement)
  'question',
  'guide',
  'item',
  'cle',
  'arme',
  'comparer',
  'braquage',
  'loot',
  'rentabilite',
  'vehicule',
  'base',
  'recherche',
  'carte',
  'astuce',
  'debutant',
  'police',
  'prison',
  // Phase 12.3 : ZOBIUM STRATEGY (calculateurs ; le site détaille)
  'equipement',
  'progression',
  // Phase 13.3 : PROGRESSION (lecture seule ; `/progression` désignait déjà le calculateur STRATEGY, d'où `/niveau`)
  'niveau',
  'succes',
  'defis',
  'titres',
  'objectifs',
] as const;
export type CommandName = (typeof COMMAND_NAMES)[number];

export function isCommandName(value: unknown): value is CommandName {
  return typeof value === 'string' && (COMMAND_NAMES as readonly string[]).includes(value);
}

/** Types d'options de l'API Discord utilisés. */
export const OPTION_TYPE = { SUB_COMMAND: 1, STRING: 3, INTEGER: 4, BOOLEAN: 5, USER: 6, CHANNEL: 7, ROLE: 8 } as const;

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
  /** Option « salon » : types de salon acceptés (0 = texte, 5 = annonces). */
  channel_types?: readonly number[];
  /** Saisie assistée (liste de suggestions fournie par le bot). */
  autocomplete?: boolean;
  /** Sous-commande : ses propres options. */
  options?: readonly CommandOptionSpec[];
  /** Sous-commande lisible publiquement : reçoit l'option `publier` quand l'administrateur l'a autorisée. */
  publishable?: boolean;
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

const name = (description: string, required = false): CommandOptionSpec => ({
  type: OPTION_TYPE.STRING,
  name: 'nom',
  description,
  required,
  autocomplete: true,
  min_length: 1,
  max_length: 100,
});
const topic = (description: string, required = false): CommandOptionSpec => ({
  type: OPTION_TYPE.STRING,
  name: 'sujet',
  description,
  required,
  autocomplete: true,
  min_length: 1,
  max_length: 100,
});
const budget: CommandOptionSpec = {
  type: OPTION_TYPE.STRING,
  name: 'budget',
  description: 'Budget en dollars du jeu (ex. 50000, 50k)',
  min_length: 1,
  max_length: 20,
};
const players: CommandOptionSpec = {
  type: OPTION_TYPE.INTEGER,
  name: 'joueurs',
  description: 'Nombre de joueurs dans l’équipe',
  min_value: 1,
  max_value: 16,
};

/**
 * Commandes de ZOBIUM INTELLIGENCE : assistant à règles (aucun modèle de langage) qui répond à partir des fiches de l'encyclopédie.
 * Elles exigent `wiki.view` (comme la page du site), ne lisent et n'écrivent aucune donnée de membre, et leurs réponses sont privées par défaut.
 */
const zi = (spec: {
  name: CommandName;
  description: string;
  usage: string;
  options: readonly CommandOptionSpec[];
  shareable?: boolean;
}): CommandSpec => ({
  ...spec,
  required: ['wiki.view'],
  considered: [],
  writes: false,
  ...(spec.shareable === false ? { shareable: false } : { shareable: true }),
});

export const ZOBIUM_COMMANDS: readonly CommandSpec[] = [
  zi({
    name: 'question',
    description: 'Poser une question libre sur ROB RUN à l’assistant ZOBIUM INTELLIGENCE',
    usage: '`/question texte` — question libre en français ; l’assistant garde votre budget et votre équipe pour la suite.',
    options: [{ type: OPTION_TYPE.STRING, name: 'texte', description: 'Votre question', required: true, min_length: 2, max_length: 300 }],
  }),
  zi({
    name: 'guide',
    description: 'Trouver un guide ou une mécanique du jeu',
    usage: '`/guide [sujet]` — guides et mécaniques de l’encyclopédie.',
    options: [topic('Sujet du guide (saisie assistée)')],
  }),
  zi({
    name: 'item',
    description: 'Fiche d’un objet : prix, revente, lieu, liens',
    usage: '`/item nom` — fiche d’un objet (noms français ou anglais).',
    options: [name('Nom de l’objet (saisie assistée)', true)],
  }),
  zi({
    name: 'cle',
    description: 'Fiche d’une clé ou d’une carte : où elle s’utilise',
    usage: '`/cle nom` — clés, cartes d’accès et ce qu’elles ouvrent.',
    options: [name('Nom de la clé (saisie assistée)', true)],
  }),
  zi({
    name: 'arme',
    description: 'Choisir une arme selon votre budget et la distance, ou voir sa fiche',
    usage: '`/arme [nom] [budget] [portee]` — fiche d’une arme, ou classement selon le budget.',
    options: [
      name('Nom de l’arme (facultatif)'),
      budget,
      {
        type: OPTION_TYPE.STRING,
        name: 'portee',
        description: 'Distance de combat',
        choices: [
          { name: 'Courte distance', value: 'courte' },
          { name: 'Longue distance', value: 'longue' },
        ],
      },
    ],
  }),
  zi({
    name: 'comparer',
    description: 'Comparer deux objets, armes ou véhicules',
    usage: '`/comparer a b` — tableau comparatif de deux fiches.',
    options: [
      { ...name('Première fiche', true), name: 'a' },
      { ...name('Seconde fiche', true), name: 'b' },
    ],
  }),
  zi({
    name: 'braquage',
    description: 'Braquages : gain estimé, matériel, sécurité',
    usage: '`/braquage [nom] [joueurs] [budget]` — fiche d’un braquage ou classement estimé.',
    options: [
      name('Nom du braquage (facultatif)'),
      players,
      budget,
      {
        type: OPTION_TYPE.STRING,
        name: 'niveau',
        description: 'Votre niveau',
        choices: [
          { name: 'Débutant', value: 'debutant' },
          { name: 'Expert', value: 'expert' },
        ],
      },
    ],
  }),
  zi({
    name: 'loot',
    description: 'Butin possible d’un braquage ou d’un lieu',
    usage: '`/loot nom` — butin et matériel listés pour un braquage.',
    options: [name('Nom du braquage (saisie assistée)', true)],
  }),
  zi({
    name: 'rentabilite',
    description: 'Braquages les plus rentables selon votre budget et votre équipe',
    usage: '`/rentabilite [budget] [joueurs]` — gain net estimé (hypothèses affichées).',
    options: [budget, players],
  }),
  zi({
    name: 'vehicule',
    description: 'Comparer les véhicules selon votre budget',
    usage: '`/vehicule [nom] [budget]` — véhicules, prix et statistiques.',
    options: [name('Nom du véhicule (facultatif)'), budget],
  }),
  zi({
    name: 'base',
    description: 'Tout savoir sur la base : location, construction, rangement',
    usage: '`/base [sujet]` — guides sur la base.',
    options: [topic('Sujet (facultatif)')],
  }),
  zi({
    name: 'recherche',
    description: 'Conditions de déblocage et recherches du jeu',
    usage: '`/recherche [sujet]` — recherches, déblocages et leurs conditions.',
    options: [topic('Sujet (facultatif)')],
  }),
  zi({
    name: 'carte',
    description: 'Lieux documentés : où se trouve un objet ou un braquage',
    usage: '`/carte lieu` — lieux documentés dans les fiches (aucune coordonnée inventée).',
    options: [{ ...name('Lieu, objet ou braquage', true), name: 'lieu' }],
  }),
  zi({
    name: 'astuce',
    description: 'Astuces du jeu, éventuellement sur un sujet',
    usage: '`/astuce [sujet]` — astuces de l’encyclopédie.',
    options: [topic('Sujet (facultatif)')],
  }),
  zi({
    name: 'debutant',
    description: 'Conseils pour débuter et erreurs à éviter',
    usage: '`/debutant [sujet]` — premiers pas et erreurs de débutant.',
    options: [topic('Sujet (facultatif)')],
  }),
  zi({
    name: 'police',
    description: 'Comment fonctionne la police et comment lui échapper',
    usage: '`/police [sujet]` — mécaniques de la police.',
    options: [topic('Sujet (facultatif)')],
  }),
  zi({
    name: 'prison',
    description: 'Comment fonctionne la prison',
    usage: '`/prison [sujet]` — prison, peine et évasion.',
    options: [topic('Sujet (facultatif)')],
  }),
  zi({
    name: 'equipement',
    shareable: false,
    description: 'Équipement conseillé pour un budget (ZOBIUM STRATEGY)',
    usage: '`/equipement budget [style]` — répartition du budget par poste ; le site propose le planificateur complet.',
    options: [
      { ...budget, required: true },
      {
        type: OPTION_TYPE.STRING,
        name: 'style',
        description: 'Style de jeu',
        choices: [
          { name: 'Polyvalent', value: 'polyvalent' },
          { name: 'Courte distance', value: 'courte' },
          { name: 'Longue distance', value: 'longue' },
          { name: 'Économique', value: 'economique' },
        ],
      },
    ],
  }),
  zi({
    name: 'progression',
    shareable: false,
    description: 'Ordre et coût pour atteindre vos objectifs (ZOBIUM STRATEGY)',
    usage: '`/progression objectifs` — armes, véhicules ou braquages séparés par des virgules ; coût cumulé et prérequis documentés.',
    options: [
      {
        type: OPTION_TYPE.STRING,
        name: 'objectifs',
        description: 'Objectifs séparés par des virgules (ex. AK-47, Sniper, Grand Hôtel)',
        required: true,
        min_length: 2,
        max_length: 300,
      },
    ],
  }),
];

/** Phase 13.3 : commandes de PROGRESSION. Lecture seule de l'état déjà synchronisé par le site ; réponses privées ; droit du site `profile.view`. */
const prog = (name: CommandName, description: string, usage: string): CommandSpec => ({
  name,
  description,
  usage,
  required: ['profile.view'],
  considered: ['contributions.view'],
  writes: false,
  shareable: false,
  options: [],
});
export const PROGRESSION_COMMANDS: readonly CommandSpec[] = [
  prog(
    'niveau',
    'Votre niveau, votre expérience et vos prochaines récompenses',
    '`/niveau` — niveau, barre d’expérience, titre équipé et prochains paliers.',
  ),
  prog(
    'succes',
    'Vos trophées et ceux qui sont presque à portée',
    '`/succes` — trophées débloqués par catégorie et accomplissements proches (les secrets restent cachés).',
  ),
  prog('defis', 'Vos défis en cours', '`/defis` — défis quotidiens, hebdomadaires, mensuels et d’événement, sans obligation.'),
  prog('titres', 'Vos titres honorifiques', '`/titres` — titres débloqués et à débloquer ; l’équipement se fait sur le site.'),
  prog('objectifs', 'Objectifs collectifs du clan', '`/objectifs` — avancement des objectifs et accomplissements collectifs.'),
];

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
    description: 'Départ collectif du clan : planifier, modifier, consulter, annuler ; estimation du Wipe',
    usage: [
      '`/wipe planifier date heure [serveur] [region] [message] [role]` — planifie le prochain départ du clan (heure de Paris, réservé aux planificateurs).',
      '`/wipe modifier` — change la date, l’heure, le serveur ou le message : le message Discord est mis à jour tout seul.',
      '`/wipe annoncer [salon]` — publie le départ déjà planifié dans un salon (aperçu, confirmation, lien du message) ; relance un envoi échoué.',
      '`/wipe infos` — prochain départ, compte à rebours et participants. `/wipe annuler confirmer:True` — annule (participants prévenus).',
      '`/wipe estimation` — serveur du clan et fin ESTIMÉE. Aucune de ces commandes ne lance un Wipe ni ne touche aux finances.',
    ].join('\n'),
    required: ['intel.view'],
    considered: ['events.view', 'departures.plan'],
    writes: false,
    shareable: true,
    options: [
      {
        type: OPTION_TYPE.SUB_COMMAND,
        name: 'planifier',
        description: 'Planifier le prochain départ collectif du clan',
        options: [
          {
            type: OPTION_TYPE.STRING,
            name: 'date',
            description: 'Date, format JJ/MM/AAAA (heure de Paris)',
            required: true,
            min_length: 8,
            max_length: 10,
          },
          {
            type: OPTION_TYPE.STRING,
            name: 'heure',
            description: 'Heure, format HH:MM (heure de Paris)',
            required: true,
            min_length: 3,
            max_length: 5,
          },
          { type: OPTION_TYPE.STRING, name: 'serveur', description: 'Nom du serveur (facultatif, « À déterminer » sinon)', max_length: 80 },
          {
            type: OPTION_TYPE.STRING,
            name: 'region',
            description: 'Région (Europe par défaut)',
            choices: [
              { name: 'Europe', value: 'EU' },
              { name: 'Amérique du Nord', value: 'NA' },
            ],
          },
          { type: OPTION_TYPE.STRING, name: 'message', description: 'Message personnalisé (400 caractères maximum)', max_length: 400 },
          { type: OPTION_TYPE.ROLE, name: 'role', description: 'Rôle à notifier à la publication' },
        ],
      },
      {
        type: OPTION_TYPE.SUB_COMMAND,
        name: 'modifier',
        description: 'Modifier la date, l’heure, le serveur ou le message du prochain départ',
        options: [
          { type: OPTION_TYPE.STRING, name: 'date', description: 'Nouvelle date, JJ/MM/AAAA', min_length: 8, max_length: 10 },
          { type: OPTION_TYPE.STRING, name: 'heure', description: 'Nouvelle heure, HH:MM', min_length: 3, max_length: 5 },
          { type: OPTION_TYPE.STRING, name: 'serveur', description: 'Serveur (« aucun » pour le remettre à déterminer)', max_length: 80 },
          {
            type: OPTION_TYPE.STRING,
            name: 'region',
            description: 'Région',
            choices: [
              { name: 'Europe', value: 'EU' },
              { name: 'Amérique du Nord', value: 'NA' },
            ],
          },
          { type: OPTION_TYPE.STRING, name: 'message', description: 'Nouveau message (400 caractères maximum)', max_length: 400 },
        ],
      },
      {
        type: OPTION_TYPE.SUB_COMMAND,
        name: 'annoncer',
        description: 'Publier le départ planifié dans un salon Discord (aperçu puis confirmation)',
        options: [
          {
            type: OPTION_TYPE.CHANNEL,
            name: 'salon',
            description: 'Salon de publication (par défaut : le salon des départs configuré)',
            channel_types: [0, 5],
          },
        ],
      },
      { type: OPTION_TYPE.SUB_COMMAND, name: 'infos', description: 'Prochain départ collectif du clan', publishable: true },
      {
        type: OPTION_TYPE.SUB_COMMAND,
        name: 'annuler',
        description: 'Annuler le prochain départ collectif (les participants sont prévenus)',
        options: [
          { type: OPTION_TYPE.BOOLEAN, name: 'confirmer', description: 'Mettre « True » pour confirmer l’annulation', required: true },
        ],
      },
      {
        type: OPTION_TYPE.SUB_COMMAND,
        name: 'estimation',
        description: 'Serveur du clan et Wipe ESTIMÉ (estimation, jamais une date annoncée)',
        publishable: true,
      },
    ],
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
  ...ZOBIUM_COMMANDS,
  ...PROGRESSION_COMMANDS,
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
