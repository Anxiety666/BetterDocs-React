import { beforeEach, describe, expect, it } from 'vitest';
import { createLogger } from '@robrun/core';
import { startCenterGateway } from '../src/center-gateway';
import { resetDb, testPrisma } from '../../../test-support/db';

/** PHASE 13.7.4 — le bot n'écrit que des notifications d'identifiants, et seulement si l'administration a activé la lecture. */
const prisma = testPrisma();
const GUILD = '111111111111111111';
const BOT = '770000000000000001';
const CH = '740000000000000001';
const CH_BLOCKED = '740000000000000002';
const MSG = '760000000000000001';
const logger = createLogger('test');
beforeEach(resetDb);

const packet = (t: string, d: Record<string, unknown>) => ({ t, d: { guild_id: GUILD, ...d } });
const wait = async (cond: () => Promise<boolean>, ms = 3_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await cond()) return true;
    await new Promise((r) => setTimeout(r, 40));
  }
  return false;
};
const make = () => startCenterGateway({ prisma, guildId: GUILD, getBotUserId: () => BOT, logger });

describe('passerelle du centre Discord (bot)', () => {
  it('lecture désactivée (défaut) : rien n’est écrit', async () => {
    const gw = make();
    gw.onPacket(packet('MESSAGE_CREATE', { channel_id: CH, id: MSG, content: 'secret', author: { id: '5' } }));
    await new Promise((r) => setTimeout(r, 400));
    expect(await prisma.discordCenterEvent.count()).toBe(0);
    gw.stop();
  });

  it('lecture activée : écrit identifiants seulement, ignore les salons exclus et les autres serveurs', async () => {
    await prisma.discordCenterSettings.create({
      data: { id: 'center', readEnabled: true, blockedChannelIds: [CH_BLOCKED], updatedAt: new Date() },
    });
    const gw = make();
    gw.onPacket(packet('MESSAGE_CREATE', { channel_id: CH, id: MSG, content: 'secret', author: { id: '5' }, mentions: [{ id: BOT }] }));
    gw.onPacket(packet('MESSAGE_CREATE', { channel_id: CH_BLOCKED, id: MSG, content: 'x', author: { id: '5' } }));
    gw.onPacket({ t: 'MESSAGE_CREATE', d: { guild_id: '999999999999999999', channel_id: CH, id: MSG, author: { id: '5' } } });
    gw.onPacket({ t: 'TYPING_START', d: { guild_id: GUILD, channel_id: CH } });
    expect(await wait(async () => (await prisma.discordCenterEvent.count()) >= 2)).toBe(true);
    await new Promise((r) => setTimeout(r, 300));
    const rows = await prisma.discordCenterEvent.findMany({ orderBy: { id: 'asc' } });
    expect(rows.map((r) => [r.kind, r.channelId])).toEqual([
      ['CREATE', CH],
      ['MENTION', CH],
    ]);
    expect(JSON.stringify(rows.map((r) => ({ ...r, id: String(r.id) })))).not.toContain('secret');
    gw.stop();
  });

  it('resync écrit un RESYNC ; après stop, plus rien', async () => {
    const gw = make();
    gw.resync('test');
    expect(await wait(async () => (await prisma.discordCenterEvent.count({ where: { kind: 'RESYNC' } })) === 1)).toBe(true);
    gw.stop();
    await prisma.discordCenterSettings.create({ data: { id: 'center', readEnabled: true, updatedAt: new Date() } });
    gw.onPacket(packet('MESSAGE_CREATE', { channel_id: CH, id: MSG, author: { id: '5' } }));
    await new Promise((r) => setTimeout(r, 300));
    expect(await prisma.discordCenterEvent.count({ where: { kind: 'CREATE' } })).toBe(0);
  });
});
