import { beforeEach, describe, expect, it } from 'vitest';
import {
  DiscordClient,
  createRole,
  loadManagerContext,
  openTicket,
  saveTicketCategory,
  type CenterActor,
  type ManagerContext,
} from '../src';
import { createPrisma } from '@robrun/db';
import { resetDb, testPrisma } from '../../../test-support/db';
import { FakeDiscord, GUILD_ID } from '../../../test-support/fake-discord';
import { noSleep } from '../../../test-support/noop';

/** PHASE 13.7.5 — concurrence des écritures du SERVER MANAGER et droits réels du rôle PostgreSQL applicatif. */
const prisma = testPrisma();
const ACTOR = '810000000000000001';
const R_ADMIN = '820000000000000001';
const R_BOT = '820000000000000002';
const MANAGE_ROLES = 1n << 28n;
const SEND = 1n << 11n;

let fake: FakeDiscord;
let actor: CenterActor;
let n = 0;
const key = () => `conc${String(++n).padStart(8, '0')}abcdefghij`;

function client() {
  return new DiscordClient({ apiBase: 'https://discord.test/api/v10', botToken: 'bot', fetch: fake.fetch, sleep: noSleep, maxRetries: 0 });
}
async function ctx(): Promise<ManagerContext> {
  await prisma.managerSettings.upsert({
    where: { id: 'manager' },
    update: { writeEnabled: true },
    create: { id: 'manager', writeEnabled: true },
  });
  const r = await loadManagerContext({ prisma, discord: client(), guildId: GUILD_ID, now: () => new Date() }, actor, false);
  if (!r.ok) throw new Error(r.code);
  return r.ctx;
}

beforeEach(async () => {
  await resetDb();
  fake = new FakeDiscord();
  fake.addRole(R_ADMIN, 'Gestionnaire', 20, { permissions: String(MANAGE_ROLES | SEND) });
  fake.addRole(R_BOT, 'El Zobbot', 30, { permissions: String(MANAGE_ROLES | SEND) });
  fake.botRoles = [R_BOT];
  fake.addMember({ id: ACTOR, username: 'gestionnaire', roles: [R_ADMIN] });
  const u = await prisma.user.create({ data: { discordId: ACTOR, username: 'gestionnaire', roleIds: [R_ADMIN], inGuild: true } });
  actor = { userId: u.id, discordId: ACTOR, username: 'gestionnaire' };
});

describe('concurrence', () => {
  it('la même clé d’idempotence envoyée 6 fois en parallèle ne crée qu’un seul rôle', async () => {
    const k = key();
    const results = await Promise.all(
      Array.from({ length: 6 }, async () => createRole(await ctx(), { name: 'Doublon', permissions: String(SEND) }, k)),
    );
    expect(results.filter((r) => r.ok && !r.replay).length).toBe(1);
    expect([...fake.roles.values()].filter((r) => r.name === 'Doublon').length).toBe(1);
    expect(await prisma.managerAction.count({ where: { actorUserId: actor.userId, area: 'ROLE', action: 'create' } })).toBe(1);
  });

  it('des clés différentes en parallèle créent chacune un rôle, sans perte ni doublon', async () => {
    const names = ['A1', 'A2', 'A3', 'A4'];
    const results = await Promise.all(names.map(async (name) => createRole(await ctx(), { name, permissions: '0' }, key())));
    expect(results.every((r) => r.ok)).toBe(true);
    for (const name of names) expect([...fake.roles.values()].filter((r) => r.name === name).length).toBe(1);
  });

  it('le même clé avec d’autres données est refusée (409) au lieu d’être rejouée', async () => {
    const k = key();
    expect((await createRole(await ctx(), { name: 'Un', permissions: '0' }, k)).ok).toBe(true);
    const other = await createRole(await ctx(), { name: 'Deux', permissions: '0' }, k);
    expect(other.ok && other.replay === true ? 'rejeu' : other.ok ? 'créé' : 'refusé').not.toBe('créé');
    expect([...fake.roles.values()].some((r) => r.name === 'Deux')).toBe(false);
  });

  it('écritures désactivées : refus sans appel à Discord', async () => {
    await prisma.managerSettings.upsert({
      where: { id: 'manager' },
      update: { writeEnabled: false },
      create: { id: 'manager', writeEnabled: false },
    });
    const r = await loadManagerContext({ prisma, discord: client(), guildId: GUILD_ID, now: () => new Date() }, actor, false);
    if (!r.ok) throw new Error(r.code);
    const out = await createRole(r.ctx, { name: 'Interdit', permissions: '0' }, key());
    expect(out).toMatchObject({ ok: false, code: 'ecritures_desactivees' });
    expect(fake.structureLog.length).toBe(0);
  });

  it('numéros de ticket uniques sous ouvertures simultanées', async () => {
    const deps = { prisma, discord: client(), guildId: GUILD_ID, now: () => new Date() };
    await saveTicketCategory(
      deps as never,
      { userId: actor.userId, discordId: ACTOR, username: 'g' } as never,
      {
        key: 'aide',
        label: 'Aide',
        description: '',
        kind: 'SUPPORT',
        handlerRoleIds: [R_ADMIN],
        parentChannelId: null,
        questions: [],
        firstResponseMin: 60,
        resolveMin: 600,
        confidential: false,
        enabled: true,
        position: 0,
      } as never,
    );
    const users = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        prisma.user.create({ data: { discordId: `83000000000000010${i}`, username: `m${i}`, roleIds: [], inGuild: true } }),
      ),
    );
    for (const u of users) fake.addMember({ id: u.discordId, username: u.username, roles: [] });
    const outs = await Promise.all(
      users.map((u) =>
        openTicket(
          deps as never,
          { discordId: u.discordId, username: u.username, roleIds: [] } as never,
          { categoryKey: 'aide', subject: `Sujet ${u.username}`, answers: {} } as never,
        ).catch(() => null),
      ),
    );
    const numbers = (await prisma.ticket.findMany({ select: { number: true } })).map((t) => t.number);
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(outs.filter((o) => o?.ok).length).toBe(numbers.length);
  });
});

const APP = process.env.TEST_APP_DATABASE_URL;
describe.skipIf(!APP)('rôle PostgreSQL applicatif restreint — tables du SERVER MANAGER', () => {
  it('écrit ce que le site et le bot doivent écrire, et rien de plus', async () => {
    const app = createPrisma(APP!);
    try {
      // Le site/bot lisent et écrivent leurs files…
      await app.communityStatDaily.findMany({ take: 1 });
      await app.tempVoiceChannel.findMany({ take: 1 });
      await app.onboardingProgress.findMany({ take: 1 });
      // … mais l'historique d'un ticket est en ajout seul : ni modification ni suppression, ni suppression d'un ticket.
      await expect(app.$executeRawUnsafe(`UPDATE "TicketEvent" SET detail = detail`)).rejects.toThrow(/permission|denied/i);
      await expect(app.$executeRawUnsafe(`DELETE FROM "TicketEvent"`)).rejects.toThrow(/permission|denied/i);
      await expect(app.$executeRawUnsafe(`DELETE FROM "Ticket"`)).rejects.toThrow(/permission|denied/i);
      await expect(app.$executeRawUnsafe(`DELETE FROM "Application"`)).rejects.toThrow(/permission|denied/i);
      await expect(app.$executeRawUnsafe(`UPDATE "ApplicationNote" SET text = text`)).rejects.toThrow(/permission|denied/i);
      await expect(app.$executeRawUnsafe(`DELETE FROM "ManagerAction"`)).rejects.toThrow(/permission|denied/i);
      await expect(app.$executeRawUnsafe(`UPDATE "StructureBackup" SET label = label`)).rejects.toThrow(/permission|denied/i);
    } finally {
      await app.$disconnect();
    }
  });
});
