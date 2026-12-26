import { PERM } from '../announcements/discord-permissions';

/** Bits de permissions Discord utilisés par le DISCORD CONTROL CENTER (documentés par Discord ; valeurs décimales stables). */
export const DP = {
  ...PERM,
  KICK_MEMBERS: 1n << 1n,
  BAN_MEMBERS: 1n << 2n,
  VIEW_AUDIT_LOG: 1n << 7n,
  ADD_REACTIONS: 1n << 6n,
  MANAGE_MESSAGES: 1n << 13n,
  ATTACH_FILES: 1n << 15n,
  READ_MESSAGE_HISTORY: 1n << 16n,
  USE_EXTERNAL_EMOJIS: 1n << 18n,
  MANAGE_THREADS: 1n << 34n,
  MODERATE_MEMBERS: 1n << 40n,
  /** Épingler (séparé de « Gérer les messages » depuis janvier 2026). */
  PIN_MESSAGES: 1n << 51n,
  CREATE_POLLS: 1n << 49n,
  SEND_MESSAGES_IN_THREADS: 1n << 38n,
} as const;

export const has = (perms: bigint, bit: bigint): boolean => (perms & bit) === bit;
