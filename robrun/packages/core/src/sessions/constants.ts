/** Limites et textes du système de sessions de jeu / Wipe (Phase 8.0). */
export const WIPE_CONFIRMATION_WORD = 'WIPE';
/** Une demande de Wipe non validée par un second administrateur expire (le lendemain suffit : c'est un acte exceptionnel). */
export const WIPE_REQUEST_TTL_MS = 24 * 60 * 60_000;
export const SESSION_NAME_MAX = 80;
export const SERVER_NAME_MAX = 80;
export const SERVER_ID_MAX = 64;
export const WIPE_REASON_MIN = 10;
export const WIPE_REASON_MAX = 500;
export const MAX_COMPARED_SESSIONS = 6;
