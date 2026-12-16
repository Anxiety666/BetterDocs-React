import { createBackoff } from '@robrun/core';
import { purgeIntel, refreshIntel, type Logger } from '@robrun/core';
import type { PrismaClient } from '@robrun/db';

/**
 * Renseignements sur le jeu (phase 10) : actualise le cache PARTAGÉ avec le site (joueurs Steam, actualités, liste des serveurs MetaForge)
 * et constate la fermeture du serveur du clan. Une passe par minute, non réentrante ; la fraîcheur (TTL), le quota de requêtes par fournisseur
 * et le recul après erreur sont gérés par le cache : la plupart des passes ne font AUCUN appel réseau. Une panne d'un fournisseur n'arrête rien.
 * Rien ici ne touche aux finances ni aux sessions : information seulement.
 */
export function startIntelLoop(p: { prisma: PrismaClient; logger: Logger; intervalSeconds?: number }) {
  let running = false;
  const backoff = createBackoff();
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let lastPurge = 0;

  const run = async (): Promise<void> => {
    if (running || stopped) return;
    running = true;
    let failed = false;
    try {
      const deps = { prisma: p.prisma, now: () => new Date() };
      await refreshIntel(deps, { maxServerFetches: 3 });
      if (Date.now() - lastPurge > 6 * 3_600_000) {
        lastPurge = Date.now();
        const purged = await purgeIntel(p.prisma, new Date());
        if (purged.samples + purged.servers + purged.cache > 0) p.logger.info('Renseignements purgés', purged);
      }
    } catch (error) {
      failed = true;
      p.logger.error('Cycle de renseignements échoué', { error });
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
