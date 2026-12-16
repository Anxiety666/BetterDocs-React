import { createBackoff } from '@robrun/core';
import {
  processEventDiscordQueue,
  processEventNotices,
  processEventReminders,
  sweepPublishedEvents,
  type DiscordClient,
  type Logger,
} from '@robrun/core';
import type { PrismaClient } from '@robrun/db';

/**
 * Opérations du clan : publication/mise à jour des messages, avis de modification ou d'annulation, rappels.
 * Non réentrante ; un échec n'arrête jamais la boucle. Pas de doublon après un redémarrage ou une erreur réseau :
 * verrou + nonce en base, envoi « au plus une fois » (voir `events/discord.ts`).
 */
export function startEventLoop(p: {
  prisma: PrismaClient;
  client: DiscordClient;
  guildId: string;
  siteUrl: string | null;
  logger: Logger;
  intervalSeconds?: number;
}) {
  let running = false;
  const backoff = createBackoff();
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let lastSweep = 0;

  const run = async (): Promise<void> => {
    if (running || stopped) return;
    running = true;
    let failed = false;
    try {
      const env = { prisma: p.prisma, discord: p.client, guildId: p.guildId, siteUrl: p.siteUrl, now: () => new Date(), logger: p.logger };
      const queue = await processEventDiscordQueue(env);
      const notices = await processEventNotices(env);
      const reminders = await processEventReminders(env);
      if (Date.now() - lastSweep > 5 * 60_000) {
        lastSweep = Date.now();
        const { removed, closed } = await sweepPublishedEvents(env);
        if (removed > 0) p.logger.warn('Messages d’opérations retirés : le salon n’était plus réservé', { removed });
        if (closed > 0) p.logger.info('Opérations commencées : boutons fermés', { closed });
      }
      const total = queue.processed + notices.processed + reminders.processed;
      if (total > 0)
        p.logger.info('Opérations Discord synchronisées', {
          messages: queue.processed,
          avis: notices.processed,
          rappels: reminders.processed,
        });
    } catch (error) {
      failed = true;
      p.logger.error('Synchronisation des opérations Discord échouée', { error });
    } finally {
      backoff.record(failed);
      running = false;
    }
  };

  const schedule = () => {
    if (stopped) return;
    timer = setTimeout(() => void run().finally(schedule), backoff.delay((p.intervalSeconds ?? 15) * 1000));
    timer.unref();
  };
  schedule();
  return {
    trigger: run,
    stop: () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    },
  };
}
