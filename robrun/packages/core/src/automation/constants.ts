/**
 * Catalogue des automatisations (phase 9). Données pures, partagées par le site (formulaires générés), le bot (exécution) et les tests.
 * Toutes sont DÉSACTIVÉES par défaut ; chaque paramètre a une valeur par défaut prudente et des bornes strictes.
 * Aucune automatisation n'écrit de donnée financière, ne modifie un rôle ni ne sanctionne quiconque : elles LISENT et PUBLIENT.
 */
import { EXTRA_AUTOMATIONS } from './catalogue-extra';

export type AutomationGroup = 'finance' | 'members' | 'events' | 'game' | 'tech';
export type ScheduleKind = 'daily' | 'weekly' | 'monthly' | 'interval';
export type ParamType = 'time' | 'weekday' | 'int' | 'amount' | 'bool' | 'select';

export interface ParamSpec {
  name: string;
  label: string;
  help?: string;
  type: ParamType;
  min?: number;
  max?: number;
  options?: { value: string; label: string }[];
  default: string | number | boolean;
}

/** Profil recommandé : un jeu de réglages prêt à l'emploi avec son explication (rien n'est enregistré avant « Enregistrer »). */
export interface AutomationProfile {
  id: string;
  label: string;
  /** Pour quel usage, et ce que cela change (notifications plus ou moins fréquentes). */
  hint: string;
  params: Record<string, string | number | boolean>;
}

export interface AutomationDef {
  key: string;
  /** Profils recommandés quand aucune valeur ne convient à tous les clans (seuils). */
  profiles?: AutomationProfile[];
  group: AutomationGroup;
  label: string;
  description: string;
  schedule: ScheduleKind;
  params: ParamSpec[];
  /** Rôles concernés : aucun, facultatifs, ou obligatoires (ex. rappels aux membres). */
  roles: 'none' | 'optional' | 'required';
  rolesLabel?: string;
  /**
   * Confidentialité du salon, revérifiée À CHAQUE ENVOI : `perms` = le salon ne doit être visible que des rôles qui détiennent
   * chacune de ces permissions ; `privateToRoles` = le salon ne doit être visible que des rôles choisis (rappels nominatifs) ;
   * `public` = le message ne contient QUE des données publiques du jeu (MetaForge, Steam), jamais d'information du clan : tout salon
   * où le bot peut publier convient (public, privé ou d'annonces), sans publication croisée automatique.
   */
  audience: { perms: string[]; privateToRoles?: boolean; public?: boolean };
  /** Retard toléré (minutes) : une occurrence plus ancienne est marquée « manquée » au lieu d'être envoyée en retard. */
  graceMinutes: number;
  /** Peut mentionner des membres (mentions explicites uniquement, jamais @everyone ni rôle). */
  mentions?: boolean;
  /** Les rôles choisis sont MENTIONNÉS (un seul, explicitement choisi par l'administrateur) au lieu de filtrer un public. */
  mentionRole?: boolean;
}

const time = (d: string): ParamSpec => ({ name: 'time', label: 'Heure (heure de Paris)', type: 'time', default: d });
const weekday = (d: number): ParamSpec => ({ name: 'weekday', label: 'Jour', type: 'weekday', default: d });
const every = (d: number, min = 5): ParamSpec => ({
  name: 'everyMinutes',
  label: 'Vérifier toutes les (minutes)',
  help: 'Un message n’est envoyé que s’il y a quelque chose à signaler.',
  type: 'int',
  min,
  max: 1440,
  default: d,
});
const int = (name: string, label: string, d: number, min: number, max: number, help?: string): ParamSpec => ({
  name,
  label,
  type: 'int',
  min,
  max,
  default: d,
  ...(help ? { help } : {}),
});

export const WEEKDAY_LABELS = ['', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'] as const;
const FIN = ['contributions.history.view', 'treasury.history.view'];

export const AUTOMATIONS: readonly AutomationDef[] = [
  // ------------------------------------------------------------------------------------------------ finances
  {
    key: 'finance_daily',
    group: 'finance',
    label: 'Bilan financier quotidien',
    description: 'Chaque jour : ce qui a été rapporté, dépensé et le solde de la banque, pour la session de jeu active.',
    schedule: 'daily',
    params: [time('21:00')],
    roles: 'none',
    audience: { perms: FIN },
    graceMinutes: 180,
  },
  {
    key: 'finance_weekly',
    group: 'finance',
    label: 'Rapport financier hebdomadaire',
    description: 'Chaque semaine : bilan des 7 derniers jours, comparé aux 7 jours précédents, session de jeu active.',
    schedule: 'weekly',
    params: [weekday(1), time('09:00')],
    roles: 'none',
    audience: { perms: FIN },
    graceMinutes: 360,
  },
  {
    key: 'treasury_trend',
    group: 'finance',
    label: 'Évolution de la trésorerie',
    description: 'Solde de la banque au début et à la fin de la période, variation et jours les plus marquants (session active).',
    schedule: 'weekly',
    params: [
      weekday(1),
      time('09:30'),
      {
        name: 'days',
        label: 'Période suivie',
        type: 'select',
        options: [
          { value: '7', label: '7 jours' },
          { value: '14', label: '14 jours' },
          { value: '30', label: '30 jours' },
        ],
        default: '7',
      },
    ],
    roles: 'none',
    audience: { perms: ['treasury.history.view'] },
    graceMinutes: 360,
  },
  {
    key: 'top_contributors',
    group: 'finance',
    label: 'Classement des meilleures contributions',
    description: 'Les membres qui ont le plus rapporté au clan sur la période choisie (session de jeu active).',
    schedule: 'weekly',
    params: [
      weekday(7),
      time('20:00'),
      int('topN', 'Nombre de membres', 5, 3, 10),
      {
        name: 'period',
        label: 'Période',
        type: 'select',
        options: [
          { value: 'week', label: 'Semaine en cours' },
          { value: 'month', label: 'Mois en cours' },
          { value: 'session', label: 'Toute la session' },
        ],
        default: 'week',
      },
    ],
    roles: 'none',
    audience: { perms: ['contributions.history.view'] },
    graceMinutes: 360,
  },
  {
    key: 'goals_report',
    group: 'finance',
    label: 'Suivi des objectifs de contribution',
    description: 'Avancement de l’objectif collectif et de l’objectif de chaque rôle (les objectifs se définissent plus bas).',
    schedule: 'weekly',
    params: [
      weekday(7),
      time('18:00'),
      {
        name: 'listMembers',
        label: 'Nommer les membres en retard',
        help: 'Sinon, seuls des nombres sont publiés.',
        type: 'bool',
        default: false,
      },
    ],
    roles: 'none',
    audience: { perms: ['contributions.history.view'] },
    graceMinutes: 360,
  },
  {
    key: 'goals_reminders',
    group: 'finance',
    label: 'Rappels d’objectif aux membres',
    description:
      'Mentionne les membres des rôles concernés qui n’ont pas atteint leur objectif. Aucun montant individuel n’est publié ; le salon doit être réservé aux rôles concernés.',
    schedule: 'weekly',
    params: [weekday(5), time('18:00'), int('fromPercentElapsed', 'Rappeler à partir de (% de la période écoulée)', 50, 0, 100)],
    roles: 'required',
    rolesLabel: 'Rôles rappelés',
    audience: { perms: [], privateToRoles: true },
    graceMinutes: 180,
    mentions: true,
  },
  {
    key: 'finance_alerts',
    group: 'finance',
    label: 'Alertes de retrait important ou inhabituel',
    description:
      'Signale un retrait (dépense pour un joueur ou de la banque) au-dessus d’un seuil, ou très supérieur à la moyenne. Ne bloque ni n’annule rien.',
    schedule: 'interval',
    params: [
      every(15),
      {
        name: 'largeWithdrawal',
        label: 'Retrait important à partir de (pièces)',
        help: 'Vide : pas d’alerte sur le montant seul.',
        type: 'amount',
        default: '',
      },
      int('unusualFactor', 'Inhabituel : plus de N fois la moyenne', 5, 0, 100, '0 : désactivé. Nécessite au moins 10 retraits passés.'),
    ],
    roles: 'none',
    audience: { perms: FIN },
    graceMinutes: 60,
    profiles: [
      {
        id: 'strict',
        label: 'Vigilant',
        hint: 'Alerte dès qu’un retrait dépasse 3 fois la moyenne. Pour un clan qui veut tout voir ; plus de messages.',
        params: { everyMinutes: 15, unusualFactor: 3 },
      },
      {
        id: 'balanced',
        label: 'Équilibré (recommandé)',
        hint: 'Alerte au-delà de 5 fois la moyenne, sans seuil de montant. Un bon départ pour la plupart des clans.',
        params: { everyMinutes: 15, unusualFactor: 5 },
      },
      {
        id: 'discreet',
        label: 'Discret',
        hint: 'Alerte seulement au-delà de 10 fois la moyenne : uniquement les retraits vraiment hors norme.',
        params: { everyMinutes: 30, unusualFactor: 10 },
      },
    ],
  },
  // ------------------------------------------------------------------------------------------------ membres
  {
    key: 'members_never_logged',
    group: 'members',
    label: 'Membres qui n’ont jamais utilisé le site',
    description: 'Liste, pour le staff, des membres du serveur qui ne se sont jamais connectés au site après un délai d’accueil.',
    schedule: 'weekly',
    params: [weekday(1), time('10:00'), int('graceDays', 'Délai d’accueil (jours)', 7, 1, 365)],
    roles: 'optional',
    rolesLabel: 'Limiter aux rôles (vide = tous)',
    audience: { perms: ['members.details.view'] },
    graceMinutes: 360,
  },
  {
    key: 'recruits_followup',
    group: 'members',
    label: 'Suivi des recrues et évaluation',
    description:
      'Rappelle au staff, une seule fois par recrue, qu’une recrue a atteint l’ancienneté d’évaluation. Aucune promotion automatique.',
    schedule: 'daily',
    params: [time('10:00'), int('evaluationDays', 'Évaluer après (jours d’ancienneté)', 14, 1, 365)],
    roles: 'none',
    audience: { perms: ['members.details.view'] },
    graceMinutes: 360,
  },
  {
    key: 'members_inactivity',
    group: 'members',
    label: 'Inactivité constatée sur la plateforme',
    description: 'Membres sans connexion au SITE depuis un délai donné. Ce n’est pas l’activité en jeu, que la plateforme ne connaît pas.',
    schedule: 'weekly',
    params: [weekday(1), time('10:30'), int('inactiveDays', 'Sans connexion depuis (jours)', 30, 7, 365)],
    roles: 'optional',
    rolesLabel: 'Limiter aux rôles (vide = tous)',
    audience: { perms: ['members.details.view'] },
    graceMinutes: 360,
  },
  {
    key: 'staff_report',
    group: 'members',
    label: 'Rapport périodique de l’état-major',
    description:
      'Synthèse hebdomadaire en nombres : effectif, recrues à évaluer, membres jamais connectés, inactifs, prochaines opérations.',
    schedule: 'weekly',
    params: [weekday(1), time('08:30'), int('inactiveDays', 'Inactif après (jours sans connexion)', 30, 7, 365)],
    roles: 'none',
    audience: { perms: ['members.details.view'] },
    graceMinutes: 360,
  },
  // ------------------------------------------------------------------------------------------------ communauté (SERVER MANAGER, 13.7.5)
  {
    key: 'community_applications',
    group: 'members',
    label: 'Candidatures en attente',
    description:
      'Rappelle au staff le nombre de candidatures à examiner, dont celles qui attendent depuis trop longtemps. Aucune réponse de candidat dans le message.',
    schedule: 'daily',
    params: [time('10:00'), int('staleDays', 'En retard après (jours)', 3, 1, 60)],
    roles: 'none',
    audience: { perms: ['discord.recruitment.view'] },
    graceMinutes: 360,
  },
  {
    key: 'community_tickets',
    group: 'members',
    label: 'Tickets en retard ou urgents',
    description:
      'Signale, une seule fois par ticket, un ticket sans première réponse dans le délai de sa catégorie, en retard de résolution ou urgent. Numéros seulement, jamais le contenu.',
    schedule: 'interval',
    params: [every(60, 15)],
    roles: 'none',
    audience: { perms: ['discord.tickets.view'] },
    graceMinutes: 120,
  },
  {
    key: 'community_welcome',
    group: 'members',
    label: 'Bilan hebdomadaire des arrivées',
    description: 'Arrivées, départs et intégrations terminées de la semaine, en nombres agrégés (aucun message, aucune conversation).',
    schedule: 'weekly',
    params: [weekday(1), time('09:00')],
    roles: 'none',
    audience: { perms: ['members.details.view'] },
    graceMinutes: 360,
  },
  {
    key: 'community_onboarding',
    group: 'members',
    label: 'Intégrations non terminées',
    description: 'Liste, pour le staff, les membres arrivés depuis un délai donné qui n’ont pas terminé le parcours d’accueil.',
    schedule: 'daily',
    params: [time('11:00'), int('waitDays', 'Délai laissé au membre (jours)', 3, 1, 60)],
    roles: 'none',
    audience: { perms: ['members.details.view'] },
    graceMinutes: 360,
  },
  // ------------------------------------------------------------------------------------------------ opérations
  {
    key: 'events_digest',
    group: 'events',
    label: 'Récapitulatif des prochaines opérations',
    description: 'Liste des opérations à venir (date, places, réponses) sur la période choisie.',
    schedule: 'weekly',
    params: [weekday(7), time('18:00'), int('days', 'Opérations des N prochains jours', 7, 1, 30)],
    roles: 'none',
    audience: { perms: ['events.view'] },
    graceMinutes: 360,
  },
  {
    key: 'events_signup_reminder',
    group: 'events',
    label: 'Rappel d’inscription aux opérations',
    description:
      'Mentionne, une seule fois par opération, les membres des rôles choisis qui n’ont pas encore répondu. Complète les rappels aux inscrits de la phase 7 sans les remplacer.',
    schedule: 'interval',
    params: [every(60, 15), int('hoursBefore', 'Rappeler N heures avant le début', 24, 1, 168)],
    roles: 'required',
    rolesLabel: 'Rôles rappelés',
    audience: { perms: [], privateToRoles: true },
    graceMinutes: 120,
    mentions: true,
  },
  {
    key: 'events_low_participation',
    group: 'events',
    label: 'Opérations proches avec trop peu de participants',
    description:
      'Prévient le staff, une seule fois par opération, quand le nombre de présents annoncés est insuffisant à l’approche du début.',
    schedule: 'interval',
    params: [
      every(60, 15),
      int('hoursBefore', 'Surveiller N heures avant le début', 12, 1, 72),
      int('minPresent', 'Présents minimum', 3, 1, 100),
    ],
    roles: 'none',
    audience: { perms: ['events.update'] },
    graceMinutes: 120,
  },
  {
    key: 'events_attendance_summary',
    group: 'events',
    label: 'Bilan des participations',
    description:
      'Après validation des présences par un organisateur : nombre de présents et d’absents sans prévenir, une seule fois par opération.',
    schedule: 'interval',
    params: [every(30, 15)],
    roles: 'none',
    audience: { perms: ['events.update'] },
    graceMinutes: 360,
  },
  // ------------------------------------------------------------------------------------------------ renseignements sur le jeu (phase 10)
  {
    key: 'game_server_opened',
    group: 'game',
    label: 'Nouveau serveur ouvert',
    description: 'Annonce les serveurs de jeu qui viennent d’ouvrir (liste publique MetaForge), une seule fois par serveur.',
    schedule: 'interval',
    params: [
      every(10, 5),
      int('maxAgeHours', 'Serveurs démarrés depuis moins de (heures)', 6, 1, 48),
      int('maxServers', 'Serveurs par message', 5, 1, 10),
      {
        name: 'type',
        label: 'Type de serveur',
        type: 'select',
        options: [
          { value: 'all', label: 'Tous' },
          { value: 'first-timers', label: 'Nouveaux joueurs (first-timers)' },
          { value: 'veterans', label: 'Vétérans' },
        ],
        default: 'all',
      },
    ],
    roles: 'none',
    audience: { perms: ['intel.view'], public: true },
    graceMinutes: 60,
  },
  {
    key: 'game_opening_soon',
    group: 'game',
    label: 'Ouverture de serveur imminente',
    description:
      'Prévient quelques minutes avant l’ouverture PLANIFIÉE d’un serveur (horaire publié par MetaForge pour la région). Aucune heure n’est inventée : sans horaire publié, rien n’est annoncé. L’annonce des serveurs déjà ouverts reste une autre automatisation.',
    schedule: 'interval',
    params: [
      {
        name: 'everyMinutes',
        label: 'Vérifier toutes les (minutes)',
        help: 'Doit rester courte pour respecter le délai d’alerte.',
        type: 'int',
        min: 1,
        max: 5,
        default: 1,
      },
      int('leadMinutes', 'Prévenir combien de minutes avant l’ouverture', 5, 1, 30),
      { name: 'regionEu', label: 'Région Europe', type: 'bool', default: true },
      { name: 'regionNa', label: 'Région Amérique du Nord', type: 'bool', default: true },
    ],
    roles: 'optional',
    rolesLabel: 'Rôle à mentionner (facultatif, un seul)',
    mentionRole: true,
    audience: { perms: ['intel.view'], public: true },
    graceMinutes: 3,
  },
  {
    key: 'game_wipe_estimate',
    group: 'game',
    label: 'Alerte avant le Wipe estimé',
    description:
      'Prévient avant la fin PROBABLE du serveur du clan. C’est une estimation (durée de vie observée des serveurs déjà fermés), pas une date annoncée.',
    schedule: 'interval',
    params: [every(30, 10), int('hoursBefore', 'Prévenir à moins de (heures) de l’estimation', 24, 1, 72)],
    roles: 'none',
    audience: { perms: ['intel.view'] },
    graceMinutes: 240,
  },
  {
    key: 'game_clan_server_closed',
    group: 'game',
    label: 'Fermeture du serveur du clan',
    description:
      'Prévient les responsables quand le serveur actuel du clan est constaté fermé. Aucun Wipe ni remise à zéro financière n’est lancé : c’est une décision humaine.',
    schedule: 'interval',
    params: [every(5, 5)],
    roles: 'none',
    audience: { perms: ['intel.manage'] },
    graceMinutes: 120,
  },
  {
    key: 'game_news',
    group: 'game',
    label: 'Nouvelles mises à jour du jeu',
    description: 'Publie les nouvelles actualités et notes de mise à jour Steam du jeu, avec le lien vers la publication originale.',
    schedule: 'interval',
    params: [every(15, 10), { name: 'onlyUpdates', label: 'Seulement les mises à jour', type: 'bool', default: false }],
    roles: 'none',
    audience: { perms: ['intel.view'], public: true },
    graceMinutes: 240,
  },
  {
    key: 'game_summary',
    group: 'game',
    label: 'Récapitulatif de l’état du jeu',
    description: 'Chaque jour : joueurs connectés sur Steam, tendance sur 24 h, serveurs ouverts et serveur du clan.',
    schedule: 'daily',
    params: [time('19:00')],
    roles: 'none',
    audience: { perms: ['intel.view'], public: true },
    graceMinutes: 180,
  },
  {
    key: 'game_daily_tip',
    group: 'game',
    label: 'Astuce ROB RUN du jour',
    description:
      'Publie une astuce de l’encyclopédie (sourcée, jamais inventée) à l’heure choisie, sans répéter la même avant d’avoir fait le tour. Données publiques du jeu uniquement.',
    schedule: 'daily',
    params: [
      time('18:00'),
      {
        name: 'everyDays',
        label: 'Fréquence',
        type: 'select',
        options: [
          { value: '1', label: 'Tous les jours' },
          { value: '2', label: 'Tous les 2 jours' },
          { value: '3', label: 'Tous les 3 jours' },
          { value: '7', label: 'Une fois par semaine' },
        ],
        default: '1',
      },
      {
        name: 'category',
        label: 'Thème',
        type: 'select',
        options: [
          { value: 'all', label: 'Tous les thèmes' },
          { value: 'débutant', label: 'Débuter' },
          { value: 'braquage', label: 'Braquages' },
          { value: 'argent', label: 'Argent' },
          { value: 'discrétion', label: 'Discrétion' },
          { value: 'police', label: 'Police' },
          { value: 'véhicule', label: 'Véhicules' },
          { value: 'combat', label: 'Combat' },
          { value: 'défense', label: 'Défense' },
          { value: 'base', label: 'Base' },
        ],
        default: 'all',
      },
      {
        name: 'difficulty',
        label: 'Niveau',
        type: 'select',
        options: [
          { value: 'all', label: 'Tous les niveaux' },
          { value: 'BEGINNER', label: 'Débutant' },
          { value: 'INTERMEDIATE', label: 'Intermédiaire' },
          { value: 'EXPERT', label: 'Expert' },
        ],
        default: 'all',
      },
    ],
    roles: 'none',
    audience: { perms: ['wiki.view'], public: true },
    graceMinutes: 360,
  },
  {
    key: 'game_providers',
    group: 'game',
    label: 'Fournisseurs de données indisponibles',
    description:
      'Signale quand MetaForge ou Steam ne répondent plus depuis un certain temps (les informations affichées deviennent périmées).',
    schedule: 'interval',
    params: [every(10, 5), int('downMinutes', 'Indisponible depuis (minutes)', 30, 10, 1440)],
    roles: 'none',
    audience: { perms: ['bot.status.view'] },
    graceMinutes: 60,
  },
  // ------------------------------------------------------------------------------------------------ technique
  {
    key: 'tech_bot',
    group: 'tech',
    label: 'Alertes de déconnexion du bot',
    description:
      'Signale une passerelle Discord coupée, et un redémarrage ou une interruption du bot constatés a posteriori (un bot arrêté ne peut pas s’alerter lui-même).',
    schedule: 'interval',
    params: [every(5), int('gapMinutes', 'Interruption signalée à partir de (minutes)', 5, 2, 1440)],
    roles: 'none',
    audience: { perms: ['bot.status.view'] },
    graceMinutes: 60,
  },
  {
    key: 'tech_sync',
    group: 'tech',
    label: 'Alertes d’échec de synchronisation Discord',
    description: 'Signale une synchronisation des rôles et des membres qui échoue depuis un certain temps.',
    schedule: 'interval',
    params: [every(10), int('failingMinutes', 'Échec depuis (minutes)', 15, 5, 1440)],
    roles: 'none',
    audience: { perms: ['bot.status.view'] },
    graceMinutes: 60,
  },
  {
    key: 'tech_finance_failures',
    group: 'tech',
    label: 'Alertes de notifications financières en échec',
    description: 'Signale des notifications financières non publiées (les opérations, elles, restent enregistrées).',
    schedule: 'interval',
    params: [
      every(30),
      int(
        'threshold',
        'À partir de N échecs',
        3,
        1,
        1000,
        'Un échec isolé est réessayé automatiquement ; 3 ou plus signale un vrai problème (salon, droits du bot).',
      ),
    ],
    roles: 'none',
    audience: { perms: ['settings.view'] },
    graceMinutes: 60,
    profiles: [
      {
        id: 'reactive',
        label: 'Réactif',
        hint: 'Alerte dès le premier échec, vérifié toutes les 15 minutes. Pour une phase de mise en service ; peut être bruyant.',
        params: { everyMinutes: 15, threshold: 1 },
      },
      {
        id: 'balanced',
        label: 'Équilibré (recommandé)',
        hint: 'Alerte à partir de 3 échecs, vérifié toutes les 30 minutes : ignore une panne passagère de Discord.',
        params: { everyMinutes: 30, threshold: 3 },
      },
      {
        id: 'calm',
        label: 'Calme',
        hint: 'Alerte à partir de 10 échecs, vérifié toutes les heures. Pour un salon technique peu surveillé.',
        params: { everyMinutes: 60, threshold: 10 },
      },
    ],
  },
  ...EXTRA_AUTOMATIONS,
];

export const AUTOMATION_KEYS: readonly string[] = AUTOMATIONS.map((def) => def.key);
const BY_KEY = new Map(AUTOMATIONS.map((def) => [def.key, def] as const));
export const getAutomation = (key: string): AutomationDef | undefined => BY_KEY.get(key);

export const GROUP_LABELS: Record<AutomationGroup, string> = {
  finance: 'Finances',
  members: 'Membres',
  events: 'Opérations',
  game: 'Renseignements sur le jeu',
  tech: 'Surveillance technique',
};

/** Codes d'erreur stables (jamais un message brut de Discord). */
export const AUTOMATION_ERRORS = [
  'center_disabled',
  'collective_not_confirmed',
  'cancelled',
  'disabled',
  'not_configured',
  'channel_not_found',
  'guild_not_found',
  'discord_not_found',
  'missing_permissions',
  'audience_not_allowed',
  'targets_cannot_see',
  'discord_unavailable',
  'rejected',
  'missed',
  'nothing_to_report',
  'no_session',
  'rate_limited',
  'archived',
  'auto_stopped',
  'conditions_not_met',
  'max_runs',
  'author_revoked',
  'unknown',
] as const;
export type AutomationError = (typeof AUTOMATION_ERRORS)[number];
export const AUTOMATION_ERROR_LABELS: Record<AutomationError, string> = {
  center_disabled: 'L’envoi du DISCORD CONTROL CENTER est désactivé ou le salon est exclu : annonce non publiée',
  collective_not_confirmed: 'Mention collective non confirmée à la programmation : annonce non publiée',
  cancelled: 'Annonce annulée avant sa publication',
  author_revoked:
    'Les droits de l’auteur ont été retirés (permission, rôle, présence sur le serveur ou droit Discord) : annonce non publiée',
  disabled: 'Automatisation désactivée au moment de l’envoi',
  not_configured: 'Aucun salon choisi',
  channel_not_found: 'Salon introuvable (supprimé ou invisible pour le bot)',
  guild_not_found: 'Serveur Discord introuvable : vérifiez DISCORD_GUILD_ID et la présence du bot sur ce serveur',
  discord_not_found: 'Discord a répondu « introuvable » (404) : voir le détail',
  missing_permissions: 'Le bot n’a pas les droits nécessaires dans ce salon',
  audience_not_allowed: 'Salon visible par des membres non autorisés : mode anonyme ou dérogation d’un administrateur principal requis',
  targets_cannot_see: 'Les rôles concernés ne voient pas le salon',
  discord_unavailable: 'Discord injoignable',
  rejected: 'Message refusé par Discord',
  missed: 'Occurrence manquée (bot arrêté trop longtemps) : rien n’a été envoyé',
  nothing_to_report: 'Rien à signaler',
  no_session: 'Aucune session de jeu active',
  rate_limited: 'Trop de messages récents dans ce salon : envoi différé',
  archived: 'Automatisation archivée : rien n’est envoyé',
  auto_stopped: 'Automatisation arrêtée automatiquement après des échecs répétés : reprise manuelle nécessaire',
  conditions_not_met: 'Conditions non remplies : rien n’est envoyé',
  max_runs: 'Nombre maximal d’envois atteint',
  unknown: 'Erreur inattendue',
};

/** Durées de conservation (jours) appliquées par le bot ; aucune donnée personnelle dans ces lignes. */
export const RETENTION = { runsDays: 90, marksDays: 180, incidentsDays: 180 } as const;
/** Anti-spam : au plus N messages d'automatisation par salon et par heure ; au-delà, l'envoi est différé. */
export const MAX_MESSAGES_PER_CHANNEL_PER_HOUR = 10;
export const MAX_MENTIONS = 25;
/** Fenêtre anti-double-clic de « Exécuter maintenant » (une exécution manuelle par automatisation et par fenêtre). */
export const MANUAL_WINDOW_MS = 30_000;
export const MAX_ATTEMPTS = 6;
