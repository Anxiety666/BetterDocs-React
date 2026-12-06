import { purgePendingActions, syncGuildCommands, type CommandEnv, type Logger } from '@robrun/core';

const CHECK_EVERY_MS = 60_000;
const RETRY_AFTER_FAILURE_MS = 5 * 60_000;
const PURGE_EVERY_MS = 60 * 60_000;

/**
 * Enregistrement automatique des commandes sur le serveur configuré : au démarrage, puis toutes les minutes (une simple lecture
 * en base tant que rien n'a changé). Une réinstallation demandée depuis le site ou une modification des réglages est donc prise
 * en compte en moins d'une minute. Après un échec (ex. bot invité sans « applications.commands »), nouvel essai toutes les 5 min.
 */
export function startCommandRegistration(p: { env: CommandEnv; secrets: readonly string[]; logger: Logger }) {
  let running = false;
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let lastFailureAt = 0;
  let lastPurgeAt = 0;

  const run = async (reason: string): Promise<void> => {
    if (running || stopped) return;
    running = true;
    try {
      const now = p.env.now().getTime();
      if (reason === 'périodique' && lastFailureAt && now - lastFailureAt < RETRY_AFTER_FAILURE_MS) return;
      const outcome = await syncGuildCommands({
        prisma: p.env.prisma,
        discord: p.env.discord,
        guildId: p.env.guildId,
        secrets: p.secrets,
        logger: p.logger,
        now: p.env.now,
      });
      lastFailureAt = outcome.status === 'failed' ? now : 0;
      if (now - lastPurgeAt > PURGE_EVERY_MS) {
        lastPurgeAt = now;
        await purgePendingActions(p.env).catch(() => undefined);
      }
    } catch (error) {
      p.logger.error('Contrôle des commandes Discord impossible', { error });
    } finally {
      running = false;
    }
  };

  const schedule = () => {
    if (stopped) return;
    timer = setTimeout(() => void run('périodique').finally(schedule), CHECK_EVERY_MS);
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
