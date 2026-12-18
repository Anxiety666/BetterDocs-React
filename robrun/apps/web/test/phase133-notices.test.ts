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
/** Expérience inscrite au registre (ajustement manuel = jamais financier, `contribution.validated` = financier). */
const giveXp = (userId: string, points: number, ruleKey = 'manual.award') =>
  db().xpEvent.create({
    data: {
      userId,
      ruleKey,
      sourceRef: `t:${ruleKey}:${points}`,
      points,
      kind: 'MANUAL',
      occurredAt: new Date(),
      reason: 'jeu de test',
      actorDiscordId: '830000000000000001',
    },
  });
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
    await giveXp(u.id, 5000);
    await db().progressionNotice.create({ data: { kind: 'LEVEL_UP', userId: u.id, ref: 'L5', payload: { level: 5 } } });
    expect(await run()).toEqual({ sent: 0, skipped: 0 });
    expect(c.env.fake.messagesIn(CH)).toHaveLength(0);
  });

  it('envoient une fois, sans mention, et ne rejouent jamais un message envoyé', async () => {
    await settings({ notifyChannelId: CH });
    const u = await member('alice', 'CLAN');
    await giveXp(u.id, 5000);
    await db().progressionNotice.create({ data: { kind: 'LEVEL_UP', userId: u.id, ref: 'L5', payload: { level: 5 } } });
    expect((await run()).sent).toBe(1);
    expect((await run()).sent).toBe(0);
    const msgs = c.env.fake.messagesIn(CH);
    expect(msgs).toHaveLength(1);
    expect(JSON.stringify(msgs[0])).toContain('Niveau 5');
    expect(JSON.stringify(msgs[0])).not.toContain('<@');
    expect((await db().progressionNotice.findFirstOrThrow()).status).toBe('SENT');
  });

  it('après une interruption entre l’envoi et l’écriture en base, le message déjà publié est rattaché sans doublon', async () => {
    await settings({ notifyChannelId: CH });
    const u = await member('alice', 'CLAN');
    await giveXp(u.id, 5000);
    const n = await db().progressionNotice.create({ data: { kind: 'LEVEL_UP', userId: u.id, ref: 'L5', payload: { level: 5 } } });
    expect((await run()).sent).toBe(1);
    const first = await db().progressionNotice.findUniqueOrThrow({ where: { id: n.id } });
    // Interruption simulée : le message existe, mais la base ne le sait pas (retour en attente, une tentative déjà consommée).
    await db()
      .$executeRaw`UPDATE "ProgressionNotice" SET "status"='PENDING', "messageId"=NULL, "sentAt"=NULL, "attempts"=1 WHERE "id"=${n.id}`;
    expect((await run()).sent).toBe(1);
    expect(c.env.fake.messagesIn(CH)).toHaveLength(1);
    expect((await db().progressionNotice.findUniqueOrThrow({ where: { id: n.id } })).messageId).toBe(first.messageId);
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

  it('n’annoncent jamais un trophée dérivé de l’expérience complète (niveau, semaines actives…)', async () => {
    await settings({ notifyChannelId: CH });
    const pub = await member('public2', 'CLAN');
    const { key: derivedKey } = TROPHIES.find((t) => t.metric === 'level' && !trophyFinancial(t) && !t.secret)!;
    await db().progressionNotice.create({
      data: { kind: 'TROPHY', userId: pub.id, ref: `T:${derivedKey}:1`, payload: { key: derivedKey, tier: 1 } },
    });
    const r = await run();
    expect(r.sent).toBe(0);
    expect(c.env.fake.messagesIn(CH)).toHaveLength(0);
  });

  it('échec définitif expliqué après plantage, reprise manuelle bornée et sans doublon', async () => {
    await settings({ notifyChannelId: CH });
    const u = await member('crashe', 'CLAN');
    await giveXp(u.id, 9000);
    // Plantage pendant l'envoi : la ligne a consommé toutes ses tentatives sans état terminal.
    const n = await db().progressionNotice.create({
      data: { kind: 'LEVEL_UP', userId: u.id, ref: 'L6', payload: { level: 6 }, attempts: 4 },
    });
    await run();
    const failed = await db().progressionNotice.findUniqueOrThrow({ where: { id: n.id } });
    expect(failed.status).toBe('ERROR');
    expect(failed.failureReason).toBe('attempts_exhausted');
    expect(failed.failedAt).not.toBeNull();
    expect(c.env.fake.messagesIn(CH)).toHaveLength(0);
    const actor = { discordId: '830000000000000002', name: 'Admin' };
    // Reprise manuelle : de nouveau en attente, puis envoyée une seule fois.
    await progression.retryNotice(db(), n.id, actor);
    expect((await run()).sent).toBe(1);
    expect(c.env.fake.messagesIn(CH)).toHaveLength(1);
    // Une notification envoyée ne se relance pas.
    await expect(progression.retryNotice(db(), n.id, actor)).rejects.toMatchObject({ status: 409 });
    // Bornée à 3 reprises.
    const m = await db().progressionNotice.create({
      data: {
        kind: 'LEVEL_UP',
        userId: u.id,
        ref: 'L7',
        payload: { level: 7 },
        status: 'ERROR',
        failureReason: 'channel_refused',
        retries: 3,
      },
    });
    await expect(progression.retryNotice(db(), m.id, actor)).rejects.toMatchObject({ code: 'retries' });
    expect(await db().auditLog.count({ where: { action: 'progression.notice_retried' } })).toBe(1);
  });

  it('marquent ERROR un salon refusé (jamais relancé)', async () => {
    await settings({ notifyChannelId: '830000000000009999' });
    const u = await member('alice', 'CLAN');
    await giveXp(u.id, 9000);
    await db().progressionNotice.create({ data: { kind: 'LEVEL_UP', userId: u.id, ref: 'L7', payload: { level: 7 } } });
    await run();
    expect((await db().progressionNotice.findFirstOrThrow()).status).toBe('ERROR');
    expect((await run()).sent).toBe(0);
  });

  it('n’annoncent jamais un niveau atteint grâce à l’expérience des contributions (fuite indirecte)', async () => {
    await settings({ notifyChannelId: CH });
    const u = await member('riche', 'CLAN');
    const level = 5; // niveau annoncé : bien au-delà du niveau public (1)
    await giveXp(u.id, 5000, 'contribution.validated'); // seule source : financière
    await db().progressionNotice.create({ data: { kind: 'LEVEL_UP', userId: u.id, ref: `L${level}`, payload: { level } } });
    const r = await run();
    expect(r.sent).toBe(0);
    expect(c.env.fake.messagesIn(CH)).toHaveLength(0);
    expect((await db().progressionNotice.findFirstOrThrow()).status).toBe('SKIPPED');
  });
});
