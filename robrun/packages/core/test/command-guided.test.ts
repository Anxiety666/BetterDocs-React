import { beforeEach, describe, expect, it } from 'vitest';
import { createOperation, listUpcomingEvents, type PermissionKey } from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';
import { GUILD_ID } from '../../../test-support/fake-discord';

const prisma = testPrisma();
const P = (...p: PermissionKey[]) => new Set<PermissionKey>(p);
const LEAD = P('events.view', 'events.respond', 'events.create', 'events.update');
const MEMBER = P('events.view', 'events.respond');
const NOW = new Date();
const day = 86_400_000;

const input = (title = 'Convoi') => ({
  title,
  description: '',
  objective: '',
  startsAt: new Date(NOW.getTime() + 3 * day),
  durationMinutes: 90,
  capacity: null,
  roleIds: [],
  reminderOffsets: [],
});

beforeEach(async () => {
  await resetDb();
});

describe('Création guidée', () => {
  it('crée opération + plan + objectifs en un bloc ; le brouillon est invisible des membres et jamais publié sur Discord', async () => {
    const lead = await prisma.user.create({ data: { discordId: '85000000000000001', username: 'chef', inGuild: true } });
    const m = await prisma.user.create({ data: { discordId: '85000000000000002', username: 'membre', inGuild: true } });
    const actor = { discordId: lead.discordId, username: lead.username };
    const ctx = { perms: LEAD, guildId: GUILD_ID, discordChannelId: '999000000000000001' };

    const draft = await createOperation(
      prisma,
      actor,
      input('Brouillon'),
      { kind: 'heist', objectives: [{ label: 'But', isMain: true }] },
      'DRAFT',
      NOW,
      ctx,
    );
    expect(draft).toMatchObject({ ok: true, lifecycle: 'DRAFT' });
    const live = await createOperation(prisma, actor, input('Publié'), { kind: 'heist' }, 'REGISTRATION', NOW, ctx);
    expect(live).toMatchObject({ ok: true, lifecycle: 'REGISTRATION' });
    if (!draft.ok || !live.ok) throw new Error('create');

    expect(await prisma.clanEventDiscord.findUnique({ where: { eventId: draft.eventId } })).toBeNull();
    expect(await prisma.clanEventDiscord.findUnique({ where: { eventId: live.eventId } })).not.toBeNull();
    expect(await prisma.operationObjective.count({ where: { eventId: draft.eventId } })).toBe(1);

    const viewer = { discordId: m.discordId, roleIds: [], permissions: MEMBER, guildId: GUILD_ID };
    const seen = await listUpcomingEvents(prisma, viewer, NOW);
    expect(seen.map((e) => e.title)).toEqual(['Publié']);
    const lead2 = await listUpcomingEvents(prisma, { ...viewer, discordId: lead.discordId, permissions: LEAD }, NOW);
    expect(lead2.map((e) => e.title).sort()).toEqual(['Brouillon', 'Publié']);
  });

  it('un plan refusé ne laisse aucune opération orpheline ; sans events.create : refus', async () => {
    const lead = await prisma.user.create({ data: { discordId: '85000000000000003', username: 'chef2', inGuild: true } });
    const actor = { discordId: lead.discordId, username: lead.username };
    const ctx = { perms: LEAD, guildId: GUILD_ID };
    const bad = await createOperation(
      prisma,
      actor,
      input(),
      { kind: 'heist', loadout: [{ assetId: 'inconnu', label: 'x', quantity: 1, perMember: true }] },
      'PLANNED',
      NOW,
      ctx,
    );
    expect(bad).toMatchObject({ ok: false, code: 'invalid' });
    expect(await prisma.clanEvent.count()).toBe(0);
    const invalidKind = await createOperation(prisma, actor, input(), { kind: 'zzz' }, 'PLANNED', NOW, ctx);
    expect(invalidKind).toMatchObject({ ok: false, code: 'invalid' });
    const denied = await createOperation(prisma, actor, input(), { kind: 'heist' }, 'PLANNED', NOW, { ...ctx, perms: MEMBER });
    expect(denied.ok).toBe(false);
    expect(await prisma.clanEvent.count()).toBe(0);
  });
});
