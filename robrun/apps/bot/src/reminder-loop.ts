import { createBackoff } from '@robrun/core';
import { planAutoReminders, processReminderQueue, type AccessSettings, type DiscordClient, type Logger } from '@robrun/core';
import type { PrismaClient } from '@robrun/db';

/**
 * Rappels privés (phase 11) : une boucle non réentrante qui (1) met en file les rappels automatiques SI l'envoi automatique est
 * activé, (2) envoie les messages privés en attente, un par un et espacés. Chaque envoi revérifie le droit de l'acteur en direct.
 * Un échec n'arrête pas la boucle ; aucun message privé n'est envoyé hors de cette file.
 */
export function startReminderLoop(p: {
  prisma: PrismaClient;
  client: DiscordClient;
  guildId: string;
  ownerDiscordIds: readonly string[];
  access: AccessSettings;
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
      const env = {
        prisma: p.prisma,
        discord: p.client,
        guildId: p.guildId,
        ownerDiscordIds: p.ownerDiscordIds,
        access: p.access,
        siteUrl: p.siteUrl,
        now: () => new Date(),
        logger: p.logger,
      };
      const queued = await planAutoReminders(env);
      if (queued > 0) p.logger.info('Rappels automatiques mis en file', { queued });
      const sent = await processReminderQueue(env);
      if (sent > 0) p.logger.info('Rappels privés envoyés', { sent });
    } catch (error) {
      failed = true;
      p.logger.error('Cycle des rappels privés échoué', { error });
    } finally {
      backoff.record(failed);
      running = false;
    }
  };

  const schedule = () => {
    if (stopped) return;
    timer = setTimeout(() => void run().finally(schedule), backoff.delay((p.intervalSeconds ?? 60) * 1000));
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
