/**
 * Départ collectif du clan (commande `/wipe planifier`). C'est de la PLANIFICATION : rien ici ne lance un Wipe, ne touche aux
 * finances, aux sessions de jeu ni aux rôles. Le véritable Wipe financier reste l'action distincte de `sessions/wipe.ts`.
 */
export const DEPARTURE_TITLE = 'Départ collectif — Wipe';
export const DEPARTURE_SERVER_MAX = 80;
export const DEPARTURE_MESSAGE_MAX = 400;
export const WIPE_REGIONS = ['EU', 'NA'] as const;
export type WipeRegion = (typeof WIPE_REGIONS)[number];
export const REGION_LABELS: Record<WipeRegion, string> = { EU: 'Europe', NA: 'Amérique du Nord' };
/** Délais de rappel proposés par défaut (minutes avant le départ ; 0 = au moment du départ). */
export const DEPARTURE_DEFAULT_OFFSETS = [1440, 180, 60, 15, 5, 0] as const;
export const SERVER_UNKNOWN_LABEL = 'À déterminer';
