import { DiscordApiError, DiscordUnavailableError } from '../discord/client';
import type { AutomationError } from './constants';

/** Étape de l'envoi où l'appel à Discord a échoué (pour savoir QUOI a répondu 404, pas seulement qu'un 404 est arrivé). */
export type DiagStep = 'context' | 'adopt' | 'publish';

const STEP_LABELS: Record<DiagStep, string> = {
  context: 'lecture du serveur, des rôles et des salons',
  adopt: 'recherche d’un message déjà publié',
  publish: 'publication du message',
};

/** Codes d'erreur Discord documentés (JSON `code`), utiles pour distinguer un salon, un serveur ou un membre introuvable. */
const DISCORD_CODES: Record<number, string> = {
  10003: 'salon inconnu',
  10004: 'serveur inconnu',
  10007: 'membre inconnu',
  10008: 'message inconnu',
  10013: 'utilisateur inconnu',
  50001: 'accès manquant',
  50013: 'permissions manquantes',
  50035: 'corps de requête invalide',
};

export interface DiscordFailure {
  code: AutomationError;
  /** Cause précise, lisible et SANS secret : étape, appel, statut HTTP, code et texte renvoyés par Discord. */
  detail: string;
  /** Champs structurés pour les journaux (aucun jeton, aucun corps de requête). */
  log: Record<string, string | number | null>;
}

/** Texte renvoyé par Discord : caractères de contrôle remplacés, longueur bornée. */
const isUnsafeChar = (c: number) =>
  c < 32 || (c >= 127 && c <= 159) || (c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069) || c === 0x200e || c === 0x200f;
const clean = (text: string, max = 140) =>
  Array.from(text, (ch) => (isUnsafeChar(ch.charCodeAt(0)) ? ' ' : ch))
    .join('')
    .trim()
    .slice(0, max);

/**
 * Classe une erreur Discord. Un 404 n'est plus toujours « salon introuvable » : le code JSON de Discord dit ce qui manque
 * (salon 10003, serveur 10004…). Un 404 SANS code Discord ne vient pas de l'API Discord (adresse de l'API incorrecte,
 * proxy…) et est signalé comme tel.
 */
export function classifyDiscordFailure(error: unknown, step: DiagStep): DiscordFailure | null {
  if (error instanceof DiscordUnavailableError) {
    return {
      code: 'discord_unavailable',
      detail: `Étape « ${STEP_LABELS[step]} » : Discord injoignable ou réponse inexploitable (${clean(error.message)}).`,
      log: { step, kind: 'unavailable', apiMessage: clean(error.message) },
    };
  }
  if (!(error instanceof DiscordApiError)) return null;
  const route = error.route ?? 'appel Discord';
  const named = error.discordCode === undefined ? null : (DISCORD_CODES[error.discordCode] ?? null);
  let code: AutomationError;
  if (error.status === 401 || error.status === 403) code = 'missing_permissions';
  else if (error.status === 404) {
    if (error.discordCode === 10003) code = 'channel_not_found';
    else if (error.discordCode === 10004) code = 'guild_not_found';
    else code = 'discord_not_found';
  } else code = 'rejected';
  const source =
    error.status === 404 && error.discordCode === undefined
      ? ' Réponse 404 SANS code Discord : elle ne vient probablement pas de l’API Discord (adresse DISCORD_API_BASE_URL, proxy).'
      : '';
  const fields = clean(error.details.join(' ; '), 400);
  const detail =
    `Étape « ${STEP_LABELS[step]} » : ${route} → HTTP ${error.status}` +
    (error.discordCode === undefined ? '' : `, code Discord ${error.discordCode}${named ? ` (${named})` : ''}`) +
    (error.message ? `, « ${clean(error.message)} »` : '') +
    (fields ? ` — champs refusés : ${fields}` : '') +
    `.${source}`;
  return {
    code,
    detail,
    log: {
      step,
      route,
      status: error.status,
      // `code` serait masqué par le journal : clé volontairement différente.
      apiError: error.discordCode ?? null,
      apiMessage: clean(error.message),
      ...(fields ? { apiDetails: fields } : {}),
    },
  };
}
