import { LEVEL_EMBLEM_BY_BAND, TROPHY_ICON_BY_RARITY, levelEmblemId } from '@robrun/core/src/progression/curve';
import { IDENTITY_ICON_IDS } from '@robrun/core/src/identity/catalog';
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
  home: 'univers-qg',
  wiki: 'univers-encyclopedie',
  strategy: 'univers-strategy',
  academy: 'univers-academy',
  intel: 'univers-intelligence',
  live: 'univers-live',
  command: 'univers-command-center',
  clan: 'univers-banque',
  progress: 'univers-progression',
  admin: null,
};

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
  UNCOMMON: 'titre-commun',
  RARE: 'titre-rare',
  EPIC: 'titre-rare',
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

/** Notifications (cloche) ; les rappels et départs sont étudiés dans les lots B et C (non générés). */
export const NOTIF_ICON = { bell: 'notif-cloche' } as const;

/** Coupe des saisons (classement à part), distincte des trophées par rareté. */
export const SEASON_ICON = 'trophee-saison';

/** Récompenses et objets de collection (caisse de ravitaillement ajoutée en 13.6.1). */
export const REWARD_ICON = {
  crate: 'recompense-caisse',
  chest: 'recompense-coffre',
  key: 'recompense-cle',
  token: 'recompense-jeton',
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
    ...Object.values(PROFILE_FRAME_ICON),
    ...Object.values(ACADEMY_ICON),
    ...Object.values(CLAN_ICON),
    BOT_ICON,
    ...IDENTITY_ICON_IDS,
  ];
}
