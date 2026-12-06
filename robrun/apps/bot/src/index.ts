import { Client, Events, GatewayIntentBits, Options, Partials } from 'discord.js';
import { DiscordClient, createLogger, loadBotConfig } from '@robrun/core';
import { getPrisma } from '@robrun/db';
import { onGatewayResynced, onMemberRemove, onMemberUpsert, onRoleDelete, onRoleUpsert, type Ctx } from './handlers';
import { startHeartbeat } from './heartbeat';
import { KeyedQueue } from './queue';
import { startReconcileLoop } from './reconcile-loop';

const logger = createLogger('bot');
const config = loadBotConfig();
const prisma = getPrisma();
const ctx: Ctx = { prisma, guildId: config.guildId, logger, queue: new KeyedQueue() };

// Moindre privilège : aucune permission sur le serveur (invitation avec permissions=0), aucun intent de messages,
// aucune commande. Seuls `Guilds` (rôles) et `GuildMembers` (intent privilégié : arrivées/départs/changements de rôles).
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers],
  partials: [Partials.GuildMember],
  makeCache: Options.cacheWithLimits({ MessageManager: 0, ReactionManager: 0, PresenceManager: 0, VoiceStateManager: 0, ThreadManager: 0 }),
  allowedMentions: { parse: [] },
});

const rest = new DiscordClient({ apiBase: config.discordApiBase, botToken: config.botToken, maxWaitMs: 60_000, timeoutMs: 15_000 });
const reconciler = startReconcileLoop({
  prisma,
  client: rest,
  guildId: config.guildId,
  intervalMinutes: config.reconcileIntervalMinutes,
  logger,
  secrets: [config.botToken],
});
const heartbeat = startHeartbeat({ prisma, logger, isConnected: () => client.isReady() });

client.once(Events.ClientReady, (c) => {
  logger.info('Bot connecté', { tag: c.user.tag, guilds: c.guilds.cache.size });
  void heartbeat.beat();
  if (!c.guilds.cache.has(config.guildId)) logger.error("Le bot n'est pas membre du serveur configuré (DISCORD_GUILD_ID)");
  // État complet au démarrage : rien de ce qui est en cache ne fait foi tant que les événements manqués hors ligne ne sont pas rattrapés.
  void onGatewayResynced(ctx, 'démarrage').then(() => reconciler.trigger('démarrage'));
});

// Événements -> base de données
client.on(Events.GuildMemberAdd, (m) => void onMemberUpsert(ctx, m));
client.on(Events.GuildMemberUpdate, (_old, m) => void onMemberUpsert(ctx, m));
client.on(Events.GuildMemberRemove, (m) => void onMemberRemove(ctx, m));
client.on(Events.GuildRoleCreate, (r) => void onRoleUpsert(ctx, r));
client.on(Events.GuildRoleUpdate, (_old, r) => void onRoleUpsert(ctx, r));
client.on(Events.GuildRoleDelete, (r) => void onRoleDelete(ctx, r));

// Après une reconnexion à la passerelle, des événements ont pu être perdus : réconciliation immédiate.
client.on(Events.ShardResume, () => {
  void heartbeat.beat();
  void onGatewayResynced(ctx, 'reprise de la passerelle').then(() => reconciler.trigger('reprise de la passerelle'));
});
client.on(Events.ShardDisconnect, (e, id) => {
  logger.warn('Passerelle déconnectée', { shard: id, code: e.code });
  void heartbeat.beat(); // l'état « déconnecté » est publié sans attendre le prochain cycle
});
client.on(Events.Error, (error) => logger.error('Erreur du client Discord', { error }));
client.on(Events.GuildDelete, (g) => {
  if (g.id === config.guildId) logger.warn('Serveur indisponible ou bot retiré du serveur', { unavailable: g.available === false });
});

process.on('unhandledRejection', (error) => logger.error('Promesse rejetée non gérée', { error }));

async function shutdown(signal: string) {
  logger.info('Arrêt du bot', { signal });
  reconciler.stop();
  await client.destroy();
  await heartbeat.stop();
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

client.login(config.botToken).catch((error) => {
  logger.error('Connexion à Discord impossible (jeton invalide ou intent « Server Members » non activé ?)', { error });
  process.exit(1);
});
