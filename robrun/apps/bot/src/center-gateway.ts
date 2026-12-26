import { PING_EVERY_MS, eventsFromPacket, purgeCenterEvents, recordCenterEvents, type CenterEventRow, type Logger } from '@robrun/core';
import type { PrismaClient } from '@robrun/db';

/**
 * Temps réel du DISCORD CONTROL CENTER (phase 13.7.4), côté bot. Réutilise la connexion existante : ne lit que les paquets bruts de la
 * passerelle officielle et n'écrit en base QUE des notifications (type, salon, message) — jamais le contenu, l'auteur ni les pièces jointes.
 * Rien n'est écrit tant que la lecture du centre est désactivée par l'administrateur ; les salons exclus sont ignorés.
 */
export function startCenterGateway(p: { prisma: PrismaClient; guildId: string; getBotUserId: () => string | null; logger: Logger }) {
  let settings = { readEnabled: false, blocked: new Set<string>() };
  let settingsAt = 0;
  let stopped = false;
  const pending: CenterEventRow[] = [];
  let flushing = false;

  async function refreshSettings(): Promise<void> {
    if (Date.now() - settingsAt < 10_000) return;
    settingsAt = Date.now();
    try {
      const row = await p.prisma.discordCenterSettings.findUnique({
        where: { id: 'center' },
        select: { readEnabled: true, blockedChannelIds: true },
      });
      settings = { readEnabled: row?.readEnabled ?? false, blocked: new Set(row?.blockedChannelIds ?? []) };
    } catch (error) {
      settings = { readEnabled: false, blocked: new Set() }; // doute = rien n'est écrit
      p.logger.warn('Réglages du centre Discord illisibles : notifications suspendues', { error });
    }
  }

  async function flush(): Promise<void> {
    if (flushing || pending.length === 0) return;
    flushing = true;
    const rows = pending.splice(0, 200);
    try {
      await recordCenterEvents(p.prisma, rows);
    } catch (error) {
      p.logger.warn('Notifications du centre Discord non enregistrées', { error });
    } finally {
      flushing = false;
    }
  }

  /** À brancher sur `Events.Raw`. */
  function onPacket(packet: { t?: string | null; d?: unknown }): void {
    if (stopped || !packet.t) return;
    const rows = eventsFromPacket(packet.t, packet.d, { guildId: p.guildId, botUserId: p.getBotUserId() });
    if (rows.length === 0) return;
    void refreshSettings().then(() => {
      if (!settings.readEnabled) return;
      for (const r of rows) {
        // Les mentions d'El Zobbot restent même dans un salon exclu ? Non : un salon exclu n'est jamais lu ni listé.
        if (r.channelId && settings.blocked.has(r.channelId)) continue;
        if (pending.length < 1_000) pending.push(r);
      }
      void flush();
    });
  }

  /** Après une (re)connexion : des événements ont pu être perdus, les clients rechargent le salon ouvert. */
  function resync(reason: string): void {
    p.logger.info('Temps réel du centre Discord : resynchronisation', { reason });
    pending.push({ kind: 'RESYNC', channelId: null, messageId: null });
    void flush();
  }

  const ping = setInterval(() => {
    pending.push({ kind: 'PING', channelId: null, messageId: null });
    void flush();
    void purgeCenterEvents(p.prisma, new Date()).catch((error) =>
      p.logger.warn('Purge des notifications du centre Discord impossible', { error }),
    );
  }, PING_EVERY_MS);
  ping.unref();
  const flusher = setInterval(() => void flush(), 1_000);
  flusher.unref();

  return {
    onPacket,
    resync,
    stop: (): void => {
      stopped = true;
      clearInterval(ping);
      clearInterval(flusher);
    },
  };
}
