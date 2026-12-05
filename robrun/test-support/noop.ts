import type { Logger } from '@robrun/core';

/** Journal muet pour les tests. */
export const silentLogger: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

/** « Attente » instantanée pour les tests (aucun délai réel). */
export const noSleep = (): Promise<void> => Promise.resolve();
