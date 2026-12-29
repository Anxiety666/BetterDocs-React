import { beforeEach, describe, expect, it } from 'vitest';
import { DiscordClient, buildLabel, createLogger, readBotStatus } from '@robrun/core';
import { startHeartbeat } from '../src/heartbeat';
import { startReconcileLoop } from '../src/reconcile-loop';
import { resetDb, testPrisma } from '../../../test-support/db';
import { FakeDiscord, GUILD_ID } from '../../../test-support/fake-discord';
import { noSleep } from '../../../test-support/noop';

const prisma = testPrisma();
const logger = createLogger('test');
beforeEach(resetDb);

describe('signal de vie du bot', () => {
  it('écrit immédiatement un signal ; l’état suit la connexion à la passerelle ; l’arrêt déclare « déconnecté »', async () => {
    let connected = false;
    const hb = startHeartbeat({ prisma, logger, isConnected: () => connected });
    await hb.beat();
    expect(await readBotStatus(prisma)).toMatchObject({ state: 'disconnected', reason: 'gateway_down', version: buildLabel() });
    connected = true;
    await hb.beat();
    expect(await readBotStatus(prisma)).toMatchObject({ state: 'connected', reason: 'ok' });
    await hb.stop();
    expect(await readBotStatus(prisma)).toMatchObject({ state: 'disconnected' });
    await hb.beat(); // après l'arrêt : plus aucune écriture
    expect((await readBotStatus(prisma)).state).toBe('disconnected');
  });

  it('un seul enregistrement, quel que soit le nombre de signaux ou de redémarrages (ligne unique)', async () => {
    for (let i = 0; i < 3; i++) {
      const hb = startHeartbeat({ prisma, logger, isConnected: () => true });
      await hb.beat();
      await hb.stop();
    }
    expect(await prisma.botHeartbeat.count()).toBe(1);
  });
});

describe('synchronisation tracée', () => {
  const secret = 'test-bot-token-0123456789-0123456789';
  const loop = (fake: FakeDiscord) =>
    startReconcileLoop({
      prisma,
      client: new DiscordClient({
        apiBase: 'https://discord.test/api/v10',
        botToken: secret,
        fetch: fake.fetch,
        sleep: noSleep,
        maxRetries: 0,
      }),
      guildId: GUILD_ID,
      intervalMinutes: 60,
      logger,
      secrets: [secret],
    });

  it('succès : date de dernière synchronisation enregistrée, erreur précédente effacée', async () => {
    const hb = startHeartbeat({ prisma, logger, isConnected: () => true });
    await hb.beat();
    await prisma.$executeRaw`UPDATE "BotHeartbeat" SET "lastSyncError" = 'ancienne erreur', "lastSyncAt" = now() - interval '1 hour'`;
    const fake = new FakeDiscord();
    fake.addMember({ id: '500000000000000001', username: 'a', roles: [] });
    const l = loop(fake);
    await l.trigger('test');
    l.stop();
    await hb.stop();
    const s = await readBotStatus(prisma);
    expect(s).toMatchObject({ syncState: 'ok', lastSyncError: null });
    expect(s.lastSyncOkAt).toBeTruthy();
  });

  it('échec (Discord injoignable) : erreur enregistrée SANS jeton ni URL, aucune donnée supprimée, la boucle survit', async () => {
    const hb = startHeartbeat({ prisma, logger, isConnected: () => true });
    await hb.beat();
    await prisma.user.create({ data: { discordId: '500000000000000002', username: 'existant', inGuild: true, roleIds: ['1'] } });
    const fake = new FakeDiscord();
    fake.down = true;
    const l = loop(fake);
    await l.trigger('test');
    await l.trigger('test'); // la boucle est toujours opérationnelle après un échec
    l.stop();
    await hb.stop();
    const s = await readBotStatus(prisma);
    expect(s.syncState).toBe('error');
    expect(s.lastSyncError).toBeTruthy();
    expect(s.lastSyncError).not.toContain(secret);
    expect(s.lastSyncError).not.toMatch(/https?:\/\//);
    expect(s.lastSyncOkAt).toBeNull(); // jamais de succès : pas de date de succès inventée
    expect((await prisma.user.findUniqueOrThrow({ where: { discordId: '500000000000000002' } })).inGuild).toBe(true);
  });

  it('un signal de vie qui ne peut pas être écrit (base injoignable) ne fait pas tomber le bot', async () => {
    const broken = { ...prisma, $executeRaw: () => Promise.reject(new Error('base injoignable')) } as unknown as typeof prisma;
    const hb = startHeartbeat({ prisma: broken, logger, isConnected: () => true });
    await expect(hb.beat()).resolves.toBeUndefined();
    await expect(hb.stop()).resolves.toBeUndefined();
  });
});
