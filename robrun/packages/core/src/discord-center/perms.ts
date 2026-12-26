import { PERM } from '../announcements/discord-permissions';

/** Bits de permissions Discord utilisés par le DISCORD CONTROL CENTER (documentés par Discord ; valeurs décimales stables). */
export const DP = {
  ...PERM,
  ADD_REACTIONS: 1n << 6n,
  MANAGE_MESSAGES: 1n << 13n,
  ATTACH_FILES: 1n << 15n,
  READ_MESSAGE_HISTORY: 1n << 16n,
  USE_EXTERNAL_EMOJIS: 1n << 18n,
  MANAGE_THREADS: 1n << 34n,
  SEND_MESSAGES_IN_THREADS: 1n << 38n,
} as const;

export const has = (perms: bigint, bit: bigint): boolean => (perms & bit) === bit;
