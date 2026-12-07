/** Constantes RGPD partagées (site + bot). Durées proposées validées par l'éditeur ; les purges restent DÉSACTIVÉES tant qu'elles ne sont pas activées. */
export const PRIVACY_REQUEST_TYPES = ['ACCESS', 'RECTIFICATION', 'ERASURE', 'RESTRICTION', 'OBJECTION', 'PORTABILITY'] as const;
export type PrivacyRequestTypeName = (typeof PRIVACY_REQUEST_TYPES)[number];

export const PRIVACY_REQUEST_STATUSES = ['RECEIVED', 'IN_PROGRESS', 'APPROVED', 'COMPLETED', 'REJECTED', 'CANCELLED'] as const;
export type PrivacyRequestStatusName = (typeof PRIVACY_REQUEST_STATUSES)[number];

export const REQUEST_TYPE_LABELS: Record<PrivacyRequestTypeName, string> = {
  ACCESS: 'Accès à mes données',
  RECTIFICATION: 'Rectification',
  ERASURE: 'Effacement',
  RESTRICTION: 'Limitation du traitement',
  OBJECTION: 'Opposition',
  PORTABILITY: 'Portabilité',
};

export const REQUEST_STATUS_LABELS: Record<PrivacyRequestStatusName, string> = {
  RECEIVED: 'Reçue',
  IN_PROGRESS: 'En cours de traitement',
  APPROVED: "Validée, en attente d'exécution",
  COMPLETED: 'Terminée',
  REJECTED: 'Refusée',
  CANCELLED: 'Annulée',
};

export const OPEN_STATUSES: readonly PrivacyRequestStatusName[] = ['RECEIVED', 'IN_PROGRESS', 'APPROVED'];

/** Échéance légale de réponse : un mois (art. 12.3 RGPD), comptée ici en 30 jours. */
export const LEGAL_DEADLINE_DAYS = 30;
/** Après ce délai, une seule validation justifiée suffit : la double validation ne doit jamais faire manquer l'échéance légale. */
export const SINGLE_APPROVAL_AFTER_DAYS = 20;
export const MESSAGE_MAX = 1000;
export const NOTE_MAX = 1000;
export const PSEUDONYM_RE = /^anon_[0-9a-f]{32}$/;

export const PURGE_KINDS = ['ip', 'auth', 'audit', 'announcements', 'former_members'] as const;
export type PurgeKind = (typeof PURGE_KINDS)[number];

export const PURGE_LABELS: Record<PurgeKind, string> = {
  ip: 'Adresses IP du journal (6 mois)',
  auth: 'Événements de connexion (12 mois)',
  audit: "Journal d'audit administratif (12 mois)",
  announcements: 'Annonces archivées (24 mois)',
  former_members: 'Anciens membres (90 jours après leur départ)',
};

export const DEFAULT_RETENTION = {
  ipRetentionDays: 180,
  authRetentionDays: 365,
  auditRetentionDays: 365,
  announcementRetentionDays: 730,
  formerMemberRetentionDays: 90,
  coolingOffDays: 14,
} as const;
