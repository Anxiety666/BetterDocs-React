import { Client, Events, GatewayIntentBits, Options, Partials } from 'discord.js';
import {
  DiscordClient,
  brandFromSettings,
  createBrandCache,
  createLogger,
  getSiteSettings,
  loadBotConfig,
  type CommandEnv,
} from '@robrun/core';
import { getPrisma } from '@robrun/db';
import { onGatewayResynced, onMemberRemove, onMemberUpsert, onRoleDelete, onRoleUpsert, type Ctx } from './handlers';
import { handleAutocompleteInteraction, handleButtonInteraction, handleCommandInteraction } from './commands/handler';
import { wrapAutocomplete, wrapButton, wrapCommand } from './commands/discordjs';
import { startCommandRegistration } from './commands/register-loop';
import { startHeartbeat } from './heartbeat';
import { KeyedQueue } from './queue';
import { startAnnouncementSyncLoop } from './announcement-loop';
import { startFinanceNotificationLoop } from './finance-notification-loop';
import { startProgressionNoticeLoop } from './progression-notice-loop';
import { startEventLoop } from './event-loop';
import { startAutomationLoop } from './automation-loop';
import { startReminderLoop } from './reminder-loop';
import { startIntelLoop } from './intel-loop';
import { startKnowledgeLoop } from './knowledge-loop';
import { startReconcileLoop } from './reconcile-loop';
import { startPrivacyPurgeLoop } from './privacy-loop';
import { startCenterGateway } from './center-gateway';
import { startManagerGateway } from './manager/gateway';
import { handleManagerInteraction, isManagerCustomId } from './manager/interactions';
import { wrapManager } from './manager/discordjs';

const logger = createLogger('bot');
const config = loadBotConfig();
const prisma = getPrisma();
const ctx: Ctx = { prisma, guildId: config.guildId, logger, queue: new KeyedQueue() };

// Moindre privilège : aucune permission sur le serveur (invitation avec permissions=0 ; jamais « Administrateur »), aucun intent
// de messages. Les commandes (phase 4) sont des commandes d'application (`applications.commands`), sans intent. Seuls `Guilds` (rôles) et `GuildMembers` (intent privilégié : arrivées/départs/changements de rôles).
const client = new Client({
  // Temps réel du centre Discord (13.7.4, désactivé par défaut) : seulement les intents NON privilégiés de messages et de réactions ;
  // le contenu des messages (intent privilégié) n'est jamais demandé : les clients rechargent le message par l'API REST.
  // SERVER MANAGER (13.7.5) : états vocaux (salons temporaires, minutes) et messages (compteurs par salon, jamais le contenu) : intents NON privilégiés.
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessages,
    ...(config.centerGateway ? [GatewayIntentBits.GuildMessageReactions] : []),
  ],
  partials: [Partials.GuildMember],
  makeCache: Options.cacheWithLimits({ MessageManager: 0, ReactionManager: 0, PresenceManager: 0, VoiceStateManager: 0, ThreadManager: 0 }),
  allowedMentions: { parse: [] },
});

// Marque (phase 13.1) : lue en base (réglages du site), noms d'origine tant qu'elle n'a pas été chargée.
const brandCache = createBrandCache(async () => brandFromSettings(await getSiteSettings(prisma)));
void brandCache.refresh();

const rest = new DiscordClient({
  getBrand: brandCache.get,
  apiBase: config.discordApiBase,
  botToken: config.botToken,
  maxWaitMs: 60_000,
  timeoutMs: 15_000,
});
const reconciler = startReconcileLoop({
  prisma,
  client: rest,
  guildId: config.guildId,
  intervalMinutes: config.reconcileIntervalMinutes,
  logger,
  secrets: [config.botToken],
});
// Commandes Discord (phase 4) : mêmes base, mêmes services et même calcul de permissions que le site.
const commandEnv: CommandEnv = {
  prisma,
  discord: rest,
  guildId: config.guildId,
  ownerDiscordIds: config.ownerDiscordIds,
  access: { permissionsMaxAgeSeconds: config.permissionsMaxAgeSeconds, sensitiveMaxAgeSeconds: config.sensitiveMaxAgeSeconds },
  siteUrl: config.siteUrl,
  logger,
  now: () => new Date(),
};
const commands = startCommandRegistration({ env: commandEnv, secrets: [config.botToken], logger });
const announcements = startAnnouncementSyncLoop({ prisma, client: rest, guildId: config.guildId, siteUrl: config.siteUrl, logger });
const financeNotifications = startFinanceNotificationLoop({
  prisma,
  client: rest,
  guildId: config.guildId,
  siteUrl: config.siteUrl,
  logger,
});
const progressionNotices = startProgressionNoticeLoop({ prisma, client: rest, siteUrl: config.siteUrl, logger });
const events = startEventLoop({ prisma, client: rest, guildId: config.guildId, siteUrl: config.siteUrl, logger });
const privacyPurges = startPrivacyPurgeLoop({ prisma, logger });
const automation = startAutomationLoop({
  prisma,
  client: rest,
  guildId: config.guildId,
  siteUrl: config.siteUrl ?? undefined,
  ownerDiscordIds: config.ownerDiscordIds,
  logger,
});
const reminders = startReminderLoop({
  prisma,
  client: rest,
  guildId: config.guildId,
  ownerDiscordIds: config.ownerDiscordIds,
  access: commandEnv.access,
  siteUrl: config.siteUrl,
  logger,
});
const intel = startIntelLoop({ prisma, logger });
const knowledge = startKnowledgeLoop({ prisma, logger });
const centerGateway = config.centerGateway
  ? startCenterGateway({ prisma, guildId: config.guildId, getBotUserId: () => client.user?.id ?? null, logger })
  : null;
const manager = startManagerGateway({
  deps: { prisma, discord: rest, guildId: config.guildId, now: () => new Date(), ...(config.siteUrl ? { siteUrl: config.siteUrl } : {}) },
  prisma,
  logger,
});
const heartbeat = startHeartbeat({ prisma, logger, isConnected: () => client.isReady(), startAfter: automation.ready });

client.once(Events.ClientReady, (c) => {
  centerGateway?.resync('démarrage');
  logger.info('Bot connecté', { tag: c.user.tag, guilds: c.guilds.cache.size });
  void heartbeat.beat();
  if (!c.guilds.cache.has(config.guildId)) logger.error("Le bot n'est pas membre du serveur configuré (DISCORD_GUILD_ID)");
  // État complet au démarrage : rien de ce qui est en cache ne fait foi tant que les événements manqués hors ligne ne sont pas rattrapés.
  void onGatewayResynced(ctx, 'démarrage').then(() => reconciler.trigger('démarrage'));
  void commands.trigger('démarrage');
  void announcements.trigger();
  void financeNotifications.trigger();
  void progressionNotices.trigger();
  void events.trigger();
  void automation.trigger();
  void intel.trigger();
  void knowledge.trigger();
});

client.on(Events.InteractionCreate, (interaction) => {
  if (
    (interaction.isButton() || interaction.isStringSelectMenu() || interaction.isModalSubmit()) &&
    isManagerCustomId(interaction.customId)
  ) {
    void handleManagerInteraction(commandEnv, manager, wrapManager(interaction, brandCache.get));
    return;
  }
  if (interaction.isChatInputCommand()) void handleCommandInteraction(commandEnv, wrapCommand(interaction, brandCache.get));
  else if (interaction.isButton() || interaction.isStringSelectMenu())
    void handleButtonInteraction(commandEnv, wrapButton(interaction, brandCache.get));
  else if (interaction.isAutocomplete()) void handleAutocompleteInteraction(commandEnv, wrapAutocomplete(interaction));
});

// Événements -> base de données
client.on(Events.Raw, (packet) => {
  const p = packet as { t?: string | null; d?: unknown };
  centerGateway?.onPacket(p);
  manager.onPacket(p);
});
client.on(Events.GuildMemberAdd, (m) => void onMemberUpsert(ctx, m));
client.on(Events.GuildMemberUpdate, (_old, m) => void onMemberUpsert(ctx, m));
client.on(Events.GuildMemberRemove, (m) => void onMemberRemove(ctx, m));
client.on(Events.GuildRoleCreate, (r) => void onRoleUpsert(ctx, r));
client.on(Events.GuildRoleUpdate, (_old, r) => void onRoleUpsert(ctx, r));
client.on(Events.GuildRoleDelete, (r) => void onRoleDelete(ctx, r));

// Après une reconnexion à la passerelle, des événements ont pu être perdus : réconciliation immédiate.
client.on(Events.ShardResume, () => {
  centerGateway?.resync('reprise de la passerelle');
  void heartbeat.beat();
  void onGatewayResynced(ctx, 'reprise de la passerelle').then(() => reconciler.trigger('reprise de la passerelle'));
});
client.on(Events.ShardDisconnect, (e, id) => {
  manager.markUnknown();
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
  centerGateway?.stop();
  manager.stop();
  reconciler.stop();
  commands.stop();
  announcements.stop();
  financeNotifications.stop();
  progressionNotices.stop();
  events.stop();
  automation.stop();
  reminders.stop();
  intel.stop();
  knowledge.stop();
  privacyPurges.stop();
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
