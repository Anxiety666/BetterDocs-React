/**
 * SMART AUTOPILOT (phase 13.7.7) — plan directeur : données pures.
 *
 * Un EMPLACEMENT (`slot`) est un salon logique partagé par plusieurs automatisations compatibles. Le plan n'invente rien : chaque
 * automatisation vient du catalogue existant (`automation/constants.ts`), ses réglages recommandés (fréquence, horaire, seuils, texte)
 * des modèles existants (`automation/presets.ts`). Ce fichier ajoute seulement : où publier, à partir de quel mode, et pourquoi.
 */
import { AUTOMATIONS } from '../automation/constants';

export const AUTOPILOT_MODES = ['ESSENTIAL', 'BALANCED', 'COMPLETE'] as const;
export type AutopilotMode = (typeof AUTOPILOT_MODES)[number];
export const MODE_LABELS: Record<AutopilotMode, { label: string; help: string }> = {
  ESSENTIAL: { label: 'Essentiel', help: 'Notifications importantes seulement : ouvertures, alertes, incidents, tickets et candidatures.' },
  BALANCED: {
    label: 'Équilibré',
    help: 'Configuration recommandée pour un clan : bilans hebdomadaires, opérations, suivi des membres, actualités.',
  },
  COMPLETE: {
    label: 'Complet',
    help: 'Toutes les automatisations utiles compatibles entre elles (rappels nominatifs et alertes quotidiennes inclus).',
  },
};
const MODE_RANK: Record<AutopilotMode, number> = { ESSENTIAL: 0, BALANCED: 1, COMPLETE: 2 };
export const modeIncludes = (selected: AutopilotMode, minMode: AutopilotMode): boolean => MODE_RANK[selected] >= MODE_RANK[minMode];

export type CategoryId = 'info' | 'operations' | 'progression' | 'communaute' | 'gestion' | 'technique';
export const CATEGORIES: Record<CategoryId, { name: string; label: string }> = {
  info: { name: 'INFORMATIONS', label: 'Informations' },
  operations: { name: 'OPÉRATIONS', label: 'Opérations' },
  progression: { name: 'PROGRESSION', label: 'Progression' },
  communaute: { name: 'COMMUNAUTÉ', label: 'Communauté' },
  gestion: { name: 'GESTION DU CLAN', label: 'Gestion du clan' },
  technique: { name: 'TECHNIQUE — ACCÈS RESTREINT', label: 'Technique (accès restreint)' },
};

/** `public` : données publiques du jeu seulement ; `perms` : réservé aux rôles qui détiennent les droits des automatisations du salon. */
export type SlotAccess = 'public' | 'perms';

export interface SlotDef {
  id: string;
  category: CategoryId;
  /** Nom Discord proposé (minuscules, tirets). */
  name: string;
  /** Mots qui, dans le nom d'un salon EXISTANT, le désignent comme candidat à la réutilisation. */
  hints: string[];
  topic: string;
  access: SlotAccess;
  /** Automatisations qui partagent ce salon. */
  automations: string[];
  /** Autres modules du site qui publient aussi dans ce type de salon (information, pas de liaison automatique). */
  modules?: { label: string; path: string }[];
}

export const SLOTS: SlotDef[] = [
  {
    id: 'etat-serveurs',
    category: 'info',
    name: 'état-des-serveurs',
    hints: ['etat-des-serveurs', 'etat-serveurs', 'serveurs', 'servers'],
    topic: 'Nouveaux serveurs de jeu ouverts (données publiques MetaForge).',
    access: 'public',
    automations: ['game_server_opened'],
  },
  {
    id: 'alertes-ouverture',
    category: 'info',
    name: 'alertes-ouverture',
    hints: ['alertes-ouverture', 'ouverture', 'opening'],
    topic: 'Alerte avant l’ouverture planifiée d’une région (d’après l’horaire annoncé par MetaForge).',
    access: 'public',
    automations: ['game_opening_soon'],
  },
  {
    id: 'actualites',
    category: 'info',
    name: 'actualités-rob-run',
    hints: ['actualites', 'actualite', 'news', 'mises-a-jour', 'patch', 'rob-run'],
    topic: 'Actualités, mises à jour du jeu, récapitulatif et astuce du jour (sources publiques).',
    access: 'public',
    automations: ['game_news', 'game_summary', 'game_daily_tip'],
    modules: [{ label: 'Annonces du site', path: '/admin/annonces' }],
  },
  {
    id: 'operations',
    category: 'operations',
    name: 'opérations-à-venir',
    hints: ['operations', 'operation', 'ops', 'rassemblement', 'events', 'evenements'],
    topic: 'Programme des opérations de la semaine (membres autorisés à voir les opérations).',
    access: 'perms',
    automations: ['events_digest'],
    modules: [{ label: 'Opérations', path: '/admin/operations' }],
  },
  {
    id: 'disponibilites',
    category: 'operations',
    name: 'disponibilités',
    hints: ['disponibilite', 'disponibilites', 'dispo', 'availability'],
    topic:
      'Invitation à déclarer ses disponibilités (compte agrégé, aucun détail individuel). Réservé aux rôles qui répondent aux opérations.',
    access: 'perms',
    automations: ['availability_collection'],
  },
  {
    id: 'departs',
    category: 'operations',
    name: 'départs-collectifs',
    hints: ['depart', 'departs', 'wipe', 'collectif'],
    topic: 'Estimation du prochain Wipe et départs collectifs planifiés.',
    access: 'perms',
    automations: ['game_wipe_estimate'],
    modules: [{ label: 'Départ collectif', path: '/admin/depart-collectif' }],
  },
  {
    id: 'comptes-rendus',
    category: 'operations',
    name: 'comptes-rendus',
    hints: ['comptes-rendus', 'compte-rendu', 'bilan-operations', 'debrief', 'presences'],
    topic: 'Comptes rendus de présence et alertes de faible participation (responsables d’opérations).',
    access: 'perms',
    automations: ['events_low_participation', 'events_attendance_summary'],
  },
  {
    id: 'progression',
    category: 'progression',
    name: 'progression-du-clan',
    hints: ['progression', 'niveau', 'niveaux', 'recompense', 'classement', 'saison', 'distinction'],
    topic: 'Montées de niveau, récompenses, objectifs du clan, saisons et distinctions (expérience publique seulement).',
    access: 'public',
    automations: [],
    modules: [{ label: 'Notifications de progression', path: '/admin/progression' }],
  },
  {
    id: 'classements',
    category: 'progression',
    name: 'classements-et-objectifs',
    hints: ['classements', 'palmares', 'objectifs'],
    topic: 'Classements d’expérience publique et objectifs collectifs. Réservé aux rôles qui consultent les profils.',
    access: 'perms',
    automations: ['leaderboard_weekly', 'leaderboard_monthly', 'collective_goals_summary'],
  },
  {
    id: 'sondages',
    category: 'communaute',
    name: 'sondages',
    hints: ['sondage', 'sondages', 'votes', 'poll'],
    topic: 'Sondages du clan (gabarits neutres, aucune donnée du clan).',
    access: 'public',
    automations: ['community_poll'],
  },
  {
    id: 'bienvenue',
    category: 'communaute',
    name: 'bienvenue',
    hints: ['bienvenue', 'welcome', 'accueil'],
    topic: 'Accueil des nouveaux membres.',
    access: 'public',
    automations: [],
    modules: [{ label: 'Accueil (SERVER MANAGER)', path: '/admin/serveur' }],
  },
  {
    id: 'reglement',
    category: 'communaute',
    name: 'règlement',
    hints: ['reglement', 'regles', 'rules'],
    topic: 'Règlement du serveur.',
    access: 'public',
    automations: [],
    modules: [{ label: 'Panneau du règlement (SERVER MANAGER)', path: '/admin/serveur' }],
  },
  {
    id: 'tickets',
    category: 'communaute',
    name: 'suivi-des-tickets',
    hints: ['ticket', 'tickets', 'support'],
    topic: 'Rappel des tickets en attente (responsables des tickets). Les tickets eux-mêmes restent dans leurs salons privés.',
    access: 'perms',
    automations: ['community_tickets'],
    modules: [{ label: 'Tickets (SERVER MANAGER)', path: '/admin/serveur' }],
  },
  {
    id: 'recrutement',
    category: 'communaute',
    name: 'recrutement',
    hints: ['recrutement', 'candidature', 'candidatures', 'recruitment'],
    topic: 'Candidatures en attente de réponse (responsables du recrutement).',
    access: 'perms',
    automations: ['community_applications'],
    modules: [{ label: 'Recrutement (SERVER MANAGER)', path: '/admin/serveur' }],
  },
  {
    id: 'rapports-financiers',
    category: 'gestion',
    name: 'rapports-financiers',
    hints: ['financ', 'tresorerie', 'banque', 'compta', 'contributions'],
    topic: 'Bilans de la banque et des contributions. Salon réservé aux rôles qui consultent l’historique financier.',
    access: 'perms',
    automations: ['finance_daily', 'finance_weekly', 'treasury_trend', 'top_contributors', 'goals_report', 'finance_alerts'],
    modules: [{ label: 'Notifications financières', path: '/admin/configuration' }],
  },
  {
    id: 'bilans-hebdomadaires',
    category: 'gestion',
    name: 'bilans-hebdomadaires',
    hints: ['bilan', 'hebdo', 'staff', 'etat-major', 'membres'],
    topic:
      'Bilans hebdomadaires des membres : inactivité, nouvelles recrues, accueil. Réservé aux rôles qui consultent le détail des membres.',
    access: 'perms',
    automations: [
      'staff_report',
      'members_never_logged',
      'members_inactivity',
      'recruits_followup',
      'community_welcome',
      'community_onboarding',
      'clan_monthly_report',
      'community_tickets_summary',
      'community_recruitment_review',
    ],
  },
  {
    id: 'notifications-admin',
    category: 'gestion',
    name: 'notifications-administratives',
    hints: ['notifications-admin', 'administratif', 'admin', 'direction'],
    topic: 'Notifications administratives du clan (serveur du clan fermé, etc.).',
    access: 'perms',
    automations: ['game_clan_server_closed'],
  },
  {
    id: 'etat-bot',
    category: 'technique',
    name: 'état-du-bot',
    hints: ['etat-du-bot', 'etat-bot', 'bot-status', 'monitoring', 'sante'],
    topic: 'État du bot, de la synchronisation et des sources de données.',
    access: 'perms',
    automations: ['tech_bot', 'tech_sync', 'game_providers', 'tech_bot_report'],
  },
  {
    id: 'alertes-techniques',
    category: 'technique',
    name: 'alertes-techniques',
    hints: ['alertes-techniques', 'technique', 'erreurs', 'errors', 'logs'],
    topic: 'Alertes techniques et erreurs d’automatisation.',
    access: 'perms',
    automations: ['tech_finance_failures'],
  },
];

export const SLOT_BY_ID = new Map(SLOTS.map((s) => [s.id, s]));

/** Automatisations qui exigent une DÉCISION de l'administrateur (rôles nominatifs) : jamais configurées automatiquement. */
export const NEEDS_DECISION: Record<string, string> = {
  goals_reminders:
    'Rappel nominatif : choisissez les rôles concernés ; le salon doit n’être visible que de ces rôles (vérifié à chaque envoi).',
  events_signup_reminder:
    'Rappel nominatif : choisissez les rôles concernés ; le salon doit n’être visible que de ces rôles (vérifié à chaque envoi).',
};

/** À partir de quel mode une automatisation est incluse, et pourquoi. */
export interface AutomationPlanEntry {
  minMode: AutopilotMode;
  why: string;
  /** Limite anti-spam spécifique, en plus du plafond général (10 messages par salon et par heure). */
  antiSpam: string;
}

export const AUTOMATION_PLAN: Record<string, AutomationPlanEntry> = {
  finance_daily: {
    minMode: 'COMPLETE',
    why: 'Bilan chaque soir : utile en période d’activité intense, bruyant sinon.',
    antiSpam: 'Un message par jour.',
  },
  finance_weekly: {
    minMode: 'BALANCED',
    why: 'Le bilan hebdomadaire suffit à suivre la banque sans bruit.',
    antiSpam: 'Un message par semaine.',
  },
  treasury_trend: {
    minMode: 'BALANCED',
    why: 'Tendance sur 7 jours, calculée à partir des écritures datées de la session active.',
    antiSpam: 'Un message par semaine.',
  },
  top_contributors: {
    minMode: 'COMPLETE',
    why: 'Valorise les contributeurs ; classement sans montant individuel exposé hors du salon réservé.',
    antiSpam: 'Un message par semaine.',
  },
  goals_report: {
    minMode: 'BALANCED',
    why: 'Suivi des objectifs de contribution une fois par semaine.',
    antiSpam: 'Un message par semaine.',
  },
  goals_reminders: {
    minMode: 'COMPLETE',
    why: 'Rappels nominatifs : seulement après choix explicite des rôles.',
    antiSpam: 'Mentions explicites, jamais de mention collective.',
  },
  finance_alerts: {
    minMode: 'ESSENTIAL',
    why: 'Retraits importants ou inhabituels : seule alerte financière qui ne peut pas attendre le bilan.',
    antiSpam: 'Seuil de déclenchement ; regroupement par exécution.',
  },
  members_never_logged: {
    minMode: 'COMPLETE',
    why: 'Membres jamais connectés après le délai de grâce : suivi de fond.',
    antiSpam: 'Un message par semaine.',
  },
  recruits_followup: {
    minMode: 'BALANCED',
    why: 'Les recrues en période d’évaluation demandent un suivi régulier.',
    antiSpam: 'Un message par jour, seulement s’il y a des recrues.',
  },
  members_inactivity: {
    minMode: 'BALANCED',
    why: 'Repère les membres inactifs sans les sanctionner.',
    antiSpam: 'Un message par semaine.',
  },
  staff_report: { minMode: 'BALANCED', why: 'Synthèse hebdomadaire pour l’encadrement.', antiSpam: 'Un message par semaine.' },
  community_applications: {
    minMode: 'ESSENTIAL',
    why: 'Une candidature sans réponse décourage ; rappel quotidien seulement s’il y en a.',
    antiSpam: 'Un message par jour au plus.',
  },
  community_tickets: {
    minMode: 'ESSENTIAL',
    why: 'Les tickets en attente doivent être vus ; regroupés en un message horaire au plus.',
    antiSpam: 'Au plus un message par heure.',
  },
  clan_monthly_report: {
    minMode: 'COMPLETE',
    why: 'Bilan mensuel agrégé pour l’état-major : utile en complément du bilan hebdomadaire.',
    antiSpam: 'Un message par mois.',
  },
  leaderboard_weekly: {
    minMode: 'COMPLETE',
    why: 'Classement festif d’expérience publique ; ne remplace aucun bilan.',
    antiSpam: 'Un message par semaine.',
  },
  leaderboard_monthly: {
    minMode: 'COMPLETE',
    why: 'Palmarès mensuel ; à choisir à la place du classement hebdomadaire si le salon est calme.',
    antiSpam: 'Un message par mois.',
  },
  collective_goals_summary: {
    minMode: 'COMPLETE',
    why: 'Point sur les objectifs collectifs non financiers.',
    antiSpam: 'Un message par semaine, seulement s’il y a des objectifs.',
  },
  availability_collection: {
    minMode: 'COMPLETE',
    why: 'Invitation facultative à déclarer ses disponibilités ; compte seulement, aucun détail.',
    antiSpam: 'Un message par semaine.',
  },
  community_poll: {
    minMode: 'COMPLETE',
    why: 'Sondage natif à thème fixe, utile seulement si le clan aime voter.',
    antiSpam: 'Un sondage par semaine au plus.',
  },
  tech_bot_report: {
    minMode: 'BALANCED',
    why: 'Bilan hebdomadaire du fonctionnement du bot, en nombres.',
    antiSpam: 'Un message par semaine.',
  },
  community_recruitment_review: {
    minMode: 'BALANCED',
    why: 'Bilan hebdomadaire du recrutement (nombres, aucun candidat).',
    antiSpam: 'Un message par semaine.',
  },
  community_tickets_summary: {
    minMode: 'BALANCED',
    why: 'Synthèse hebdomadaire agrégée, catégories confidentielles exclues.',
    antiSpam: 'Un message par semaine.',
  },
  community_welcome: { minMode: 'BALANCED', why: 'Récapitulatif hebdomadaire des arrivées.', antiSpam: 'Un message par semaine.' },
  community_onboarding: {
    minMode: 'COMPLETE',
    why: 'Relance de l’intégration après le délai d’attente.',
    antiSpam: 'Un message par jour, seulement s’il y a des cas.',
  },
  events_digest: {
    minMode: 'ESSENTIAL',
    why: 'Le programme de la semaine est l’information la plus utile pour les opérations.',
    antiSpam: 'Un message par semaine.',
  },
  events_signup_reminder: {
    minMode: 'COMPLETE',
    why: 'Rappel nominatif avant une opération : seulement après choix des rôles.',
    antiSpam: 'Mentions explicites uniquement.',
  },
  events_low_participation: {
    minMode: 'ESSENTIAL',
    why: 'Prévient les responsables quand une opération manque de participants, avant qu’il soit trop tard.',
    antiSpam: 'Une alerte par opération.',
  },
  events_attendance_summary: {
    minMode: 'BALANCED',
    why: 'Compte rendu de présence après chaque opération terminée.',
    antiSpam: 'Un message par opération.',
  },
  game_server_opened: {
    minMode: 'ESSENTIAL',
    why: 'Nouveaux serveurs : donnée publique, une seule annonce par serveur.',
    antiSpam: 'Une annonce par serveur, plafond de serveurs par message.',
  },
  game_opening_soon: {
    minMode: 'ESSENTIAL',
    why: 'Alerte avant l’ouverture planifiée d’une région ; jamais d’heure inventée.',
    antiSpam: 'Une alerte par ouverture planifiée.',
  },
  game_wipe_estimate: {
    minMode: 'BALANCED',
    why: 'Estimation de Wipe étiquetée comme telle ; aide à planifier le départ.',
    antiSpam: 'Un message par échéance.',
  },
  game_clan_server_closed: {
    minMode: 'ESSENTIAL',
    why: 'Le serveur du clan fermé exige une décision rapide de l’encadrement.',
    antiSpam: 'Une alerte par fermeture.',
  },
  game_news: {
    minMode: 'BALANCED',
    why: 'Actualités du jeu ; en mode équilibré, seules les mises à jour sont suivies.',
    antiSpam: 'Une publication par actualité.',
  },
  game_summary: { minMode: 'COMPLETE', why: 'Récapitulatif quotidien des serveurs.', antiSpam: 'Un message par jour.' },
  game_daily_tip: { minMode: 'COMPLETE', why: 'Astuce du jour tirée de fiches publiées.', antiSpam: 'Un message par jour.' },
  game_providers: {
    minMode: 'BALANCED',
    why: 'Signale une source de données (MetaForge, Steam) indisponible.',
    antiSpam: 'Une alerte par incident.',
  },
  tech_bot: {
    minMode: 'ESSENTIAL',
    why: 'Le bot arrêté ne peut pas s’alerter lui-même : l’interruption est constatée au redémarrage.',
    antiSpam: 'Une alerte par incident.',
  },
  tech_sync: {
    minMode: 'ESSENTIAL',
    why: 'Synchronisation des rôles en échec prolongé : les droits du site deviennent « non vérifiés ».',
    antiSpam: 'Une alerte par incident.',
  },
  tech_finance_failures: {
    minMode: 'ESSENTIAL',
    why: 'Échecs répétés des notifications financières.',
    antiSpam: 'Une alerte par seuil franchi.',
  },
};

/** Automatisations du catalogue absentes du plan (contrôle de complétude, utilisé par les tests). */
export function unplannedAutomations(): string[] {
  return AUTOMATIONS.map((a) => a.key).filter((k) => !AUTOMATION_PLAN[k]);
}

/** Emplacement d'une automatisation ; `null` pour celles qui demandent une décision. */
export function slotOfAutomation(key: string): SlotDef | null {
  return SLOTS.find((s) => s.automations.includes(key)) ?? null;
}
