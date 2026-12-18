import { beforeEach, describe, expect, it } from 'vitest';
import { createOperation, setLifecycle, type PermissionKey } from '@robrun/core';
import { handleCommandSettingsGet, handleCommandSettingsSave } from '@/server/handlers/command';
import { testPrisma } from '../../../test-support/db';
import { GUILD_ID } from '../../../test-support/fake-discord';
import { OWNER_ID, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';

/** PHASE 13.4 — réglages du COMMAND CENTER : droits, CSRF, bornes, audit sans contenu, plafond d'inscriptions ouvertes. */
const R_VIEW = '740000000000000051';
const R_MANAGE = '740000000000000052';
const NOW = new Date();
const day = 86_400_000;

describe('réglages du COMMAND CENTER', () => {
  let env: Env;
  let viewer: LoginResult;
  let manager: LoginResult;
  const get = (s: LoginResult | null) =>
    handleCommandSettingsGet(env.deps, request('/api/command/settings', s ? { cookie: s.cookie! } : {}));
  const put = (s: LoginResult | null, body: unknown, csrf: string | null | undefined = undefined) =>
    handleCommandSettingsSave(
      env.deps,
      request('/api/command/settings', {
        method: 'PUT',
        body,
        ...(s ? { cookie: s.cookie! } : {}),
        csrf: csrf === null ? undefined : (csrf ?? s?.csrf ?? undefined),
      }),
    );
  const valid = { defaultCapacity: 6, maxOpenSignups: 3, recurrenceMaxCount: 8, squadMaxMembers: 10 };

  beforeEach(async () => {
    const p = testPrisma();
    await p.commandSettings.deleteMany();
    env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
    env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
    for (const [id, perms] of [
      [R_VIEW, ['events.view']],
      [R_MANAGE, ['events.view', 'events.manage']],
    ] as const) {
      env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 20);
      await p.discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 20 } });
      await p.rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
    }
    viewer = (await member(env, 'lecteur', [R_VIEW])).session;
    manager = (await member(env, 'responsable', [R_MANAGE])).session;
  });

  it('lecture : 401 sans session, valeurs par défaut sinon, auteur du dernier changement caché aux simples lecteurs', async () => {
    expect((await get(null)).status).toBe(401);
    const res = await get(viewer);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { settings: Record<string, unknown>; updatedBy: string | null };
    expect(body.settings).toEqual({
      defaultCapacity: null,
      maxOpenSignups: 8,
      recurrenceMaxCount: 12,
      squadMaxMembers: 12,
      defaultReminderOffsets: [],
    });
    expect(body.updatedBy).toBeNull();
  });

  it('écriture : 401, 403 sans events.manage, CSRF obligatoire, corps strict et bornes', async () => {
    expect((await put(null, valid)).status).toBe(401);
    expect((await put(viewer, valid)).status).toBe(403);
    expect((await put(manager, valid, null)).status).toBe(403);
    expect((await put(manager, { ...valid, extra: 1 })).status).toBe(400);
    for (const bad of [
      { ...valid, maxOpenSignups: 0 },
      { ...valid, maxOpenSignups: 31 },
      { ...valid, squadMaxMembers: 1 },
      { ...valid, defaultCapacity: 1 },
      { ...valid, defaultCapacity: 201 },
    ])
      expect((await put(manager, bad)).status, JSON.stringify(bad)).toBe(422);
    expect((await put(manager, { ...valid, recurrenceMaxCount: 1.5 })).status).toBe(400); // non entier : refusé dès le schéma
    expect((await put(manager, { ...valid, squadMaxMembers: '10' })).status).toBe(400);
    expect(await testPrisma().commandSettings.count()).toBe(0);
  });

  it('enregistre, relit, journalise seulement les noms des champs modifiés', async () => {
    const res = await put(manager, valid);
    expect(res.status).toBe(200);
    const body = (await (await get(manager)).json()) as { settings: Record<string, unknown>; updatedBy: string | null };
    expect(body.settings).toEqual({ ...valid, defaultReminderOffsets: [] });
    expect(body.updatedBy).toBeNull(); // l'auteur n'est jamais stocké dans le réglage (RGPD) : le journal d'audit le garde
    const audit = await testPrisma().auditLog.findFirst({ where: { action: 'command.settings_updated' }, orderBy: { createdAt: 'desc' } });
    expect(JSON.stringify(audit?.details)).toContain('maxOpenSignups');
    expect(JSON.stringify(audit?.details)).not.toContain('"6"');
    // capacité vide = illimitée
    expect((await put(manager, { ...valid, defaultCapacity: null })).status).toBe(200);
    expect(((await (await get(manager)).json()) as { settings: { defaultCapacity: number | null } }).settings.defaultCapacity).toBeNull();
  });

  it('plafond d’inscriptions ouvertes : refusé au-delà, sans fermer l’existant, ré-ouvrable après clôture', async () => {
    const prisma = testPrisma();
    expect((await put(manager, { ...valid, maxOpenSignups: 1 })).status).toBe(200);
    const lead = await prisma.user.create({ data: { discordId: '88000000000000001', username: 'chef', inGuild: true } });
    const actor = { discordId: lead.discordId, username: lead.username };
    const perms = new Set<PermissionKey>(['events.view', 'events.create', 'events.update']);
    const make = (title: string, state: 'PLANNED' | 'REGISTRATION', offset: number) =>
      createOperation(
        prisma,
        actor,
        {
          title,
          description: '',
          objective: '',
          startsAt: new Date(NOW.getTime() + offset * day),
          durationMinutes: 60,
          capacity: null,
          roleIds: [],
          reminderOffsets: [],
        },
        { kind: 'heist' },
        state,
        NOW,
        { perms, guildId: GUILD_ID, discordChannelId: null },
      );
    const first = await make('A', 'REGISTRATION', 2);
    expect(first.ok).toBe(true);
    const second = await make('B', 'REGISTRATION', 3);
    expect(second).toMatchObject({ ok: false, code: 'too_many' });
    expect(await prisma.clanEvent.count()).toBe(1); // rien d'orphelin
    const planned = await make('C', 'PLANNED', 4);
    if (!planned.ok) throw new Error('planned');
    const refused = await setLifecycle(prisma, actor, perms, planned.eventId, 'REGISTRATION', NOW);
    expect(refused).toMatchObject({ ok: false, code: 'too_many' });
    expect((await prisma.operationPlan.findUniqueOrThrow({ where: { eventId: planned.eventId } })).lifecycle).toBe('PLANNED');
    if (!first.ok) throw new Error('first');
    expect((await setLifecycle(prisma, actor, perms, first.eventId, 'READY', NOW)).ok).toBe(true); // clôture des inscriptions
    expect((await setLifecycle(prisma, actor, perms, planned.eventId, 'REGISTRATION', NOW)).ok).toBe(true);
  });
});
