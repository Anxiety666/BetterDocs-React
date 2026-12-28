import { createBackoff } from '@robrun/core';
import {
  detectTechnicalIncidents,
  monitorOnce,
  planAutomationRuns,
  processAutomationRuns,
  purgeAutomationHistory,
  recordBootGap,
  type DiscordClient,
  type Logger,
} from '@robrun/core';
import type { PrismaClient } from '@robrun/db';

/**
 * Centre d'automatisation (phase 9) : une seule boucle, non réentrante, qui (1) crée les exécutions dues (clé unique : jamais de
 * doublon, reprise après redémarrage), (2) les envoie, (3) tient l'historique des incidents techniques, (4) applique la conservation.
 * Un échec d'une automatisation n'arrête ni la boucle ni les autres automatisations ; rien ici n'écrit de donnée financière.
 *
 * `previousBeat` : dernier signal de vie lu AVANT que le bot batte à nouveau (le battement attend cette lecture) ; un écart supérieur
 * au seuil est enregistré comme une interruption du bot (un bot arrêté ne peut pas s'alerter lui-même : constat a posteriori).
 */
export function startAutomationLoop(p: {
  prisma: PrismaClient;
  client: DiscordClient;
  guildId: string;
  siteUrl?: string;
  ownerDiscordIds?: readonly string[];
  logger: Logger;
  intervalSeconds?: number;
}) {
  let running = false;
  const backoff = createBackoff();
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let lastPurge = 0;
  const evaluatedSlots = new Map<string, number>();

  const previousBeat: Promise<Date | null> = p.prisma.botHeartbeat
    .findUnique({ where: { id: 'bot' }, select: { beatAt: true } })
    .then((row) => row?.beatAt ?? null)
    .catch((error: unknown) => {
      p.logger.warn('Dernier signal de vie illisible : interruption éventuelle non constatée', { error });
      return null;
    });
  const gapChecked = previousBeat.then(async (at) => {
    try {
      if (await recordBootGap(p.prisma, at, new Date())) p.logger.warn('Interruption du bot constatée au démarrage');
    } catch (error) {
      p.logger.warn('Interruption du bot non enregistrée', { error });
    }
  });

  const run = async (): Promise<void> => {
    if (running || stopped) return;
    running = true;
    let failed = false;
    try {
      await gapChecked;
      const env = {
        prisma: p.prisma,
        discord: p.client,
        guildId: p.guildId,
        now: () => new Date(),
        logger: p.logger,
        evaluatedSlots,
        ...(p.siteUrl ? { siteUrl: p.siteUrl } : {}),
        ...(p.ownerDiscordIds ? { ownerDiscordIds: p.ownerDiscordIds } : {}),
      };
      await planAutomationRuns(env);
      const { processed } = await processAutomationRuns(env);
      if (processed > 0) p.logger.info('Automatisations traitées', { processed });
      await detectTechnicalIncidents(p.prisma, new Date());
      // SMART AUTOPILOT : surveillance permanente dans CE processus (aucun second moteur). Son échec n'arrête pas les automatisations ;
      // le passage s'espace lui-même (réglage `watchIntervalMin`) et n'utilise que les droits PostgreSQL limités du bot.
      try {
        const w = await monitorOnce(env);
        if (w.ran && (w.issues > 0 || w.autoApplied > 0))
          p.logger.info('Surveillance SMART AUTOPILOT', { issues: w.issues, prepared: w.prepared, autoApplied: w.autoApplied });
      } catch (error) {
        p.logger.warn('Surveillance SMART AUTOPILOT échouée', { error });
      }
      if (Date.now() - lastPurge > 6 * 3_600_000) {
        lastPurge = Date.now();
        const purged = await purgeAutomationHistory(p.prisma, new Date());
        if (purged.runs + purged.marks + purged.incidents > 0) p.logger.info('Historique d’automatisation purgé', purged);
      }
    } catch (error) {
      failed = true;
      p.logger.error('Cycle d’automatisation échoué', { error });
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
    /** Résolu quand le dernier signal de vie précédent a été lu : le premier battement du bot doit attendre. */
    ready: previousBeat.then(() => undefined),
    trigger: run,
    stop: () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    },
  };
}
