/**
 * Modèles prédéfinis des automatisations (phase 12.6). Données PURES (aucun accès base, aucun envoi) : pour chaque automatisation du
 * catalogue, cinq styles de message (titre, introduction, couleur) et des réglages recommandés (fréquence, horaire, seuils, jours).
 *
 * Règles :
 *  - seules les variables que le moteur prend en charge sont utilisées (`TEMPLATE_VARIABLES` : site, automatisation, date, heure, nombre) ;
 *  - un modèle ne contient AUCUNE donnée de membre ni de montant : l'introduction est ajoutée AVANT le contenu réel construit par le moteur ;
 *  - un modèle ne choisit jamais le salon, ne mentionne personne et n'active rien : c'est à l'administrateur de le faire.
 */
import { AUTOMATIONS, getAutomation, type AutomationDef } from './constants';
import { normalizeParams, type ConfigPatch, type Params } from './config';
import { AUTOMATION_COLORS } from './message';

export const PRESET_STYLES = ['professional', 'detailed', 'concise', 'urgent', 'community'] as const;
export type PresetStyle = (typeof PRESET_STYLES)[number];

export const PRESET_STYLE_LABELS: Record<PresetStyle, { label: string; help: string }> = {
  professional: { label: 'Professionnel', help: 'Titre net, introduction courte : le style recommandé par défaut.' },
  detailed: { label: 'Détaillé', help: 'Explique le contenu du message et l’action attendue ; pour les salons de gestion.' },
  concise: { label: 'Synthétique', help: 'Une seule ligne d’introduction ; pour les salons très actifs ou la lecture sur mobile.' },
  urgent: { label: 'Alerte urgente', help: 'Ton d’alerte et couleur rouge ; à réserver aux informations qui demandent une réaction.' },
  community: { label: 'Communication communautaire', help: 'Ton chaleureux pour les salons ouverts à tous les membres.' },
};

export type ColorTone = 'info' | 'good' | 'warn' | 'alert' | 'neutral' | 'brand';

interface Source {
  id: string;
  emoji: string;
  title: string;
  brief: string;
  why: string;
  what: string;
  tip: string;
  urgent: string;
  community: string;
  communityTitle?: string;
  tone: ColorTone;
  /** Chemin du site proposé en bouton (lien direct, aucune action) et son libellé. */
  link: { path: string; label: string };
  rec: {
    params?: Params;
    days?: number[];
    window?: [string, string];
    frequency: string;
    schedule: string;
    thresholds: string;
    mention: string;
  };
}

const NO_MENTION = 'Aucune mention nécessaire.';

const SOURCES: Source[] = [
  {
    id: 'finance_daily',
    emoji: '💰',
    title: 'Bilan financier du jour',
    brief: 'Le point financier du clan pour la session en cours.',
    why: 'Le bilan de la journée : ce que le clan a rapporté, dépensé, et où en est la banque.',
    what: 'argent rapporté et dépensé, variation du jour, solde de la banque (session de jeu active)',
    tip: 'Un écart inattendu mérite un coup d’œil à l’historique sur le site.',
    urgent: 'Bilan financier à relire : vérifiez l’historique si un montant vous surprend.',
    community: 'Voici où en est la caisse du clan aujourd’hui. Merci à toutes celles et ceux qui ont rapporté !',
    communityTitle: 'La caisse du clan ce soir',
    tone: 'info',
    link: { path: '/finances', label: 'Ouvrir les finances' },
    rec: {
      frequency: 'Une fois par jour',
      schedule: 'Tous les soirs à 21 h (heure de Paris), après les sessions de jeu',
      thresholds: 'Aucun seuil : le bilan est toujours publié.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'finance_weekly',
    emoji: '📊',
    title: 'Rapport financier de la semaine',
    brief: 'Les 7 derniers jours comparés aux 7 précédents.',
    why: 'Le bilan hebdomadaire du clan, comparé à la semaine précédente.',
    what: 'bilan des 7 derniers jours, bilan des 7 jours précédents et évolution en pourcentage',
    tip: 'Servez-vous-en pour fixer les priorités de la semaine.',
    urgent: 'Rapport hebdomadaire à examiner : une évolution marquée peut demander une décision.',
    community: 'Une nouvelle semaine commence : voici comment la précédente s’est passée pour le clan.',
    communityTitle: 'La semaine du clan en chiffres',
    tone: 'info',
    link: { path: '/finances', label: 'Voir le détail' },
    rec: {
      params: { weekday: 1, time: '09:00' },
      frequency: 'Une fois par semaine',
      schedule: 'Le lundi à 9 h (heure de Paris)',
      thresholds: 'Aucun seuil.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'treasury_trend',
    emoji: '🏦',
    title: 'Évolution de la trésorerie',
    brief: 'Le solde de la banque, du début à la fin de la période.',
    why: 'La trajectoire de la banque du clan sur la période suivie.',
    what: 'solde de début et de fin, variation et jours les plus marquants (session de jeu active)',
    tip: 'Une baisse continue appelle une revue des dépenses.',
    urgent: 'La trésorerie bouge : consultez la période suivie et les jours marquants.',
    community: 'Voici l’état de la banque du clan sur la période : tout le monde peut voir où va l’argent commun.',
    communityTitle: 'La banque du clan, période suivie',
    tone: 'info',
    link: { path: '/banque', label: 'Ouvrir la banque' },
    rec: {
      params: { weekday: 1, time: '09:30', days: '7' },
      frequency: 'Une fois par semaine',
      schedule: 'Le lundi à 9 h 30, juste après le rapport hebdomadaire',
      thresholds: 'Période suivie : 7 jours (14 ou 30 jours pour une vue plus lissée).',
      mention: NO_MENTION,
    },
  },
  {
    id: 'top_contributors',
    emoji: '🏆',
    title: 'Les meilleures contributions',
    brief: 'Le classement des membres qui ont le plus rapporté.',
    why: 'Le classement des membres qui ont le plus rapporté au clan sur la période.',
    what: 'les membres classés selon leurs contributions (session de jeu active)',
    tip: 'Félicitez le podium et rappelez comment contribuer.',
    urgent: 'Classement des contributions publié : vérifiez qu’il correspond à votre suivi.',
    community: 'Bravo à celles et ceux qui font tourner le clan ! Voici le classement de la période.',
    communityTitle: 'Le podium du clan',
    tone: 'good',
    link: { path: '/classement', label: 'Voir le classement' },
    rec: {
      params: { weekday: 7, time: '20:00', topN: 5, period: 'week' },
      frequency: 'Une fois par semaine',
      schedule: 'Le dimanche à 20 h (heure de Paris), avant la nouvelle semaine',
      thresholds: 'Top 5 de la semaine en cours (3 à 10 membres ; semaine, mois ou session).',
      mention: NO_MENTION,
    },
  },
  {
    id: 'goals_report',
    emoji: '🎯',
    title: 'Suivi des objectifs',
    brief: 'L’avancement de l’objectif collectif et de chaque rôle.',
    why: 'Où en sont l’objectif collectif et ceux de chaque rôle.',
    what: 'avancement de l’objectif collectif et par rôle ; les noms ne sont publiés que si l’option est activée',
    tip: 'Gardez « Nommer les membres en retard » désactivé dans un salon ouvert.',
    urgent: 'Des objectifs sont en retard : relisez l’avancement et relancez les rôles concernés.',
    community: 'Un point sur nos objectifs : voyons ensemble ce qu’il reste à accomplir.',
    communityTitle: 'Où en sommes-nous de nos objectifs ?',
    tone: 'info',
    link: { path: '/finances', label: 'Voir mes objectifs' },
    rec: {
      params: { weekday: 7, time: '18:00', listMembers: false },
      frequency: 'Une fois par semaine',
      schedule: 'Le dimanche à 18 h (heure de Paris)',
      thresholds: 'Nombres seulement : les membres en retard ne sont pas nommés.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'goals_reminders',
    emoji: '⏳',
    title: 'Rappel d’objectif',
    brief: 'Un rappel aux rôles qui n’ont pas atteint leur objectif.',
    why: 'Un rappel aux membres des rôles choisis qui n’ont pas encore atteint leur objectif.',
    what: 'une mention des membres concernés ; aucun montant individuel n’est publié',
    tip: 'Choisissez un salon réservé aux rôles concernés.',
    urgent: 'Il reste peu de temps pour atteindre l’objectif de la période.',
    community: 'Petit coup de pouce : il reste encore du temps pour atteindre l’objectif. On y arrive ensemble !',
    communityTitle: 'Un coup de pouce pour l’objectif',
    tone: 'warn',
    link: { path: '/finances', label: 'Voir ma progression' },
    rec: {
      params: { weekday: 5, time: '18:00', fromPercentElapsed: 60 },
      frequency: 'Une fois par semaine',
      schedule: 'Le vendredi à 18 h (heure de Paris), avant le week-end',
      thresholds: 'Rappeler quand 60 % de la période est écoulée.',
      mention: 'Rôles rappelés : obligatoires (à choisir dans l’assistant).',
    },
  },
  {
    id: 'finance_alerts',
    emoji: '🚨',
    title: 'Retrait important ou inhabituel',
    brief: 'Un retrait élevé ou hors norme vient d’être détecté.',
    why: 'Un retrait important ou très au-dessus de l’habitude vient d’être détecté sur la banque du clan.',
    what: 'nombre d’opérations signalées ; le détail se consulte sur le site',
    tip: 'Vérifiez le motif de chaque retrait signalé sur l’historique.',
    urgent: '{nombre} retrait(s) à vérifier : consultez l’historique de la banque sans attendre.',
    community: 'Une opération sort de l’ordinaire sur la banque du clan : un œil dessus, merci.',
    communityTitle: 'Un mouvement à vérifier',
    tone: 'alert',
    link: { path: '/banque', label: 'Ouvrir la banque' },
    rec: {
      params: { everyMinutes: 15, unusualFactor: 5 },
      frequency: 'Vérification toutes les 15 minutes ; message seulement s’il y a une alerte',
      schedule: 'Toute la journée',
      thresholds:
        'Retrait inhabituel à partir de 5 fois la moyenne. Le seuil de retrait important est à définir selon l’économie de votre clan (aucune valeur n’est proposée).',
      mention: 'Une mention de rôle (trésorerie) est possible mais facultative.',
    },
  },
  {
    id: 'members_never_logged',
    emoji: '👋',
    title: 'Membres jamais connectés au site',
    brief: 'Les membres du serveur qui n’ont jamais ouvert le site.',
    why: 'Les membres du serveur qui ne se sont jamais connectés au site après le délai d’accueil.',
    what: 'la liste destinée au staff, limitée aux rôles choisis si besoin',
    tip: 'Un message d’accueil personnel fonctionne mieux qu’une relance automatique.',
    urgent: 'Des membres n’ont jamais utilisé le site : relancez-les pour qu’ils accèdent à leurs outils.',
    community: 'Certains membres n’ont pas encore découvert le site du clan : un petit mot d’accueil peut aider.',
    communityTitle: 'Accueillir les nouveaux sur le site',
    tone: 'neutral',
    link: { path: '/membres', label: 'Voir les membres' },
    rec: {
      params: { weekday: 1, time: '10:00', graceDays: 7 },
      frequency: 'Une fois par semaine',
      schedule: 'Le lundi à 10 h (heure de Paris)',
      thresholds: 'Délai d’accueil : 7 jours.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'recruits_followup',
    emoji: '🧭',
    title: 'Suivi des recrues',
    brief: 'Les recrues dont l’évaluation approche.',
    why: 'Un rappel pour suivre et évaluer les recrues arrivées récemment.',
    what: 'les recrues arrivées il y a plus du délai d’évaluation',
    tip: 'Prévoyez un échange avec chaque recrue avant de décider.',
    urgent: 'Des recrues attendent une évaluation : traitez-les cette semaine.',
    community: 'Les recrues ont besoin de notre soutien : prenez un moment pour les accompagner.',
    communityTitle: 'Accompagner nos recrues',
    tone: 'neutral',
    link: { path: '/membres', label: 'Voir les recrues' },
    rec: {
      params: { time: '10:00', evaluationDays: 14 },
      frequency: 'Une fois par jour',
      schedule: 'Tous les jours à 10 h (heure de Paris)',
      thresholds: 'Évaluation après 14 jours.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'community_applications',
    emoji: '📨',
    title: 'Candidatures en attente',
    brief: 'Le nombre de candidatures à examiner.',
    why: 'Un rappel quotidien pour que personne n’attende trop longtemps une réponse.',
    what: 'le nombre de candidatures, dont celles en retard',
    tip: 'Répondez vite : un candidat qui attend se décourage.',
    urgent: 'Des candidatures attendent depuis trop longtemps : traitez-les aujourd’hui.',
    community: 'Des personnes veulent nous rejoindre : accueillons-les.',
    tone: 'warn',
    link: { path: '/admin/serveur', label: 'Ouvrir le recrutement' },
    rec: {
      params: { time: '10:00', staleDays: 3 },
      frequency: 'Une fois par jour',
      schedule: 'Tous les jours à 10 h (heure de Paris)',
      thresholds: 'En retard après 3 jours.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'community_tickets',
    emoji: '🎫',
    title: 'Tickets en retard',
    brief: 'Les tickets urgents ou hors délai.',
    why: 'Une alerte unique par ticket en retard de première réponse, de résolution ou urgent.',
    what: 'les numéros des tickets concernés, jamais leur contenu',
    tip: 'Ouvrez le ticket dans Discord ou sur le site pour répondre.',
    urgent: 'Des tickets sont en retard : prenez-les en charge maintenant.',
    community: 'Des membres attendent une réponse : merci de les aider.',
    tone: 'alert',
    link: { path: '/admin/serveur', label: 'Voir les tickets' },
    rec: {
      params: { everyMinutes: 60 },
      frequency: 'Toutes les heures, seulement s’il y a un ticket à signaler',
      schedule: 'Vérification toutes les 60 minutes',
      thresholds: 'Délais définis par catégorie de ticket.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'community_welcome',
    emoji: '👋',
    title: 'Arrivées de la semaine',
    brief: 'Arrivées, départs et intégrations.',
    why: 'Le bilan hebdomadaire de la vie du serveur, en nombres.',
    what: 'les arrivées, départs et intégrations terminées de la semaine',
    tip: 'Un départ en masse mérite une discussion en équipe.',
    urgent: 'Beaucoup de départs cette semaine : cherchez-en la cause.',
    community: 'Bienvenue à nos nouveaux membres de la semaine.',
    tone: 'info',
    link: { path: '/admin/serveur', label: 'Voir les statistiques' },
    rec: {
      params: { weekday: 1, time: '09:00' },
      frequency: 'Une fois par semaine',
      schedule: 'Tous les lundis à 9 h (heure de Paris)',
      thresholds: 'Aucun seuil.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'community_onboarding',
    emoji: '🧭',
    title: 'Intégrations non terminées',
    brief: 'Les membres qui n’ont pas fini l’accueil.',
    why: 'Un suivi des nouveaux membres restés en chemin.',
    what: 'la liste destinée au staff',
    tip: 'Un message amical vaut mieux qu’un rappel automatique.',
    urgent: 'Des membres sont restés bloqués dans l’intégration : contactez-les.',
    community: 'Aidons nos nouveaux membres à finir leur parcours d’accueil.',
    tone: 'neutral',
    link: { path: '/admin/serveur', label: 'Voir l’accueil' },
    rec: {
      params: { time: '11:00', waitDays: 3 },
      frequency: 'Une fois par jour',
      schedule: 'Tous les jours à 11 h (heure de Paris)',
      thresholds: 'Délai de 3 jours après l’arrivée.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'members_inactivity',
    emoji: '💤',
    title: 'Inactivité constatée',
    brief: 'Les membres inactifs sur la plateforme depuis un moment.',
    why: 'Les membres sans activité sur la plateforme depuis le délai choisi.',
    what: 'la liste destinée au staff ; elle ne déclenche aucune sanction',
    tip: 'Prenez des nouvelles avant toute décision : l’inactivité n’est qu’un indice.',
    urgent: 'Des membres sont inactifs depuis longtemps : un contact individuel est conseillé.',
    community: 'Quelques membres ne se sont pas manifestés depuis un moment : envoyons-leur un petit message.',
    communityTitle: 'Prendre des nouvelles',
    tone: 'neutral',
    link: { path: '/membres', label: 'Voir les membres' },
    rec: {
      params: { weekday: 1, time: '10:30', inactiveDays: 30 },
      frequency: 'Une fois par semaine',
      schedule: 'Le lundi à 10 h 30 (heure de Paris)',
      thresholds: 'Inactivité à partir de 30 jours.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'staff_report',
    emoji: '🧾',
    title: 'Rapport de l’état-major',
    brief: 'L’état du clan en un coup d’œil pour le staff.',
    why: 'Le point hebdomadaire de l’état-major : membres, activité et points d’attention.',
    what: 'indicateurs d’activité et points d’attention pour le staff',
    tip: 'Utilisez-le comme ordre du jour de la réunion de la semaine.',
    urgent: 'Rapport de l’état-major : des points d’attention demandent une décision.',
    community: 'Voici le point de la semaine côté état-major.',
    communityTitle: 'Le point de l’état-major',
    tone: 'brand',
    link: { path: '/admin', label: 'Ouvrir l’administration' },
    rec: {
      params: { weekday: 1, time: '08:30', inactiveDays: 30 },
      frequency: 'Une fois par semaine',
      schedule: 'Le lundi à 8 h 30 (heure de Paris), avant la journée',
      thresholds: 'Inactivité à partir de 30 jours.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'events_digest',
    emoji: '🗓️',
    title: 'Les prochaines opérations',
    brief: 'Le programme des opérations à venir.',
    why: 'Le programme des opérations du clan pour les jours à venir.',
    what: 'les opérations des prochains jours avec leur date',
    tip: 'Inscrivez-vous sur le site pour garantir votre place.',
    urgent: 'Des opérations arrivent : confirmez votre présence dès maintenant.',
    community: 'Voici ce qui nous attend cette semaine : retrouvez-nous sur le terrain !',
    communityTitle: 'Au programme cette semaine',
    tone: 'brand',
    link: { path: '/operations', label: 'Voir les opérations' },
    rec: {
      params: { weekday: 7, time: '18:00', days: 7 },
      frequency: 'Une fois par semaine',
      schedule: 'Le dimanche à 18 h (heure de Paris)',
      thresholds: 'Fenêtre de 7 jours.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'events_signup_reminder',
    emoji: '✍️',
    title: 'Pensez à vous inscrire',
    brief: 'Un rappel d’inscription avant une opération.',
    why: 'Un rappel aux rôles concernés qui ne se sont pas encore inscrits à une opération proche.',
    what: 'une mention des membres concernés et le lien vers l’opération',
    tip: 'Choisissez le rôle qui doit répondre aux opérations.',
    urgent: 'Une opération approche et vous n’avez pas répondu : inscrivez-vous maintenant.',
    community: 'Une opération arrive bientôt : dites-nous si vous en êtes, ça aide à s’organiser !',
    communityTitle: 'On compte sur vous',
    tone: 'warn',
    link: { path: '/operations', label: 'Répondre' },
    rec: {
      params: { everyMinutes: 60, hoursBefore: 24 },
      frequency: 'Vérification toutes les heures',
      schedule: 'Rappel 24 h avant l’opération',
      thresholds: 'Rappeler 24 h avant.',
      mention: 'Rôles rappelés : obligatoires.',
    },
  },
  {
    id: 'events_low_participation',
    emoji: '⚠️',
    title: 'Opération en manque de participants',
    brief: 'Une opération proche n’a pas assez d’inscrits.',
    why: 'Une opération proche n’atteint pas le minimum de participants prévu.',
    what: 'l’opération concernée, le nombre d’inscrits et le minimum visé',
    tip: 'Relancez les rôles concernés ou reportez l’opération.',
    urgent: 'Opération à risque : trop peu d’inscrits, relancez les membres maintenant.',
    community: 'Il manque quelques volontaires pour la prochaine opération : qui est partant ?',
    communityTitle: 'Il nous manque du monde',
    tone: 'alert',
    link: { path: '/operations', label: 'Voir l’opération' },
    rec: {
      params: { everyMinutes: 60, hoursBefore: 12, minPresent: 3 },
      frequency: 'Vérification toutes les heures',
      schedule: 'Alerte 12 h avant l’opération',
      thresholds: 'Minimum de 3 participants confirmés.',
      mention: 'Une mention du rôle organisateur est possible mais facultative.',
    },
  },
  {
    id: 'events_attendance_summary',
    emoji: '✅',
    title: 'Bilan de participation',
    brief: 'Présents et absences sans prévenir d’une opération terminée.',
    why: 'Le bilan d’une opération dont les présences viennent d’être validées.',
    what: 'nombre de présents et d’absents sans prévenir ; une seule fois par opération',
    tip: 'Utilisez-le pour remercier les présents.',
    urgent: 'Bilan de participation disponible : vérifiez les absences sans prévenir.',
    community: 'Merci à toutes celles et ceux qui étaient là ! Voici le bilan de l’opération.',
    communityTitle: 'Merci pour cette opération',
    tone: 'good',
    link: { path: '/operations', label: 'Voir le bilan' },
    rec: {
      params: { everyMinutes: 30 },
      frequency: 'Vérification toutes les 30 minutes ; une seule publication par opération',
      schedule: 'Dès que les présences sont validées',
      thresholds: 'Aucun seuil.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'game_server_opened',
    emoji: '🟢',
    title: 'Nouveau serveur ouvert',
    brief: 'Un serveur ROB RUN vient d’ouvrir.',
    why: 'Un nouveau serveur ROB RUN vient d’ouvrir : c’est le meilleur moment pour partir de zéro.',
    what: 'région et type du serveur, âge et places (données publiques MetaForge)',
    tip: 'Rejoignez tôt : les ressources sont encore intactes.',
    urgent: 'Serveur ouvert : rejoignez-le maintenant pour prendre de l’avance.',
    community: 'Un nouveau serveur vient d’ouvrir ! Retrouvons-nous dessus.',
    communityTitle: 'Nouveau serveur : on s’y retrouve ?',
    tone: 'good',
    link: { path: '/renseignements', label: 'Voir les serveurs' },
    rec: {
      params: { everyMinutes: 10, maxAgeHours: 6, maxServers: 5, type: 'all' },
      window: ['08:00', '23:59'],
      frequency: 'Vérification toutes les 10 minutes',
      schedule: 'De 8 h à minuit (heure de Paris) pour éviter les messages de nuit',
      thresholds: 'Serveurs de moins de 6 heures, 5 au maximum par message.',
      mention: 'Un rôle facultatif se mentionne plutôt sur « Ouverture imminente ».',
    },
  },
  {
    id: 'game_opening_soon',
    emoji: '⏰',
    title: 'Ouverture de serveur imminente',
    brief: 'Un serveur ouvre dans quelques minutes.',
    why: 'Un serveur ouvre bientôt d’après l’horaire planifié publié pour sa région.',
    what: 'région et heure d’ouverture planifiée (jamais d’heure inventée)',
    tip: 'Préparez votre équipe et votre point de rendez-vous.',
    urgent: 'Ouverture dans quelques minutes : tout le monde se prépare !',
    community: 'Un serveur ouvre bientôt : préparez-vous, on part ensemble !',
    communityTitle: 'Ouverture dans quelques minutes',
    tone: 'alert',
    link: { path: '/renseignements', label: 'Voir les serveurs' },
    rec: {
      params: { everyMinutes: 1, leadMinutes: 5, regionEu: true, regionNa: true },
      frequency: 'Vérification chaque minute (nécessaire pour respecter le délai)',
      schedule: 'Alerte 5 minutes avant l’ouverture planifiée',
      thresholds: 'Prévenir 5 minutes avant ; les deux régions suivies (à restreindre à la vôtre si besoin).',
      mention: 'Un rôle « joueurs » peut être mentionné (un seul, choisi par vous).',
    },
  },
  {
    id: 'game_wipe_estimate',
    emoji: '🧮',
    title: 'Wipe probable bientôt',
    brief: 'La fin probable du serveur du clan approche.',
    why: 'La fin probable du serveur du clan approche. C’est une estimation, pas une date annoncée.',
    what: 'l’estimation et sa marge, d’après la durée de vie des serveurs déjà fermés',
    tip: 'Planifiez le départ collectif sans attendre la dernière minute.',
    urgent: 'Wipe probable dans les prochaines heures : préparez le départ du clan.',
    community: 'Le serveur arrive probablement en fin de vie : préparons ensemble la suite.',
    communityTitle: 'La fin du serveur approche',
    tone: 'warn',
    link: { path: '/renseignements', label: 'Voir l’estimation' },
    rec: {
      params: { everyMinutes: 30, hoursBefore: 24 },
      frequency: 'Vérification toutes les 30 minutes',
      schedule: 'Alerte à moins de 24 h de l’estimation',
      thresholds: 'Prévenir 24 h avant (jusqu’à 72 h pour un départ organisé).',
      mention: 'Facultative.',
    },
  },
  {
    id: 'game_clan_server_closed',
    emoji: '🔒',
    title: 'Le serveur du clan a fermé',
    brief: 'Le serveur actuel du clan semble fermé.',
    why: 'Le serveur actuel du clan est signalé comme fermé : aucune remise à zéro n’est lancée automatiquement.',
    what: 'l’information de fermeture ; les finances et les sessions du site ne changent pas',
    tip: 'Décidez du Wipe financier et du prochain serveur avec les responsables.',
    urgent: 'Serveur du clan fermé : réunissez les responsables pour décider de la suite.',
    community: 'Notre serveur vient de fermer : cap sur le prochain, on s’organise ensemble.',
    communityTitle: 'Notre serveur est fermé',
    tone: 'alert',
    link: { path: '/renseignements', label: 'Voir les serveurs' },
    rec: {
      params: { everyMinutes: 5 },
      frequency: 'Vérification toutes les 5 minutes',
      schedule: 'Dès la détection',
      thresholds: 'Aucun seuil.',
      mention: 'Mention du rôle de direction conseillée (facultative).',
    },
  },
  {
    id: 'game_news',
    emoji: '📰',
    title: 'Actualités du jeu',
    brief: 'Une nouvelle mise à jour ou actualité de ROB RUN.',
    why: 'Une nouvelle actualité ou mise à jour de ROB RUN vient d’être publiée.',
    what: 'titre et date de l’actualité (données publiques Steam)',
    tip: 'Les correctifs peuvent rendre certaines fiches de l’encyclopédie obsolètes.',
    urgent: 'Nouvelle mise à jour du jeu : lisez les notes avant de jouer.',
    community: 'Du nouveau dans ROB RUN ! Voici la dernière actualité du jeu.',
    communityTitle: 'Du nouveau dans ROB RUN',
    tone: 'info',
    link: { path: '/renseignements', label: 'Lire les actualités' },
    rec: {
      params: { everyMinutes: 15, onlyUpdates: false },
      frequency: 'Vérification toutes les 15 minutes',
      schedule: 'Dès la publication',
      thresholds: 'Actualités et mises à jour (activez « seulement les mises à jour » pour réduire le bruit).',
      mention: NO_MENTION,
    },
  },
  {
    id: 'game_summary',
    emoji: '🌐',
    title: 'État du jeu',
    brief: 'Le point du jour sur les serveurs et le nombre de joueurs.',
    why: 'Le récapitulatif quotidien de ROB RUN : serveurs, joueurs et actualités.',
    what: 'serveurs ouverts, joueurs en ligne et dernières actualités (données publiques)',
    tip: 'Pratique pour choisir où jouer ce soir.',
    urgent: 'Point du jour sur le jeu : consultez l’état des serveurs avant de lancer une opération.',
    community: 'Voici le point du jour sur ROB RUN : où jouer et quoi de neuf.',
    communityTitle: 'ROB RUN aujourd’hui',
    tone: 'info',
    link: { path: '/renseignements', label: 'Voir les détails' },
    rec: {
      params: { time: '19:00' },
      frequency: 'Une fois par jour',
      schedule: 'Tous les jours à 19 h (heure de Paris), avant la soirée de jeu',
      thresholds: 'Aucun seuil.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'game_daily_tip',
    emoji: '💡',
    title: 'Astuce du jour',
    brief: 'Une astuce ROB RUN tirée de l’encyclopédie.',
    why: 'Une astuce du jour issue de l’encyclopédie du clan, avec sa fiabilité indiquée.',
    what: 'une astuce et le lien vers sa fiche complète',
    tip: 'Choisissez une catégorie ou une difficulté pour cibler vos membres.',
    urgent: 'Astuce importante du jour : à lire avant votre prochaine sortie.',
    community: 'Une astuce pour mieux jouer aujourd’hui !',
    communityTitle: 'L’astuce du jour',
    tone: 'brand',
    link: { path: '/encyclopedie', label: 'Ouvrir l’encyclopédie' },
    rec: {
      params: { time: '18:00', everyDays: '1', category: 'all', difficulty: 'all' },
      frequency: 'Une fois par jour',
      schedule: 'Tous les jours à 18 h (heure de Paris)',
      thresholds: 'Toutes catégories et difficultés ; une astuce par jour.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'game_providers',
    emoji: '📡',
    title: 'Données du jeu indisponibles',
    brief: 'Une source de données du jeu ne répond plus.',
    why: 'Une source de données publique du jeu (MetaForge ou Steam) est indisponible depuis un moment.',
    what: 'la source concernée et la durée de l’indisponibilité',
    tip: 'Les informations affichées peuvent être périmées : elles sont signalées comme telles.',
    urgent: 'Une source de données est indisponible : les informations du jeu peuvent être périmées.',
    community: 'Les informations du jeu sont momentanément indisponibles : nous les reprendrons dès que possible.',
    communityTitle: 'Informations du jeu en pause',
    tone: 'warn',
    link: { path: '/renseignements', label: 'Voir l’état des sources' },
    rec: {
      params: { everyMinutes: 10, downMinutes: 30 },
      frequency: 'Vérification toutes les 10 minutes',
      schedule: 'Alerte après 30 minutes d’indisponibilité',
      thresholds: 'Indisponible depuis 30 minutes ou plus.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'tech_bot',
    emoji: '🤖',
    title: 'Bot déconnecté',
    brief: 'Le bot ne donne plus signe de vie.',
    why: 'Le signal de vie du bot a été interrompu au-delà du délai toléré.',
    what: 'la durée de l’interruption',
    tip: 'Vérifiez l’hébergement du bot puis la page d’état.',
    urgent: 'Le bot est hors ligne : les commandes et les automatisations sont suspendues.',
    community: 'El Zobbot est momentanément indisponible : nous le relançons.',
    communityTitle: 'El Zobbot est en pause',
    tone: 'alert',
    link: { path: '/admin/bot', label: 'État du bot' },
    rec: {
      params: { everyMinutes: 5, gapMinutes: 10 },
      frequency: 'Vérification toutes les 5 minutes',
      schedule: 'Alerte après 10 minutes sans signal',
      thresholds: 'Interruption de 10 minutes ou plus (réduit les fausses alertes lors d’un redémarrage).',
      mention: 'Mention du rôle technique conseillée (facultative).',
    },
  },
  {
    id: 'tech_sync',
    emoji: '🔄',
    title: 'Synchronisation Discord en échec',
    brief: 'La synchronisation des rôles et membres échoue.',
    why: 'La synchronisation avec Discord échoue depuis plusieurs minutes : les droits risquent d’être périmés.',
    what: 'la durée de l’échec',
    tip: 'Vérifiez les droits du bot sur le serveur.',
    urgent: 'Synchronisation Discord en échec : les accès affichés peuvent être faux.',
    community: 'La synchronisation des rôles rencontre un souci : l’équipe technique s’en occupe.',
    communityTitle: 'Synchronisation en difficulté',
    tone: 'alert',
    link: { path: '/admin/bot', label: 'État du bot' },
    rec: {
      params: { everyMinutes: 10, failingMinutes: 15 },
      frequency: 'Vérification toutes les 10 minutes',
      schedule: 'Alerte après 15 minutes d’échec',
      thresholds: 'Échec depuis 15 minutes ou plus.',
      mention: 'Mention du rôle technique conseillée (facultative).',
    },
  },
  {
    id: 'tech_finance_failures',
    emoji: '🛠️',
    title: 'Notifications financières en échec',
    brief: 'Des notifications financières n’ont pas pu partir.',
    why: 'Des notifications financières n’ont pas pu être publiées sur Discord ; les opérations, elles, sont bien enregistrées.',
    what: 'le nombre de notifications en échec',
    tip: 'Vérifiez le salon choisi et les droits du bot.',
    urgent: '{nombre} notification(s) financière(s) en échec : vérifiez le salon et les droits du bot.',
    community: 'Certaines notifications financières ne sont pas parties : rien n’est perdu côté comptes.',
    communityTitle: 'Notifications en retard',
    tone: 'warn',
    link: { path: '/admin/bot', label: 'État du bot' },
    rec: {
      params: { everyMinutes: 15, threshold: 1 },
      frequency: 'Vérification toutes les 15 minutes',
      schedule: 'Alerte dès le premier échec',
      thresholds: 'Seuil : 1 échec.',
      mention: 'Mention du rôle technique conseillée (facultative).',
    },
  },
  {
    id: 'clan_monthly_report',
    emoji: '📅',
    title: 'Rapport mensuel du clan',
    brief: 'Le bilan du mois écoulé en nombres.',
    why: 'Un point mensuel pour l’état-major, sans aucun nom.',
    what: 'les nombres agrégés du mois écoulé',
    tip: 'Comparez avec le mois précédent avant de décider.',
    urgent: 'Un mois très en dessous de la normale : réunissez l’état-major.',
    community: 'Merci à tous pour ce mois passé ensemble.',
    tone: 'info',
    link: { path: '/admin/serveur', label: 'Voir les statistiques' },
    rec: {
      params: { monthday: 1, time: '09:00' },
      frequency: 'Une fois par mois',
      schedule: 'Le 1er de chaque mois à 9 h (heure de Paris)',
      thresholds: 'Aucun seuil.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'leaderboard_weekly',
    emoji: '🏆',
    title: 'Classement de la semaine',
    brief: 'Les membres les plus actifs de la semaine.',
    why: 'Valorise l’activité sans jamais exposer les finances.',
    what: 'le classement d’expérience publique de la semaine',
    tip: 'Le classement ne compte jamais les contributions financières.',
    urgent: 'Aucune alerte : ce message est festif.',
    community: 'Bravo aux membres les plus actifs de la semaine.',
    tone: 'good',
    link: { path: '/progression', label: 'Voir la progression' },
    rec: {
      params: { weekday: 1, time: '18:00', top: 10 },
      frequency: 'Une fois par semaine',
      schedule: 'Tous les lundis à 18 h (heure de Paris)',
      thresholds: 'Aucun seuil.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'leaderboard_monthly',
    emoji: '🥇',
    title: 'Classement du mois',
    brief: 'Les membres les plus actifs du mois.',
    why: 'Le palmarès mensuel, calculé sur l’expérience publique.',
    what: 'le classement d’expérience publique du mois écoulé',
    tip: 'Seuls les membres qui ont choisi la visibilité Clan apparaissent.',
    urgent: 'Aucune alerte : ce message est festif.',
    community: 'Félicitations aux membres les plus actifs du mois.',
    tone: 'good',
    link: { path: '/progression', label: 'Voir la progression' },
    rec: {
      params: { monthday: 1, time: '18:00', top: 10 },
      frequency: 'Une fois par mois',
      schedule: 'Le 1er de chaque mois à 18 h (heure de Paris)',
      thresholds: 'Aucun seuil.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'collective_goals_summary',
    emoji: '🎯',
    title: 'Objectifs collectifs',
    brief: 'L’avancement des objectifs du clan.',
    why: 'Un objectif partagé mobilise : le point hebdomadaire le rappelle.',
    what: 'l’avancement des objectifs collectifs en cours',
    tip: 'Un objectif proche du but mérite un dernier effort.',
    urgent: 'Un objectif expire bientôt : mobilisez-vous.',
    community: 'Ensemble, nous y sommes presque.',
    tone: 'info',
    link: { path: '/progression', label: 'Voir les objectifs' },
    rec: {
      params: { weekday: 3, time: '18:00' },
      frequency: 'Une fois par semaine',
      schedule: 'Tous les mercredis à 18 h (heure de Paris)',
      thresholds: 'Aucun seuil.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'availability_collection',
    emoji: '🗓️',
    title: 'Disponibilités',
    brief: 'Invitation à déclarer ses disponibilités.',
    why: 'Mieux connaître les créneaux de chacun aide à planifier les opérations.',
    what: 'le nombre de membres ayant déclaré leurs disponibilités',
    tip: 'Déclarer ses disponibilités est facultatif.',
    urgent: 'Peu de disponibilités déclarées : relancez le clan.',
    community: 'Quelques minutes suffisent pour indiquer vos créneaux.',
    tone: 'info',
    link: { path: '/commandement', label: 'Déclarer mes disponibilités' },
    rec: {
      params: { weekday: 5, time: '18:00' },
      frequency: 'Une fois par semaine',
      schedule: 'Tous les vendredis à 18 h (heure de Paris)',
      thresholds: 'Aucun seuil.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'community_poll',
    emoji: '🗳️',
    title: 'Sondage du clan',
    brief: 'Un sondage Discord à thème fixe.',
    why: 'Recueillir l’avis du clan sans formulaire.',
    what: 'un sondage natif Discord à thème fixe',
    tip: 'Changez le thème de temps en temps.',
    urgent: 'Aucune alerte : ce message est facultatif.',
    community: 'Donnez votre avis en un clic.',
    tone: 'neutral',
    link: { path: '/', label: 'Ouvrir le site' },
    rec: {
      params: { weekday: 4, time: '18:00', template: 'activities', hours: 72 },
      frequency: 'Une fois par semaine',
      schedule: 'Tous les jeudis à 18 h (heure de Paris)',
      thresholds: 'Aucun seuil.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'tech_bot_report',
    emoji: '🤖',
    title: 'Fonctionnement du bot',
    brief: 'Le bilan hebdomadaire du bot.',
    why: 'Repérer une dérive avant qu’elle devienne une panne.',
    what: 'les nombres de messages, d’échecs et d’incidents',
    tip: 'Des échecs répétés se corrigent depuis SMART AUTOPILOT.',
    urgent: 'Des échecs ou incidents sont signalés : ouvrez le diagnostic.',
    community: 'Le bot fonctionne pour vous.',
    tone: 'info',
    link: { path: '/admin/autopilot', label: 'Ouvrir SMART AUTOPILOT' },
    rec: {
      params: { weekday: 1, time: '08:00' },
      frequency: 'Une fois par semaine',
      schedule: 'Tous les lundis à 8 h (heure de Paris)',
      thresholds: 'Aucun seuil.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'community_recruitment_review',
    emoji: '🧭',
    title: 'Revue du recrutement',
    brief: 'Le bilan hebdomadaire des candidatures.',
    why: 'Une candidature sans réponse décourage : la revue le rappelle.',
    what: 'les nombres de candidatures reçues, décidées et en attente',
    tip: 'Répondez aux candidatures les plus anciennes en premier.',
    urgent: 'Une candidature attend depuis plus d’une semaine : traitez-la.',
    community: 'Merci à ceux qui accueillent les nouveaux.',
    tone: 'info',
    link: { path: '/admin/serveur', label: 'Ouvrir le recrutement' },
    rec: {
      params: { weekday: 1, time: '10:30', periodDays: 7 },
      frequency: 'Une fois par semaine',
      schedule: 'Tous les lundis à 10 h 30 (heure de Paris)',
      thresholds: 'Aucun seuil.',
      mention: NO_MENTION,
    },
  },
  {
    id: 'community_tickets_summary',
    emoji: '🎫',
    title: 'Synthèse des tickets',
    brief: 'Le bilan hebdomadaire des tickets.',
    why: 'Mesurer la charge et le délai de réponse du support.',
    what: 'les nombres de tickets ouverts, clôturés et en cours',
    tip: 'Les catégories confidentielles sont exclues du message.',
    urgent: 'Le délai de réponse s’allonge : renforcez l’équipe.',
    community: 'Merci à l’équipe qui répond aux membres.',
    tone: 'info',
    link: { path: '/admin/serveur', label: 'Voir les tickets' },
    rec: {
      params: { weekday: 1, time: '11:00', periodDays: 7 },
      frequency: 'Une fois par semaine',
      schedule: 'Tous les lundis à 11 h (heure de Paris)',
      thresholds: 'Aucun seuil.',
      mention: NO_MENTION,
    },
  },
];

const BY_ID = new Map(SOURCES.map((s) => [s.id, s]));

export interface PresetView {
  automation: string;
  style: PresetStyle;
  /** Titre et introduction (variables {site} {automatisation} {date} {heure} {nombre} seulement). */
  title: string;
  body: string;
  color: number;
  /** Réglages recommandés indépendants du style. */
  params: Params;
  days: number[];
  windowStart: string | null;
  windowEnd: string | null;
}

export interface PresetAdvice {
  automation: string;
  emoji: string;
  tone: ColorTone;
  frequency: string;
  schedule: string;
  thresholds: string;
  mention: string;
  link: { path: string; label: string };
  /** Conseil pour l'administrateur (jamais publié dans le salon). */
  tip: string;
}

/** Texte de présentation d'un style pour une automatisation. */
function textFor(s: Source, style: PresetStyle): { title: string; body: string; tone: ColorTone } {
  switch (style) {
    case 'professional':
      // Revue qualitative 12.9.4 : le message publié ne contient plus de conseil de CONFIGURATION (« Choisissez un salon… ») ;
      // le conseil reste proposé à l'administrateur dans l'assistant (PresetAdvice.tip). Une phrase d'introduction, puis les données.
      return { title: `${s.emoji} ${s.title}`, body: s.why, tone: s.tone };
    case 'detailed':
      return {
        title: `${s.emoji} ${s.title} · {date}`,
        body: `${s.why}\n\n**Dans ce message** : ${s.what}.\n\n*Publié par {site} à {heure}.*`,
        tone: s.tone,
      };
    case 'concise':
      return { title: `${s.emoji} ${s.title}`, body: s.brief, tone: s.tone };
    case 'urgent':
      return { title: `🚨 ${s.title}`, body: s.urgent, tone: 'alert' };
    case 'community':
      return { title: `${s.emoji} ${s.communityTitle ?? s.title}`, body: s.community, tone: s.tone === 'alert' ? 'warn' : s.tone };
  }
}

/** Réglages recommandés (fréquence, horaire, seuils, jours) + texte du style demandé ; `null` si l'automatisation est inconnue. */
export function buildPreset(automation: string, style: PresetStyle): PresetView | null {
  const def = getAutomation(automation);
  const s = BY_ID.get(automation);
  if (!def || !s) return null;
  const t = textFor(s, style);
  const normalized = normalizeParams(def, s.rec.params ?? {});
  return {
    automation,
    style,
    title: t.title,
    body: t.body,
    color: AUTOMATION_COLORS[t.tone],
    params: normalized.ok ? normalized.params : {},
    days: s.rec.days ?? [],
    windowStart: s.rec.window?.[0] ?? null,
    windowEnd: s.rec.window?.[1] ?? null,
  };
}

export function presetAdvice(automation: string): PresetAdvice | null {
  const s = BY_ID.get(automation);
  if (!s) return null;
  return {
    automation,
    emoji: s.emoji,
    tone: s.tone,
    frequency: s.rec.frequency,
    schedule: s.rec.schedule,
    thresholds: s.rec.thresholds,
    mention: s.rec.mention,
    link: s.link,
    tip: s.tip,
  };
}

/** Bouton de lien proposé pour une automatisation (chemin du site + libellé) ; null = aucun. */
export const presetLinkOf = (automation: string): { path: string; label: string } | null => BY_ID.get(automation)?.link ?? null;

/** Style recommandé par défaut : alerte pour les automatisations d'alerte, professionnel sinon. */
export const recommendedStyle = (def: AutomationDef): PresetStyle => (BY_ID.get(def.key)?.tone === 'alert' ? 'urgent' : 'professional');

/** Patch prêt à être enregistré par `saveAutomationConfig` : textes, couleur, paramètres, jours et plage. N'active rien, ne choisit ni salon ni rôle. */
export function presetPatch(automation: string, style: PresetStyle): ConfigPatch | null {
  const p = buildPreset(automation, style);
  if (!p) return null;
  return {
    title: p.title,
    body: p.body,
    color: p.color,
    params: p.params,
    days: p.days,
    windowStart: p.windowStart,
    windowEnd: p.windowEnd,
    delivery: 'full',
  };
}

/** Le catalogue complet : pour chaque automatisation, ses conseils et ses cinq styles. */
export function presetCatalogue(): { advice: PresetAdvice; styles: Record<PresetStyle, PresetView> }[] {
  return AUTOMATIONS.map((def) => {
    const advice = presetAdvice(def.key)!;
    const styles = Object.fromEntries(PRESET_STYLES.map((st) => [st, buildPreset(def.key, st)!])) as Record<PresetStyle, PresetView>;
    return { advice, styles };
  });
}

/**
 * Une configuration enregistrée est-elle « personnalisée » ? Oui dès qu'un texte, une couleur, un jour ou une plage a été saisi, ou
 * qu'un paramètre diffère de la valeur par défaut : appliquer un modèle demande alors une confirmation explicite (jamais d'écrasement muet).
 */
export function isCustomised(
  def: AutomationDef,
  cfg: {
    title: string | null;
    body: string | null;
    color: number | null;
    days: readonly number[];
    windowStart: string | null;
    params: Params;
  },
): boolean {
  if (cfg.title !== null || cfg.body !== null || cfg.color !== null || cfg.days.length > 0 || cfg.windowStart !== null) return true;
  return def.params.some((p) => cfg.params[p.name] !== undefined && cfg.params[p.name] !== p.default);
}
