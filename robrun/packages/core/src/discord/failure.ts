import { DiscordApiError, DiscordUnavailableError } from './client';
import { explainDiscordRefusal } from '../discord-center/explain';

/**
 * Classement des échecs de lecture Discord (13.7.6) : on ne présente plus jamais un « Discord injoignable » générique.
 * Quatre familles : réseau, permissions insuffisantes, configuration incorrecte, indisponibilité temporaire.
 */
export type ChannelReadFailureKind = 'network' | 'permissions' | 'configuration' | 'temporary' | 'invalid_response' | 'unknown';

export interface ChannelReadFailure {
  kind: ChannelReadFailureKind;
  /** Libellé court de la famille. */
  label: string;
  status: number | null;
  discordCode: number | null;
  /** Appel concerné (« GET /guilds/123/channels »), sans secret. */
  route: string | null;
  /** Message technique de Discord ou du client (sans secret). */
  detail: string;
  what: string;
  why: string;
  how: string;
  retryable: boolean;
}

const LABELS: Record<ChannelReadFailureKind, string> = {
  network: 'Problème réseau',
  permissions: 'Permissions insuffisantes',
  configuration: 'Configuration incorrecte',
  temporary: 'Indisponibilité temporaire de Discord',
  invalid_response: 'Réponse Discord inattendue',
  unknown: 'Erreur inconnue',
};

export function describeDiscordFailure(error: unknown): ChannelReadFailure {
  if (error instanceof DiscordApiError) {
    const kind: ChannelReadFailureKind =
      error.status === 401 || error.status === 404 ? 'configuration' : error.status === 403 ? 'permissions' : 'unknown';
    const e = explainDiscordRefusal(error.status, error.discordCode);
    return {
      kind,
      label: LABELS[kind],
      status: error.status,
      discordCode: error.discordCode ?? null,
      route: error.route ?? null,
      detail: error.message.slice(0, 300),
      ...e,
      retryable: false,
    };
  }
  if (error instanceof DiscordUnavailableError) {
    const base = { status: error.status ?? null, discordCode: null, route: error.route ?? null, detail: error.message.slice(0, 300) };
    switch (error.reason) {
      case 'network':
        return {
          kind: 'network',
          label: LABELS.network,
          ...base,
          what: 'Le site n’arrive pas à joindre Discord.',
          why: 'Connexion coupée, délai dépassé ou site bloqué par un pare-feu / proxy : aucune réponse de Discord n’est arrivée.',
          how: 'Vérifiez la connexion sortante du serveur du site (accès à discord.com), puis réessayez.',
          retryable: true,
        };
      case 'rate_limit':
        return {
          kind: 'temporary',
          label: LABELS.temporary,
          ...base,
          what: 'Discord limite temporairement les appels (429).',
          why: 'Trop de lectures en peu de temps ; l’attente demandée dépasse celle que le site tolère.',
          how: 'Patientez une minute puis cliquez sur « Réessayer ».',
          retryable: true,
        };
      case 'server_error':
        return {
          kind: 'temporary',
          label: LABELS.temporary,
          ...base,
          what: `Discord rencontre un incident (HTTP ${error.status ?? '5xx'}).`,
          why: 'Panne ou maintenance côté Discord.',
          how: 'Réessayez dans quelques minutes (discordstatus.com).',
          retryable: true,
        };
      case 'invalid_response':
        return {
          kind: 'invalid_response',
          label: LABELS.invalid_response,
          ...base,
          what: 'Discord a répondu avec un contenu que le site ne sait pas lire.',
          why: error.message,
          how: 'Ouvrez le centre de diagnostic et transmettez le détail affiché (sans secret) ; la liste partielle n’est jamais présumée valide.',
          retryable: true,
        };
      case 'unknown':
      default:
        return {
          kind: 'invalid_response',
          label: LABELS.invalid_response,
          ...base,
          what: 'Une donnée renvoyée par Discord est inexploitable.',
          why: error.message,
          how: 'Réessayez ; si cela persiste, ouvrez le centre de diagnostic.',
          retryable: true,
        };
    }
  }
  return {
    kind: 'unknown',
    label: LABELS.unknown,
    status: null,
    discordCode: null,
    route: null,
    detail: error instanceof Error ? error.message.slice(0, 300) : 'erreur inconnue',
    what: 'Une erreur inattendue est survenue.',
    why: 'Cause non classée.',
    how: 'Réessayez puis ouvrez le centre de diagnostic.',
    retryable: true,
  };
}
