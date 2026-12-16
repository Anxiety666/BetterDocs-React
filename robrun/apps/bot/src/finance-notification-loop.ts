import { createBackoff } from '@robrun/core';
import { processFinancialNotificationQueue, type DiscordClient, type Logger } from '@robrun/core';
import type { PrismaClient } from '@robrun/db';

/**
 * Envoi des notifications financières Discord : lit la file en base (alimentée par le site ET par les commandes Discord, dans la
 * transaction de l'opération) et publie les messages. Non réentrante ; un échec ou une panne Discord n'arrête jamais la boucle et
 * n'affecte jamais une opération déjà validée. Plusieurs instances du bot ne produisent pas de doublon (verrou en base + nonce).
 */
export function startFinanceNotificationLoop(p: {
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

  const run = async (): Promise<void> => {
    if (running || stopped) return;
    running = true;
    let failed = false;
    try {
      const { processed } = await processFinancialNotificationQueue({
        prisma: p.prisma,
        discord: p.client,
        guildId: p.guildId,
        siteUrl: p.siteUrl,
        now: () => new Date(),
        logger: p.logger,
      });
      if (processed > 0) p.logger.info('Notifications financières traitées', { processed });
    } catch (error) {
      failed = true;
      p.logger.error('Envoi des notifications financières échoué', { error });
    } finally {
      backoff.record(failed);
      running = false;
    }
  };

  const schedule = () => {
    if (stopped) return;
    timer = setTimeout(() => void run().finally(schedule), backoff.delay((p.intervalSeconds ?? 10) * 1000));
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
