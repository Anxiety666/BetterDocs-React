import type { PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { sanitizeErrorMessage } from '../bot-status/sanitize';
import { DiscordApiError, type DiscordClient } from '../discord/client';
import type { Logger } from '../logger';
import { commandsHash, desiredCommands, getCommandSettings } from './settings';

export interface RegistrationDeps {
  prisma: PrismaClient;
  discord: DiscordClient;
  guildId: string;
  /** Secrets à masquer dans les messages d'erreur conservés en base (jeton du bot). */
  secrets: readonly string[];
  logger?: Logger | undefined;
  now?: () => Date;
}

export type RegistrationOutcome =
  { status: 'unchanged'; count: number } | { status: 'registered'; count: number } | { status: 'failed'; message: string };

/**
 * Enregistre les commandes sur le serveur configuré (et SEULEMENT celui-là). Idempotent : l'appel `PUT` remplace la liste en bloc ;
 * on ne le fait que si la liste souhaitée (définitions + commandes activées + option « publier ») a changé depuis le dernier
 * enregistrement réussi, ou si une réinstallation a été demandée depuis le site. N'exige AUCUNE permission de serveur pour le bot.
 */
export async function syncGuildCommands(deps: RegistrationDeps, opts: { force?: boolean } = {}): Promise<RegistrationOutcome> {
  const clock = deps.now ?? (() => new Date());
  const settings = await getCommandSettings(deps.prisma);
  const payload = desiredCommands(settings);
  const hash = commandsHash(payload);
  const state = await deps.prisma.discordCommandRegistration.findUnique({ where: { id: 'guild' } });

  const requested = Boolean(state?.requestedAt && (!state.registeredAt || state.requestedAt > state.registeredAt));
  if (!opts.force && !requested && state?.status === 'ok' && state.definitionHash === hash) {
    return { status: 'unchanged', count: payload.length };
  }

  const attemptedAt = clock();
  try {
    const app = await deps.discord.getBotApplication();
    if (!app) throw new Error('Le jeton du bot est refusé par Discord (application introuvable).');
    const registered = await deps.discord.overwriteGuildCommands(app.id, deps.guildId, payload);
    await deps.prisma.$transaction(async (tx) => {
      await tx.discordCommandRegistration.upsert({
        where: { id: 'guild' },
        create: {
          id: 'guild',
          registeredAt: attemptedAt,
          definitionHash: hash,
          commandCount: registered.length,
          status: 'ok',
          applicationId: app.id,
        },
        update: {
          registeredAt: attemptedAt,
          definitionHash: hash,
          commandCount: registered.length,
          status: 'ok',
          lastError: null,
          applicationId: app.id,
        },
      });
      await writeAudit(tx, {
        category: 'SYSTEM',
        action: 'discord_command.registered',
        targetType: 'discord_command',
        targetId: 'all',
        details: { count: registered.length, names: registered.map((c) => c.name) },
      });
    });
    deps.logger?.info('Commandes Discord enregistrées', { count: registered.length });
    return { status: 'registered', count: registered.length };
  } catch (err) {
    const message = friendlyError(err, deps.secrets);
    deps.logger?.warn('Enregistrement des commandes Discord impossible', { error: message });
    await deps.prisma.discordCommandRegistration.upsert({
      where: { id: 'guild' },
      create: { id: 'guild', status: 'error', lastError: message },
      update: { status: 'error', lastError: message },
    });
    return { status: 'failed', message };
  }
}

/** Message d'erreur lisible et NETTOYÉ (jamais de jeton) ; les causes fréquentes sont expliquées. */
function friendlyError(err: unknown, secrets: readonly string[]): string {
  if (err instanceof DiscordApiError && (err.status === 401 || err.status === 403 || err.status === 404)) {
    return sanitizeErrorMessage(
      `Discord refuse l'enregistrement (HTTP ${err.status}). Vérifiez que le bot a été invité avec l'autorisation « applications.commands » (voir le guide d'installation).`,
      secrets,
    );
  }
  return sanitizeErrorMessage(err, secrets);
}
