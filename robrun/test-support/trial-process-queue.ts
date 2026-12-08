// Outil d'essai (manuel, hors CI) : traite UNE FOIS la file des notifications financières contre le FAUX Discord de démonstration.
// Remplace la boucle du bot pendant l'essai navigateur. Ne parle jamais à un vrai Discord. Usage : tsx test-support/trial-process-queue.ts
import { DiscordClient, processFinancialNotificationQueue } from '@robrun/core';
import { getPrisma } from '@robrun/db';

const guildId = process.env.DISCORD_GUILD_ID ?? '111111111111111111';
const prisma = getPrisma();
const discord = new DiscordClient({
  apiBase: process.env.DISCORD_API_BASE_URL ?? 'http://localhost:4010',
  botToken: process.env.DISCORD_BOT_TOKEN ?? 'demo-bot-token-0123456789abcdefghij',
  maxWaitMs: 5_000,
  timeoutMs: 5_000,
});
processFinancialNotificationQueue({ prisma, discord, guildId, siteUrl: 'http://localhost:3000', now: () => new Date() }, 50)
  .then((r) => {
    process.stdout.write(`file traitée : ${r.processed}\n`);
    return prisma.$disconnect();
  })
  .catch((e: unknown) => {
    process.stderr.write(`${String(e)}\n`);
    process.exit(1);
  });
