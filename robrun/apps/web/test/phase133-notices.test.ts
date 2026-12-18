import { beforeEach, describe, expect, it } from 'vitest';
import { TROPHIES, progression, trophyFinancial } from '@robrun/core';
import { silentLogger } from '../../../test-support/noop';
import { person, setupCommands, type Ctx } from './phase4-helpers';

/** Notifications de progression : désactivées par défaut, confidentialité revérifiée à l'envoi, au plus une fois, sans mention. */
const CH = '830000000000009901';
let c: Ctx;
const db = () => c.env.deps.prisma;
const run = () =>
  progression.processProgressionNotices({ prisma: db(), discord: c.env.deps.discord, siteUrl: 'https://site.test', logger: silentLogger });

async function member(name: string, visibility: 'PRIVATE' | 'CLAN') {
  const p = await person(c, name, []);
  const u = await db().user.findUniqueOrThrow({ where: { discordId: p.id } });
  await db().progressionProfile.upsert({ where: { userId: u.id }, create: { userId: u.id, visibility }, update: { visibility } });
  return u;
}
const settings = (extra: Record<string, unknown> = {}) =>
  db().progressionSettings.upsert({ where: { id: 1 }, create: { id: 1, enabled: true, ...extra }, update: { enabled: true, ...extra } });

beforeEach(async () => {
  c = await setupCommands();
  c.env.fake.addChannel(CH, 'progression');
});

describe('notifications de progression', () => {
  it('n’envoient rien tant qu’aucun salon n’est choisi', async () => {
    await settings();
    const u = await member('alice', 'CLAN');
    await db().progressionNotice.create({ data: { kind: 'LEVEL_UP', userId: u.id, ref: 'L5', payload: { level: 5 } } });
    expect(await run()).toEqual({ sent: 0, skipped: 0 });
    expect(c.env.fake.messagesIn(CH)).toHaveLength(0);
  });

  it('envoient une fois, sans mention, et ne rejouent jamais un message envoyé', async () => {
    await settings({ notifyChannelId: CH });
    const u = await member('alice', 'CLAN');
    await db().progressionNotice.create({ data: { kind: 'LEVEL_UP', userId: u.id, ref: 'L5', payload: { level: 5 } } });
    expect((await run()).sent).toBe(1);
    expect((await run()).sent).toBe(0);
    const msgs = c.env.fake.messagesIn(CH);
    expect(msgs).toHaveLength(1);
    expect(JSON.stringify(msgs[0])).toContain('Niveau 5');
    expect(JSON.stringify(msgs[0])).not.toContain('<@');
    expect((await db().progressionNotice.findFirstOrThrow()).status).toBe('SENT');
  });

  it('ignorent un membre redevenu privé, un trophée inconnu, secret ou financier', async () => {
    await settings({ notifyChannelId: CH });
    const priv = await member('prive', 'PRIVATE');
    const pub = await member('public', 'CLAN');
    const { key: finKey } = TROPHIES.find(trophyFinancial)!;
    const { key: secretKey } = TROPHIES.find((t) => t.secret)!;
    await db().progressionNotice.createMany({
      data: [
        { kind: 'LEVEL_UP', userId: priv.id, ref: 'L9', payload: { level: 9 } },
        { kind: 'TROPHY', userId: pub.id, ref: 'T:inexistant:1', payload: { key: 'inexistant', tier: 1 } },
        { kind: 'TROPHY', userId: pub.id, ref: `T:${finKey}:1`, payload: { key: finKey, tier: 1 } },
        { kind: 'TROPHY', userId: pub.id, ref: `T:${secretKey}:1`, payload: { key: secretKey, tier: 1 } },
      ],
    });
    const r = await run();
    expect(r.sent).toBe(0);
    expect(r.skipped).toBe(4);
    expect(c.env.fake.messagesIn(CH)).toHaveLength(0);
  });

  it('marquent ERROR un salon refusé (jamais relancé)', async () => {
    await settings({ notifyChannelId: '830000000000009999' });
    const u = await member('alice', 'CLAN');
    await db().progressionNotice.create({ data: { kind: 'LEVEL_UP', userId: u.id, ref: 'L7', payload: { level: 7 } } });
    await run();
    expect((await db().progressionNotice.findFirstOrThrow()).status).toBe('ERROR');
    expect((await run()).sent).toBe(0);
  });
});
