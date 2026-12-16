import { createBackoff } from '@robrun/core';
import { processAnnouncementDiscordQueue, recheckPublishedPrivacy, type DiscordClient, type Logger } from '@robrun/core';
import type { PrismaClient } from '@robrun/db';

/**
 * Publication des annonces sur Discord : lit la file en base (créée par le site) et envoie / modifie / supprime les messages.
 * Non réentrante ; un échec n'arrête jamais la boucle (l'état d'erreur est consigné sur chaque annonce). Plusieurs instances du bot
 * ne produisent pas de doublon (verrou en base + nonce Discord).
 */
export function startAnnouncementSyncLoop(p: {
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
      const { processed } = await processAnnouncementDiscordQueue(env);
      // Balayage de confidentialité des annonces ciblées déjà publiées (toutes les 5 minutes).
      if (Date.now() - lastSweep > 5 * 60_000) {
        lastSweep = Date.now();
        const { removed } = await recheckPublishedPrivacy(env);
        if (removed > 0) p.logger.warn('Messages d’annonces retirés : le salon n’était plus réservé', { removed });
      }
      if (processed > 0) p.logger.info('Annonces Discord synchronisées', { processed });
    } catch (error) {
      failed = true;
      p.logger.error('Synchronisation des annonces Discord échouée', { error });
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
