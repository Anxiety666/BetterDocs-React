import { HEARTBEAT_INTERVAL_MS, ROBRUN_VERSION, recordBotStopped, recordHeartbeat, type Logger } from '@robrun/core';
import type { PrismaClient } from '@robrun/db';

/**
 * Signal de vie persistant (table `BotHeartbeat`, horloge de PostgreSQL). Un échec d'écriture n'arrête jamais le bot : il est
 * journalisé, et le site interprétera naturellement l'absence de signal comme un état « inconnu » (jamais « connecté »).
 */
export function startHeartbeat(p: { prisma: PrismaClient; logger: Logger; isConnected: () => boolean; startAfter?: Promise<unknown> }) {
  const startedAt = new Date();
  let stopped = false;

  const ready = p.startAfter ?? Promise.resolve();
  const beat = async (): Promise<void> => {
    await ready; // le dernier signal du démarrage précédent doit avoir été lu avant d'être écrasé
    if (stopped) return;
    try {
      await recordHeartbeat(p.prisma, { version: ROBRUN_VERSION, startedAt, gatewayConnected: p.isConnected() });
    } catch (error) {
      p.logger.warn('Signal de vie non enregistré (base injoignable ?) — le site affichera un état inconnu', { error });
    }
  };

  void beat();
  const timer = setInterval(() => void beat(), HEARTBEAT_INTERVAL_MS);
  timer.unref();

  return {
    beat,
    /** Arrêt volontaire : déclare tout de suite « déconnecté ». */
    stop: async (): Promise<void> => {
      stopped = true;
      clearInterval(timer);
      try {
        await recordBotStopped(p.prisma);
      } catch (error) {
        p.logger.warn('Arrêt non déclaré en base', { error });
      }
    },
  };
}
