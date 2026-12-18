import { createBackoff, progression, type DiscordClient, type Logger } from '@robrun/core';
import type { PrismaClient } from '@robrun/db';

/**
 * Envoi des notifications de progression (désactivées par défaut ; salon choisi par l'administrateur). La file est alimentée par le
 * site ; voir `core/progression/notify.ts` pour les garde-fous (confidentialité revérifiée à l'envoi, aucune mention, au plus une fois).
 * Non réentrante ; une panne Discord n'arrête jamais la boucle.
 */
export function startProgressionNoticeLoop(p: {
  prisma: PrismaClient;
  client: DiscordClient;
  siteUrl: string | null;
  logger: Logger;
  intervalSeconds?: number;
}) {
  let running = false;
  const backoff = createBackoff();
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;

  const run = async (): Promise<void> => {
    if (running || stopped) return;
    running = true;
    let failed = false;
    try {
      const { sent } = await progression.processProgressionNotices({
        prisma: p.prisma,
        discord: p.client,
        siteUrl: p.siteUrl,
        logger: p.logger,
      });
      if (sent > 0) p.logger.info('Notifications de progression envoyées', { sent });
    } catch (error) {
      failed = true;
      p.logger.error('Envoi des notifications de progression échoué', { error });
    } finally {
      backoff.record(failed);
      running = false;
    }
  };

  const schedule = () => {
    if (stopped) return;
    timer = setTimeout(() => void run().finally(schedule), backoff.delay((p.intervalSeconds ?? 30) * 1000));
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
