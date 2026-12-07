import { beforeEach, describe, expect, it } from 'vitest';
import { createEvent, eventButtonId } from '@robrun/core';
import { handleButtonInteraction } from '../../bot/src/commands/handler';
import { FakeButton, person, setupCommands, type Ctx } from './phase4-helpers';

let c: Ctx;
const ROLE = '740000000000000001';

beforeEach(async () => {
  c = await setupCommands();
  await c.env.deps.prisma.discordRole.create({ data: { id: ROLE, name: 'Opérations', position: 40 } });
  c.env.fake.addRole(ROLE, 'Opérations', 40);
  await c.env.deps.prisma.rolePermission.createMany({
    data: ['events.view', 'events.respond'].map((permission) => ({ roleId: ROLE, permission })),
  });
});

async function newEvent() {
  const org = await person(c, 'organisateur', [ROLE]);
  const r = await createEvent(
    c.env.deps.prisma,
    { discordId: org.id, username: 'organisateur' },
    {
      title: 'Raid',
      description: '',
      objective: '',
      startsAt: new Date(c.cmd.now().getTime() + 5 * 86_400_000),
      durationMinutes: null,
      capacity: 1,
      roleIds: [],
      reminderOffsets: [],
    },
    c.cmd.now(),
    { perms: new Set(['events.create']), guildId: c.cmd.guildId, discordChannelId: null },
  );
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.event.id;
}

describe('boutons des opérations (bot)', () => {
  it('répond en privé, applique les droits recalculés et la limite de places ; identifiants invalides ignorés', async () => {
    const id = await newEvent();
    const a = await person(c, 'alice', [ROLE]);
    const b = await person(c, 'bob', [ROLE]);
    const nobody = await person(c, 'rien', []);
    const click = async (userId: string, action: 'p' | 'm' | 'a' | 'l') => {
      const btn = new FakeButton(eventButtonId(id, action), userId);
      await handleButtonInteraction(c.cmd, btn);
      return btn;
    };
    const ok = await click(a.id, 'p');
    expect(ok.edits).toHaveLength(0); // le message public n'est jamais modifié
    expect(ok.privates.length).toBeGreaterThan(0);
    const full = await click(b.id, 'p');
    expect(JSON.stringify(full.privates)).toMatch(/place/i);
    expect(await c.env.deps.prisma.clanEventParticipation.count({ where: { eventId: id, response: 'PRESENT' } })).toBe(1);
    await click(a.id, 'a'); // changement d'avis
    expect((await click(b.id, 'p')).privates.length).toBeGreaterThan(0);
    expect(await c.env.deps.prisma.clanEventParticipation.count({ where: { eventId: id, response: 'PRESENT' } })).toBe(1);
    const denied = await click(nobody.id, 'p');
    expect(JSON.stringify(denied.privates)).toMatch(/droit|accès|autoris/i);
    const bad = new FakeButton('ev:../x:p', a.id);
    await handleButtonInteraction(c.cmd, bad);
    expect(bad.deferred).toBe(0);
    const list = await click(a.id, 'l');
    expect(JSON.stringify(list.privates)).toContain('bob');
  });
});
