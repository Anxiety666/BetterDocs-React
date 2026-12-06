import { reconcileGuild, recordSyncResult, sanitizeErrorMessage, type DiscordClient, type Logger } from '@robrun/core';
import type { PrismaClient } from '@robrun/db';

/** Réconciliation de secours, périodique et non réentrante (un seul passage à la fois). */
export function startReconcileLoop(p: {
  prisma: PrismaClient;
  client: DiscordClient;
  guildId: string;
  intervalMinutes: number;
  logger: Logger;
  /** Valeurs secrètes à masquer dans les messages d'erreur enregistrés (jeton du bot…). */
  secrets?: readonly string[];
}) {
  let running = false;
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;

  const run = async (reason: string): Promise<void> => {
    if (running || stopped) return;
    running = true;
    try {
      p.logger.info('Réconciliation démarrée', { reason });
      await reconcileGuild({ prisma: p.prisma, client: p.client, guildId: p.guildId, logger: p.logger });
      await recordSyncResult(p.prisma, { ok: true }).catch((error) =>
        p.logger.warn('Résultat de synchronisation non enregistré', { error }),
      );
    } catch (error) {
      // Discord injoignable, intent manquant, etc. : rien n'est supprimé, on réessaiera au prochain cycle.
      p.logger.error('Réconciliation échouée (aucune donnée supprimée)', { error });
      // Le message enregistré (et affiché aux administrateurs) est nettoyé : jamais de jeton, d'URL ni de chemin.
      await recordSyncResult(p.prisma, { ok: false, error: sanitizeErrorMessage(error, p.secrets) }).catch(() => undefined);
    } finally {
      running = false;
    }
  };

  const schedule = () => {
    if (stopped) return;
    timer = setTimeout(() => {
      void run('périodique').finally(schedule);
    }, p.intervalMinutes * 60_000);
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
