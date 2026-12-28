import {
  LEVEL_EMBLEM_BY_BAND,
  TROPHY_ICON_BY_RARITY,
  levelCrestId,
  levelEmblemId,
  levelMilestoneId,
} from '@robrun/core/src/progression/curve';
import { IDENTITY_ICON_IDS } from '@robrun/core/src/identity/catalog';
import { SQUAD_BANNER_KEYS } from '@robrun/core/src/command/squad-banners';
import type { UniverseId } from './universe';

/**
 * Catalogue graphique CENTRALISÉ des icônes premium (phase 13.4.2) : identifiant d'icône par usage. Aucune duplication ailleurs :
 * toute interface demande son icône ici, puis passe par `GameIcon` (qui ne rend rien tant que l'identifiant n'est pas au manifeste).
 * Les identifiants sont ceux de `docs/ressources/premium-13-4-2-catalogue.json` (un test vérifie la correspondance).
 * Ces icônes sont des illustrations ORIGINALES générées par IA : jamais des images du jeu ROB RUN.
 */
export type Rarity = 'COMMON' | 'UNCOMMON' | 'RARE' | 'EPIC' | 'LEGENDARY';

/** Icône d'univers (en-tête de page, cartes de l'accueil). `null` = aucune (administration : surface sobre). */
export const UNIVERSE_ICON: Record<UniverseId, string | null> = {
  home: 'emb-quartier-general',
  wiki: 'emb-encyclopedie',
  strategy: 'emb-strategy',
  academy: 'emb-academy',
  intel: 'emb-intelligence',
  live: 'emb-live',
  command: 'emb-command',
  clan: 'univers-banque',
  progress: 'emb-progression',
  discord: 'emb-discord-centre',
  admin: null,
};

/** SMART AUTOPILOT (13.7.7) : emblème, niveaux d'autonomie, étapes d'installation, états. Illustrations originales, jamais des images du jeu. */
export const AUTOPILOT_ICON = {
  emblem: 'emb-autopilot',
  MONITOR: 'autopilot-surveillance',
  ASSIST: 'autopilot-assistance',
  CONTROLLED: 'autopilot-autonomie',
  analyse: 'autopilot-etape-analyse',
  plan: 'autopilot-etape-plan',
  creation: 'autopilot-etape-creation',
  activation: 'autopilot-etape-activation',
  verification: 'autopilot-etape-verification',
  sync: 'autopilot-etat-sync',
  repair: 'autopilot-etat-reparation',
  emergency: 'autopilot-etat-arret-urgence',
  success: 'autopilot-etat-reussite',
  error: 'autopilot-etat-erreur',
  simulation: 'autopilot-etat-simulation',
} as const;

/** SERVER MANAGER (13.7.5) : emblème par zone, icône par type de ticket, états de sauvegarde. Illustrations originales. */
export const MANAGER_ICON: Record<string, string> = {
  serveur: 'emb-serveur',
  tickets: 'emb-tickets',
  recrutement: 'emb-recrutement',
  accueil: 'emb-accueil',
  vocal: 'emb-vocal',
  stats: 'emb-statistiques',
  sauvegardes: 'emb-sauvegardes',
};
export const TICKET_KIND_ICON: Record<string, string> = {
  SUPPORT: 'ticket-assistance',
  RECRUITMENT: 'ticket-recrutement',
  REPORT: 'ticket-signalement',
  ADMIN: 'ticket-administratif',
  FINANCE: 'ticket-finance',
  CUSTOM: 'ticket-assistance',
};
/** Icônes de salon par type (arbre des salons, surcharges) et de rôle (hiérarchie, comparaison, attribution). */
export const CHANNEL_KIND_ICON: Record<string, string> = {
  category: 'salons-categorie',
  text: 'salons-texte',
  voice: 'salons-vocal',
  forum: 'salons-forum',
  override: 'salons-surcharge',
};
export const ROLE_ACTION_ICON = {
  hierarchie: 'roles-hierarchie',
  comparaison: 'roles-comparaison',
  attribution: 'roles-attribution',
} as const;
/** Statut d'une candidature et d'un ticket (remplace les pastilles de texte seul). */
export const APPLICATION_STATUS_ICON: Record<string, string> = {
  NEW: 'recrutement-nouvelle',
  HOLD: 'recrutement-attente',
  ACCEPTED: 'recrutement-acceptee',
  REFUSED: 'recrutement-refusee',
};
export const TICKET_STATUS_ICON: Record<string, string> = {
  OPEN: 'ticket-ouvert',
  IN_PROGRESS: 'ticket-encours',
  WAITING: 'ticket-encours',
  CLOSED: 'ticket-clos',
};
/** Commandes du propriétaire d'un salon vocal temporaire (affichées dans l'aide du panneau vocal). */
export const VOICE_ACTION_ICON = { verrou: 'vocal-verrou', limite: 'vocal-limite', transfert: 'vocal-transfert' } as const;
/** Médailles de la communauté : cartes de statistiques AGRÉGÉES du SERVER MANAGER (jamais par membre ; batisseur non placée, voir docs/ETUDE-MEDAILLES-COMMUNAUTAIRES-13-7-5.md). */
export const COMMUNITY_MEDAL_ICON = {
  arrivees: 'medaille-arrivees',
  fidelite: 'medaille-fidelite',
  entraide: 'medaille-entraide',
  parole: 'medaille-parole',
  vocal: 'medaille-vocal',
  batisseur: 'medaille-batisseur',
} as const;
export const MANAGER_STATE_ICON = {
  restauration: 'etat-restauration',
  diff: 'etat-diff',
  importRefuse: 'etat-import-refuse',
  simulation: 'etat-simulation',
  sauvegardeOk: 'etat-sauvegarde-ok',
  ecrituresOff: 'etat-ecritures-off',
} as const;

/** Médaille d'un accomplissement : la matière monte avec la rareté (acier, bronze, argent, or, légendaire). */
export const MEDAL_ICON: Record<Rarity, string> = {
  COMMON: 'medaille-commune',
  UNCOMMON: 'medaille-peu-commune',
  RARE: 'medaille-rare',
  EPIC: 'medaille-epique',
  LEGENDARY: 'medaille-legendaire',
};

/** Plaque d'un titre (3 matières : les raretés intermédiaires partagent la plaque la plus proche). */
export const TITLE_ICON: Record<Rarity, string> = {
  COMMON: 'titre-commun',
  UNCOMMON: 'titre-peu-commune',
  RARE: 'titre-rare',
  EPIC: 'titre-epique',
  LEGENDARY: 'titre-legendaire',
};

/**
 * Écusson d'un palier de niveau. Le moteur compte 9 paliers (Recrue … Mythe, `LEVEL_BANDS` du cœur) : ils partagent 5 écussons
 * (acier, bronze, argent, or, légendaire), le dernier palier étant le seul à porter le rendu légendaire. Cosmétique pur.
 */
export { LEVEL_EMBLEM_BY_BAND };
export const LEVEL_EMBLEM_LABEL: Record<string, string> = {
  'niveau-1': 'Acier',
  'niveau-2': 'Bronze',
  'niveau-3': 'Argent',
  'niveau-4': 'Or',
  'niveau-5': 'Légendaire',
};
export const levelIcon = levelEmblemId;
/** 13.7 : écusson (tous les 5 niveaux) et jalon monumental (25/50/75/100) des 100 niveaux. */
export { levelCrestId, levelMilestoneId };

/** Coupe de la vitrine / des saisons selon la rareté. */
export const TROPHY_ICON: Record<Rarity, string> = TROPHY_ICON_BY_RARITY;

/** Défis périodiques. */
export const CHALLENGE_ICON = { DAILY: 'defi-quotidien', WEEKLY: 'defi-hebdo', SEASON: 'defi-saison' } as const;

/** Sections du COMMAND CENTER. */
export const COMMAND_ICON = { operations: 'cc-operations', squads: 'cc-escouades', missions: 'cc-missions', wipe: 'cc-wipe' } as const;

/** États vides : coffre vide (défaut), jumelles (recherche sans résultat), radio (hors ligne). */
export const EMPTY_ICON = { search: 'vide-recherche', chest: 'vide-coffre', offline: 'vide-hors-ligne' } as const;

/** Pages d'erreur : verrou (403), boussole brisée (404), groupe électrogène (500 / indisponibilité). */
export const ERROR_ICON = { forbidden: 'erreur-verrou', notFound: 'erreur-introuvable', server: 'erreur-serveur' } as const;

/** Notifications : cloche, rappel d'opération (horloge), départ collectif (fusée éclairante). */
export const NOTIF_ICON = { bell: 'notif-cloche', reminder: 'notif-rappel', departure: 'notif-depart' } as const;

/** Phase 13.6.1 (lots B à E) : identité, mode En partie, missions, escouades, cadres de niveau, grades, saisons et événements. */
export const IDENTITY_TAB_ICON = {
  apparence: 'identite-atelier',
  collection: 'identite-collection',
  export: 'identite-carte',
  preferences: 'identite-raccourcis',
} as const;
export const POCKET_ICON = { timer: 'pocket-minuteur', notes: 'pocket-aide-memoire', install: 'pocket-installer' } as const;
/** Icône d'une opération selon le modèle choisi à la création ; absent = pas d'icône (modèles sans illustration). */
export const OPERATION_KIND_ICON: Record<string, string> = {
  heist: 'mission-combat',
  gathering: 'mission-butin',
  base: 'mission-construction',
  transport: 'mission-escorte',
  exploration: 'mission-reconnaissance',
  wipe_prep: 'mission-logistique',
};
export const SQUAD_ICON = 'banniere-escouade';

/**
 * Catalogue complémentaire 13.6.1 (crédits Quest) : bannières d'escouade, trophées de vitrine, sceaux et caisses de saison,
 * distinctions et cadres de profil. Illustrations ORIGINALES générées par IA, jamais des images du jeu.
 */
export const SQUAD_BANNER_ICONS: readonly string[] = SQUAD_BANNER_KEYS;

/** Trophée illustré par ligne de trophées (clé du moteur) ; les autres lignes gardent la coupe par rareté. */
export const TROPHY_HERO_ICON: Record<string, string> = {
  anciennete: 'trophee-anciennete',
  regulier: 'trophee-regulier',
  presence: 'trophee-presence',
  bienfaiteur: 'trophee-bienfaiteur',
  ascension: 'trophee-ascension',
  etudiant: 'trophee-etudiant',
  erudit: 'trophee-erudit',
  'secret-bibliothecaire': 'trophee-bibliothecaire',
  // 13.7 : lignes qui n'avaient que la coupe par rareté.
  diplome: 'trophee-commandement',
  'esprit-equipe': 'trophee-entraide',
  'depart-groupe': 'trophee-logistique',
  'sans-faute': 'trophee-precision',
  'releve-defis': 'trophee-endurance',
  contributeur: 'trophee-butin',
  'secret-semaine-de-feu': 'trophee-combat',
  'secret-demarrage': 'trophee-discretion',
};
export function trophyHeroIcon(trophyKey: string): string | null {
  return TROPHY_HERO_ICON[trophyKey] ?? null;
}

/** Distinction (médaille de catégorie) : une par catégorie de trophées + secrète + défis. */
export const DISTINCTION_BY_CATEGORY: Record<string, string> = {
  Ancienneté: 'distinction-anciennete',
  Participation: 'distinction-regularite',
  Opérations: 'distinction-operations',
  Finances: 'distinction-contribution',
  Contributions: 'distinction-contribution',
  Académie: 'distinction-academie',
  Connaissances: 'distinction-savoir',
  Coopération: 'distinction-cooperation',
  'Objectifs collectifs': 'distinction-clan',
  'Événements spéciaux': 'distinction-saisons',
  'Progression personnelle': 'distinction-progression',
};
export const DISTINCTION_SECRET_ICON = 'distinction-secrete';
export const DISTINCTION_CHALLENGE_ICON = 'distinction-defis';
export function distinctionIcon(category: string, secret = false): string {
  if (secret) return DISTINCTION_SECRET_ICON;
  return DISTINCTION_BY_CATEGORY[category] ?? 'distinction-progression';
}

/** Thème de saison déduit du mois de début (heure UTC) : hiver déc.-févr., printemps mars-mai, été juin-août, automne sept.-nov. */
export type SeasonTheme = 'hiver' | 'printemps' | 'ete' | 'automne';
export function seasonTheme(startsAt: Date): SeasonTheme {
  const m = startsAt.getUTCMonth();
  return m === 11 || m <= 1 ? 'hiver' : m <= 4 ? 'printemps' : m <= 7 ? 'ete' : 'automne';
}
export const SEASON_SEAL_ICON: Record<SeasonTheme, string> = {
  hiver: 'sceau-hiver',
  printemps: 'sceau-printemps',
  ete: 'sceau-ete',
  automne: 'sceau-automne',
};
/** 13.7 — sceau métal de saison et décor (scène) par thème. */
export const SEASON_EMBLEM_ICON: Record<SeasonTheme, string> = {
  hiver: 'saison-hiver-sceau',
  printemps: 'saison-printemps-sceau',
  ete: 'saison-ete-sceau',
  automne: 'saison-automne-sceau',
};
export const SEASON_SCENE: Record<SeasonTheme, string> = {
  hiver: 'saison-hiver-fond',
  printemps: 'saison-printemps-fond',
  ete: 'saison-ete-fond',
  automne: 'saison-automne-fond',
};
export const SEASON_CRATE_ICON: Record<SeasonTheme, string> = {
  hiver: 'caisse-hiver',
  printemps: 'caisse-printemps',
  ete: 'caisse-ete',
  automne: 'caisse-automne',
};
export const SEASON_THEME_LABEL: Record<SeasonTheme, string> = { hiver: 'Hiver', printemps: 'Printemps', ete: 'Été', automne: 'Automne' };

/** Cadres de profil illustrés (anneaux détourés : le trou central reste transparent, l'avatar se place dedans). */
export const RING_FRAME_IDS = [
  'cadre-ronce',
  'cadre-forge',
  'cadre-cartographe',
  'cadre-sentinelle',
  'cadre-givre',
  'cadre-laurier',
  'cadre-phare',
  'cadre-aube',
] as const;
export const SEASON_EXTRA_ICON = { seal: 'saison-sceau', reward: 'saison-recompense', event: 'defi-evenement' } as const;
export const GOAL_REACHED_ICON = 'objectif-collectif-atteint';
/** Cadres de niveau (centre vide : le numéro est écrit en code) : acier 1-29, bronze 30-59, or 60-89, mythe 90-100. */
export const LEVEL_RING_ICON = ['anneau-niveau-acier', 'anneau-niveau-bronze', 'anneau-niveau-or', 'anneau-niveau-mythe'] as const;
export function levelRingIcon(level: number): string {
  return LEVEL_RING_ICON[level >= 90 ? 3 : level >= 60 ? 2 : level >= 30 ? 1 : 0];
}
/** Grades cosmétiques : Éclaireur 10-19, Tacticien 40-49, Champion 60-74, Légende 75-89 (aucun grade hors de ces plages). */
export const GRADE_ICON = {
  eclaireur: 'grade-eclaireur',
  tacticien: 'grade-tacticien',
  champion: 'grade-champion',
  legende: 'grade-legende',
} as const;
export function gradeIcon(level: number): string | null {
  return level >= 75 && level <= 89
    ? GRADE_ICON.legende
    : level >= 60 && level <= 74
      ? GRADE_ICON.champion
      : level >= 40 && level <= 49
        ? GRADE_ICON.tacticien
        : level >= 10 && level <= 19
          ? GRADE_ICON.eclaireur
          : null;
}

/**
 * 13.7 — grades complémentaires : les paliers sans grade en 13.6.1 reçoivent le leur (Combattant 20-29 sentinelle, Vétéran 30-39 avant-garde
 * puis stratège, Maître 50-59, Mythe 90-99 sommet, niveau 100 fondateur). Les plages historiques de `gradeIcon` ne changent pas.
 */
export function levelGradeIcon(level: number): string | null {
  const old = gradeIcon(level);
  if (old) return old;
  if (level >= 100) return 'grade-fondateur';
  if (level >= 90) return 'grade-sommet';
  if (level >= 50 && level <= 59) return 'grade-maitre';
  if (level >= 35 && level <= 39) return 'grade-strategiste';
  if (level >= 30 && level <= 34) return 'grade-vanguard';
  if (level >= 20 && level <= 29) return 'grade-sentinelle';
  return null;
}

/** Coupe des saisons (classement à part), distincte des trophées par rareté. */
export const SEASON_ICON = 'trophee-saison';

/** Récompenses et objets de collection (caisse de ravitaillement ajoutée en 13.6.1). */
export const REWARD_ICON = {
  crate: 'recompense-caisse',
  chest: 'recompense-coffre',
  key: 'recompense-cle',
  token: 'recompense-jeton',
  secret: 'recompense-secrete',
} as const;

/** Vitrine du profil : cadre standard, cadre légendaire. */
/** Spécialités du profil de joueur (13.7.2) : famille d'activité → médaillon. */
export const SPECIALTY_ICON = {
  operations: 'specialite-operations',
  academie: 'specialite-academie',
  quiz: 'specialite-quiz',
  departs: 'specialite-departs',
} as const;
/** Médaillon d'une spécialité d'après son libellé (repli : aucun). */
export function specialtyIcon(label: string): string | null {
  if (label === 'Opérations') return SPECIALTY_ICON.operations;
  if (label === 'Académie') return SPECIALTY_ICON.academie;
  if (label.startsWith('Quiz')) return SPECIALTY_ICON.quiz;
  if (label.startsWith('Départs')) return SPECIALTY_ICON.departs;
  return null;
}
/** Écrans de célébration (13.7.2). */
export const CELEBRATION_ICON = {
  level: 'celebration-niveau',
  trophy: 'celebration-trophee',
  season: 'celebration-saison',
  goal: 'celebration-objectif',
  unlock: 'celebration-deblocage',
} as const;

/** Vitrine du profil : cadre standard, cadre légendaire. */
export const PROFILE_FRAME_ICON = { standard: 'profil-cadre-vitrine', legendary: 'profil-cadre-legendaire' } as const;

/** ACADEMY et clan : diplôme, podium, cible, objectifs et séries. */
export const ACADEMY_ICON = { diploma: 'academie-diplome', podium: 'academie-podium', target: 'academie-cible' } as const;
export const CLAN_ICON = { loot: 'clan-sac-butin', goal: 'clan-objectif', streak: 'clan-serie' } as const;

/** Emblème d'El Zobbot (vignette d'embed Discord, jamais un logo : la marque reste celle du site). */
export const BOT_ICON = 'bot-embleme';

/** Tous les identifiants référencés par le code (contrôlés contre le catalogue). */
export function referencedIconIds(): string[] {
  return [
    ...Object.values(UNIVERSE_ICON).filter((x): x is string => Boolean(x)),
    ...Object.values(MEDAL_ICON),
    ...Object.values(TITLE_ICON),
    ...LEVEL_EMBLEM_BY_BAND,
    ...Object.values(TROPHY_ICON),
    ...Object.values(CHALLENGE_ICON),
    ...Object.values(COMMAND_ICON),
    ...Object.values(EMPTY_ICON),
    ...Object.values(ERROR_ICON),
    ...Object.values(NOTIF_ICON),
    SEASON_ICON,
    ...Object.values(REWARD_ICON),
    ...Object.values(SPECIALTY_ICON),
    ...Object.values(CELEBRATION_ICON),
    ...Object.values(PROFILE_FRAME_ICON),
    ...Object.values(ACADEMY_ICON),
    ...Object.values(CLAN_ICON),
    BOT_ICON,
    ...IDENTITY_ICON_IDS,
    ...Object.values(IDENTITY_TAB_ICON),
    ...Object.values(POCKET_ICON),
    ...Object.values(OPERATION_KIND_ICON),
    SQUAD_ICON,
    ...SQUAD_BANNER_ICONS,
    ...Object.values(TROPHY_HERO_ICON),
    ...Object.values(DISTINCTION_BY_CATEGORY),
    DISTINCTION_SECRET_ICON,
    DISTINCTION_CHALLENGE_ICON,
    ...Object.values(SEASON_SEAL_ICON),
    ...Object.values(SEASON_CRATE_ICON),
    ...RING_FRAME_IDS,
    ...Object.values(SEASON_EXTRA_ICON),
    GOAL_REACHED_ICON,
    ...LEVEL_RING_ICON,
    ...Object.values(GRADE_ICON),
    ...Object.values(MANAGER_ICON),
    ...Object.values(AUTOPILOT_ICON),
    ...Object.values(TICKET_KIND_ICON),
    ...Object.values(MANAGER_STATE_ICON),
    ...Object.values(CHANNEL_KIND_ICON),
    ...Object.values(ROLE_ACTION_ICON),
    ...Object.values(APPLICATION_STATUS_ICON),
    ...new Set(Object.values(TICKET_STATUS_ICON)),
    ...Object.values(VOICE_ACTION_ICON),
    ...Object.values(COMMUNITY_MEDAL_ICON),
  ];
}

/** 13.7 — icône de cloche par catégorie du centre de notifications (illustrations originales). */
export const NOTIFICATION_CATEGORY_ICON = {
  SYSTEM: 'notif-alerte',
  EVENTS: 'notif-operation',
  PROGRESSION: 'notif-niveau',
  REMINDERS: 'notif-rappel',
  AUTOMATION: 'notif-rapport',
  ANNOUNCEMENTS: 'notif-annonce',
} as const;

/** 13.7 — scène (bandeau) par sous-catégorie d'objets de l'encyclopédie ; absente = aucun bandeau. */
export const CATEGORY_SCENE: Record<string, string> = {
  weapons: 'cat-armes',
  'ammo-grenades': 'cat-munitions',
  'armor-bags': 'cat-protections',
  medicine: 'cat-medical',
  'keys-tools': 'cat-cles-outils',
  drugs: 'cat-consommables',
  valuables: 'cat-collection',
  vehicles: 'cat-vehicules',
  'car-upgrades': 'cat-pieces-vehicule',
  base: 'cat-construction',
};
/** Scènes de catégorie sans sous-catégorie du catalogue actuel : ressources, sacs, vêtements (réservées aux types correspondants). */
export const TYPE_SCENE: Record<string, string> = { RESOURCE: 'cat-ressources', BAG: 'cat-sacs', CLOTHING: 'cat-vetements' };

/** 13.7 — icône d'un style de message d'automatisation (modèles recommandés). */
export const MESSAGE_STYLE_ICON: Record<string, string> = {
  professional: 'modele-rapport',
  detailed: 'modele-tactique',
  concise: 'modele-minimal',
  urgent: 'notif-alerte',
  community: 'modele-festif',
};
/** 13.7 — icônes SMART AUTOMATION de l'éditeur : déclencheurs, destinations et outils du catalogue contrôlé. */
export const AUTOMATION_RULE_ICON = { event: 'regle-declencheur', schedule: 'regle-planifiee', channel: 'salon-cible' } as const;
