export const CHANNEL_KINDS = ['ADDITIONS', 'WITHDRAWALS'] as const;
export type ChannelKind = (typeof CHANNEL_KINDS)[number];
export const CHANNEL_LABELS: Record<ChannelKind, string> = { ADDITIONS: 'Ajouts', WITHDRAWALS: 'Retraits' };

export const SOURCE_TYPES = ['CONTRIBUTION', 'TREASURY'] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];
export const EVENT_KINDS = ['CREATED', 'CORRECTED', 'CANCELLED'] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export const NOTIFICATION_STATUSES = ['PENDING', 'SENT', 'FAILED', 'SKIPPED'] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];

/** Codes d'erreur stables (jamais un message brut de Discord). */
export const NOTIFICATION_ERRORS = [
  'channel_not_found',
  'missing_permissions',
  'audience_not_allowed',
  'discord_unavailable',
  'rejected',
  'disabled',
  'source_missing',
  'unknown',
] as const;
export type NotificationError = (typeof NOTIFICATION_ERRORS)[number];

export const ERROR_LABELS: Record<NotificationError, string> = {
  channel_not_found: 'Salon introuvable (supprimé ou invisible pour le bot)',
  missing_permissions: 'Le bot n’a pas les droits nécessaires dans ce salon',
  audience_not_allowed: 'Salon visible par des membres non autorisés à consulter les finances',
  discord_unavailable: 'Discord injoignable',
  rejected: 'Message refusé par Discord',
  disabled: 'Publication désactivée au moment de l’envoi',
  source_missing: 'Opération introuvable',
  unknown: 'Erreur inattendue',
};

export const NOTIFICATION_PAGE_SIZE = 25;
