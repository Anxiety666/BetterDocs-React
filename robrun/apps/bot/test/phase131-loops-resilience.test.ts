import { describe, expect, it, vi } from 'vitest';
import type { DiscordClient, Logger } from '@robrun/core';
import type { PrismaClient } from '@robrun/db';
import { startAnnouncementSyncLoop } from '../src/announcement-loop';
import { startAutomationLoop } from '../src/automation-loop';
import { startReminderLoop } from '../src/reminder-loop';

/** Base de données « en panne » : tout accès échoue. Les boucles ne doivent ni planter, ni se chevaucher, ni boucler à toute vitesse. */
const deadPrisma = new Proxy(
  {},
  {
    get: () =>
      new Proxy(() => Promise.reject(new Error('connexion refusée (base indisponible)')), {
        get: () => () => Promise.reject(new Error('connexion refusée (base indisponible)')),
      }),
  },
) as unknown as PrismaClient;
const logger = () =>
  ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }) as unknown as Logger & { error: ReturnType<typeof vi.fn> };
const client = {} as DiscordClient;

describe('boucles du bot : base indisponible', () => {
  it('annonces : un cycle échoue proprement, journalise, ne se chevauche pas', async () => {
    const log = logger();
    const loop = startAnnouncementSyncLoop({ prisma: deadPrisma, client, guildId: '1', siteUrl: null, logger: log, intervalSeconds: 3600 });
    await Promise.all([loop.trigger(), loop.trigger(), loop.trigger()]); // appels simultanés : un seul cycle réel
    expect(log.error).toHaveBeenCalledTimes(1);
    loop.stop();
  });
  it('rappels : un cycle échoue proprement', async () => {
    const log = logger();
    const loop = startReminderLoop({
      prisma: deadPrisma,
      client,
      guildId: '1',
      ownerDiscordIds: [],
      access: { permissionsMaxAgeSeconds: 60, sensitiveMaxAgeSeconds: 10 },
      siteUrl: null,
      logger: log,
      intervalSeconds: 3600,
    });
    await loop.trigger();
    expect(log.error).toHaveBeenCalled();
    loop.stop();
  });
  it('automatisations : un cycle échoue proprement (aucune exécution créée, aucun envoi)', async () => {
    const log = logger();
    const loop = startAutomationLoop({ prisma: deadPrisma, client, guildId: '1', logger: log, intervalSeconds: 3600 });
    await loop.trigger();
    expect(log.error).toHaveBeenCalled();
    loop.stop();
  });
});
