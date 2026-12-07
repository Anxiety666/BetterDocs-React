import { runPrivacyPurges, type Logger } from '@robrun/core';
import type { PrismaClient } from '@robrun/db';

/**
 * Purges RGPD planifiées. Chaque catégorie est un no-op tant que son indicateur est désactivé en base (défaut) ;
 * les durées et l'autorisation sont relues et vérifiées par la base elle-même. Non réentrante ; un échec n'arrête jamais la boucle.
 */
export function startPrivacyPurgeLoop(p: { prisma: PrismaClient; logger: Logger; intervalMinutes?: number }) {
  let running = false;
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;

  const run = async (): Promise<void> => {
    if (running || stopped) return;
    running = true;
    try {
      const results = await runPrivacyPurges(p.prisma, (error) => p.logger.error('Purge RGPD échouée', { error }));
      p.logger.info('Purges RGPD exécutées', { results });
    } catch (error) {
      p.logger.error('Boucle de purge RGPD échouée', { error });
    } finally {
      running = false;
    }
  };

  const schedule = () => {
    if (stopped) return;
    timer = setTimeout(() => void run().finally(schedule), (p.intervalMinutes ?? 60) * 60_000);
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
