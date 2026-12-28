import type { DiscordClient } from '../discord/client';
import { loadChannelContext } from '../announcements/discord-sync';
import type { AutopilotMode } from './blueprint';
import { buildPlan, NO_CUSTOM, type InstallPlan } from './plan';

/**
 * ANALYSE EN LECTURE SEULE d'un serveur Discord (réel ou de test), lancée PERSONNELLEMENT par l'administrateur AVANT toute installation.
 * Garanties : seules des requêtes de LECTURE sont autorisées (liste blanche appliquée par un proxy : tout autre appel lève une erreur),
 * aucune base de données n'est lue ni écrite, aucun message n'est envoyé, rien n'est créé, modifié ou supprimé sur Discord.
 * Limite : sans base de données, les rôles détenant les droits de chaque salon réservé et les automatisations déjà configurées sont inconnus ;
 * le plan indique donc ce qui serait réutilisé ou créé, jamais ce qui serait réellement enregistré.
 */
export const READONLY_DISCORD_METHODS = [
  'getBotUser',
  'getGuildRoles',
  'getGuildMember',
  'getGuildInfo',
  'listGuildTextChannels',
  'listManagedChannels',
] as const;

export function readOnlyDiscord(client: DiscordClient): DiscordClient {
  const allowed = new Set<string>(READONLY_DISCORD_METHODS);
  return new Proxy(client, {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && !allowed.has(prop) && typeof (target as unknown as Record<string, unknown>)[prop] === 'function')
        return () => {
          throw new Error(`Analyse en lecture seule : l'appel « ${prop} » est interdit.`);
        };
      const v = Reflect.get(target, prop, receiver) as unknown;
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
}

export interface ReadOnlyAnalysis {
  readOnly: true;
  plan: InstallPlan;
  guild: { channels: number; roles: number };
  botReady: boolean;
}

export async function analyzeServerReadOnly(
  discord: DiscordClient,
  guildId: string,
  mode: AutopilotMode,
  now: Date = new Date(),
): Promise<ReadOnlyAnalysis> {
  const safe = readOnlyDiscord(discord);
  const [roles, channels, chan] = await Promise.all([
    safe.getGuildRoles(guildId),
    safe.listManagedChannels(guildId),
    loadChannelContext(safe, guildId),
  ]);
  const plan = buildPlan({
    mode,
    guildId,
    now,
    channels,
    roles,
    chan,
    configs: new Map(),
    bound: {},
    holders: {},
    optionalSlots: [],
    custom: NO_CUSTOM,
    siteName: 'Votre serveur',
  });
  return { readOnly: true, plan, guild: { channels: channels.length, roles: roles.length }, botReady: plan.totals.blocked === 0 };
}
