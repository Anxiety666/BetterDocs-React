/**
 * SMART AUTOPILOT (13.7.7) — automatisations ajoutées au catalogue après étude de ce qui manquait réellement.
 * Même moteur, mêmes garde-fous : DÉSACTIVÉES par défaut, salon choisi par l'administrateur, confidentialité revérifiée à chaque envoi,
 * mentions explicites seulement, AUCUNE donnée nominative hors classements publics du clan (expérience publique, visibilité « Clan »).
 *
 * Déjà couvertes par le catalogue existant (donc NON dupliquées) : rappels d'opérations (`events_signup_reminder` + rappels par opération),
 * récapitulatif des opérations (`events_digest`, `events_attendance_summary`), objectifs de contribution (`goals_report`).
 */
import type { AutomationDef, ParamSpec } from './constants';

const time = (d: string): ParamSpec => ({ name: 'time', label: 'Heure (heure de Paris)', type: 'time', default: d });
const weekday = (d: number): ParamSpec => ({ name: 'weekday', label: 'Jour', type: 'weekday', default: d });
const monthday = (d: number): ParamSpec => ({
  name: 'monthday',
  label: 'Jour du mois',
  help: 'De 1 à 28, pour que chaque mois ait son rapport.',
  type: 'int',
  min: 1,
  max: 28,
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

/** Gabarits de sondage : textes FIXES (aucune saisie libre, donc rien à modérer ni à neutraliser). */
export const POLL_TEMPLATES = {
  activities: {
    label: 'Activité prioritaire de la semaine',
    question: 'Quelle activité privilégier cette semaine ?',
    answers: ['Opérations en équipe', 'Exploration et ressources', 'Entraînement', 'Repos'],
  },
  schedule: {
    label: 'Créneau préféré',
    question: 'Quel créneau vous convient le mieux ?',
    answers: ['Semaine en soirée', 'Samedi', 'Dimanche', 'Aucun des trois'],
  },
  priorities: {
    label: 'Priorité du clan',
    question: 'Sur quoi le clan doit-il se concentrer ?',
    answers: ['Recrutement', 'Équipement', 'Organisation des opérations', 'Ambiance et entraide'],
  },
  feedback: {
    label: 'Bilan de la semaine',
    question: 'Comment s’est passée votre semaine avec le clan ?',
    answers: ['Très bien', 'Bien', 'Moyen', 'À améliorer'],
  },
} as const;
export type PollTemplate = keyof typeof POLL_TEMPLATES;

export const EXTRA_AUTOMATIONS: readonly AutomationDef[] = [
  {
    key: 'clan_monthly_report',
    group: 'members',
    label: 'Rapport mensuel du clan',
    description:
      'Chaque mois, le bilan du mois écoulé en nombres agrégés : arrivées et départs, opérations tenues et présences, tickets, candidatures. Aucun nom, aucun contenu.',
    schedule: 'monthly',
    params: [monthday(1), time('09:00')],
    roles: 'none',
    audience: { perms: ['members.details.view'] },
    graceMinutes: 720,
  },
  {
    key: 'leaderboard_weekly',
    group: 'members',
    label: 'Classement hebdomadaire de progression',
    description:
      'Les membres qui ont gagné le plus d’expérience sur les 7 derniers jours. Expérience publique seulement (jamais les contributions), membres ayant choisi la visibilité « Clan ».',
    schedule: 'weekly',
    params: [weekday(1), time('18:00'), int('top', 'Nombre de membres affichés', 10, 3, 15)],
    roles: 'none',
    audience: { perms: ['profile.view'] },
    graceMinutes: 360,
  },
  {
    key: 'leaderboard_monthly',
    group: 'members',
    label: 'Classement mensuel de progression',
    description:
      'Les membres qui ont gagné le plus d’expérience le mois écoulé. Expérience publique seulement (jamais les contributions), membres ayant choisi la visibilité « Clan ».',
    schedule: 'monthly',
    params: [monthday(1), time('18:00'), int('top', 'Nombre de membres affichés', 10, 3, 15)],
    roles: 'none',
    audience: { perms: ['profile.view'] },
    graceMinutes: 720,
  },
  {
    key: 'collective_goals_summary',
    group: 'members',
    label: 'Point sur les objectifs collectifs',
    description:
      'Avancement des objectifs collectifs du clan en cours (hors objectifs financiers : ceux-là restent dans le suivi des contributions).',
    schedule: 'weekly',
    params: [weekday(3), time('18:00')],
    roles: 'none',
    audience: { perms: ['profile.view'] },
    graceMinutes: 360,
  },
  {
    key: 'availability_collection',
    group: 'events',
    label: 'Collecte volontaire des disponibilités',
    description:
      'Invite chaque semaine les membres à déclarer leurs disponibilités sur le site (facultatif) et indique seulement combien l’ont déjà fait. Aucune disponibilité individuelle n’est publiée.',
    schedule: 'weekly',
    params: [weekday(5), time('18:00')],
    roles: 'none',
    audience: { perms: ['events.respond'] },
    graceMinutes: 360,
  },
  {
    key: 'community_poll',
    group: 'members',
    label: 'Sondage communautaire',
    description:
      'Publie un sondage Discord natif à thème fixe (activité, créneau, priorité, bilan). Aucune donnée du clan : seuls des gabarits de questions neutres sont proposés.',
    schedule: 'weekly',
    params: [
      weekday(4),
      time('18:00'),
      {
        name: 'template',
        label: 'Thème du sondage',
        type: 'select',
        options: Object.entries(POLL_TEMPLATES).map(([value, t]) => ({ value, label: t.label })),
        default: 'activities',
      },
      int('hours', 'Durée du sondage (heures)', 72, 1, 168),
    ],
    roles: 'none',
    audience: { perms: [], public: true },
    graceMinutes: 360,
  },
  {
    key: 'tech_bot_report',
    group: 'tech',
    label: 'Rapport de fonctionnement du bot',
    description:
      'Chaque semaine : état du bot, messages envoyés, échecs et omissions d’automatisation, incidents techniques et constats de SMART AUTOPILOT, en nombres.',
    schedule: 'weekly',
    params: [weekday(1), time('08:00')],
    roles: 'none',
    audience: { perms: ['bot.status.view'] },
    graceMinutes: 360,
  },
  {
    key: 'community_recruitment_review',
    group: 'members',
    label: 'Revue hebdomadaire du recrutement',
    description:
      'Candidatures reçues, acceptées, refusées et en attente sur la période, délai moyen de réponse et ancienneté de la plus ancienne. Aucune information sur un candidat.',
    schedule: 'weekly',
    params: [weekday(1), time('10:30'), int('periodDays', 'Période (jours)', 7, 7, 31)],
    roles: 'none',
    audience: { perms: ['discord.recruitment.view'] },
    graceMinutes: 360,
  },
  {
    key: 'community_tickets_summary',
    group: 'members',
    label: 'Synthèse hebdomadaire des tickets',
    description:
      'Tickets ouverts, clôturés et en cours, délai moyen de première réponse, répartition par catégorie. Catégories confidentielles exclues ; numéros et contenus jamais publiés.',
    schedule: 'weekly',
    params: [weekday(1), time('11:00'), int('periodDays', 'Période (jours)', 7, 7, 31)],
    roles: 'none',
    audience: { perms: ['discord.tickets.view'] },
    graceMinutes: 360,
  },
];
