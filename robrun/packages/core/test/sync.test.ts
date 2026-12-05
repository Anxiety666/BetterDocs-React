import { beforeEach, describe, expect, it } from 'vitest';
import {
  DiscordClient,
  applyMemberState,
  handleRoleDeleted,
  invalidateAllMembers,
  invalidateMember,
  markMemberLeft,
  reconcileGuild,
  upsertRole,
} from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';
import { FakeDiscord, GUILD_ID } from '../../../test-support/fake-discord';
import { noSleep } from '../../../test-support/noop';

const prisma = testPrisma();
const U1 = '500000000000000001';
const U2 = '500000000000000002';
const R_A = '600000000000000001';
const R_B = '600000000000000002';

function clientFor(fake: FakeDiscord) {
  return new DiscordClient({ apiBase: 'https://discord.test/api/v10', botToken: 'bot', fetch: fake.fetch, sleep: noSleep });
}
const role = (id: string, name: string) => ({ id, name, color: 0, position: 1, managed: false });

beforeEach(resetDb);

describe('synchronisation des rôles (événements)', () => {
  it("l'ajout puis le retrait d'un rôle sont répercutés", async () => {
    await applyMemberState(prisma, { discordId: U1, username: 'a', roleIds: [R_A] }, { guildId: GUILD_ID });
    expect((await prisma.user.findUnique({ where: { discordId: U1 } }))?.roleIds).toEqual([R_A]);
    await applyMemberState(prisma, { discordId: U1, username: 'a', roleIds: [R_A, R_B] }, { guildId: GUILD_ID });
    expect((await prisma.user.findUnique({ where: { discordId: U1 } }))?.roleIds.sort()).toEqual([R_A, R_B]);
    await applyMemberState(prisma, { discordId: U1, username: 'a', roleIds: [R_B] }, { guildId: GUILD_ID });
    expect((await prisma.user.findUnique({ where: { discordId: U1 } }))?.roleIds).toEqual([R_B]);
  });

  it('ignore @everyone (ID du serveur) dans les rôles', async () => {
    await applyMemberState(prisma, { discordId: U1, username: 'a', roleIds: [GUILD_ID, R_A] }, { guildId: GUILD_ID });
    expect((await prisma.user.findUnique({ where: { discordId: U1 } }))?.roleIds).toEqual([R_A]);
  });

  it('le renommage met à jour le nom, conserve les permissions et est audité', async () => {
    await upsertRole(prisma, role(R_A, 'Ancien nom'));
    await prisma.rolePermission.create({ data: { roleId: R_A, permission: 'dashboard.view' } });
    await upsertRole(prisma, role(R_A, 'Nouveau nom'));
    expect((await prisma.discordRole.findUnique({ where: { id: R_A } }))?.name).toBe('Nouveau nom');
    expect(await prisma.rolePermission.count({ where: { roleId: R_A } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: 'role.renamed' } })).toBe(1);
  });

  it("la suppression d'un rôle retire ses permissions et le retire des membres (idempotent)", async () => {
    await upsertRole(prisma, role(R_A, 'A'));
    await prisma.rolePermission.createMany({
      data: [
        { roleId: R_A, permission: 'dashboard.view' },
        { roleId: R_A, permission: 'audit.view' },
      ],
    });
    await applyMemberState(prisma, { discordId: U1, username: 'a', roleIds: [R_A, R_B] }, { guildId: GUILD_ID });
    await handleRoleDeleted(prisma, R_A);
    await handleRoleDeleted(prisma, R_A);
    expect((await prisma.user.findUnique({ where: { discordId: U1 } }))?.roleIds).toEqual([R_B]);
    expect(await prisma.rolePermission.count({ where: { roleId: R_A } })).toBe(0);
    expect((await prisma.discordRole.findUnique({ where: { id: R_A } }))?.deletedAt).not.toBeNull();
    expect(await prisma.auditLog.count({ where: { action: 'role.deleted' } })).toBe(1);
  });

  it('le départ du serveur retire les rôles et révoque les sessions', async () => {
    const u = await applyMemberState(prisma, { discordId: U1, username: 'a', roleIds: [R_A] }, { guildId: GUILD_ID });
    await prisma.session.create({ data: { tokenHash: 'h1', userId: u!.id, expiresAt: new Date(Date.now() + 1e6) } });
    await markMemberLeft(prisma, U1, 'test');
    const after = await prisma.user.findUnique({ where: { discordId: U1 } });
    expect(after).toMatchObject({ inGuild: false, roleIds: [] });
    expect(await prisma.session.count()).toBe(0);
  });

  it('ne remplace pas une vérification plus récente par un instantané plus ancien', async () => {
    const t0 = new Date(Date.now() - 60_000);
    await applyMemberState(prisma, { discordId: U1, username: 'a', roleIds: [R_B] }, { guildId: GUILD_ID });
    const skipped = await applyMemberState(
      prisma,
      { discordId: U1, username: 'a', roleIds: [R_A] },
      { guildId: GUILD_ID, now: t0, ifOlderThan: t0 },
    );
    expect(skipped).toBeNull();
    expect((await prisma.user.findUnique({ where: { discordId: U1 } }))?.roleIds).toEqual([R_B]);
  });
});

describe('réconciliation périodique', () => {
  it('rattrape les événements manqués : rôle retiré, rôle supprimé, membre parti', async () => {
    const fake = new FakeDiscord();
    fake.addRole(R_A, 'Rôle A');
    fake.addRole(R_B, 'Rôle B');
    fake.addMember({ id: U1, roles: [R_A, R_B] });
    fake.addMember({ id: U2, roles: [R_A] });
    const client = clientFor(fake);
    await reconcileGuild({ prisma, client, guildId: GUILD_ID });
    await prisma.rolePermission.create({ data: { roleId: R_B, permission: 'dashboard.view' } });

    // Pendant que le bot était hors ligne : U1 perd R_A, R_B est supprimé, U2 quitte le serveur.
    fake.members.get(U1)!.roles = [R_B];
    fake.roles.delete(R_B);
    fake.members.get(U1)!.roles = [];
    fake.members.delete(U2);
    const stats = await reconcileGuild({ prisma, client, guildId: GUILD_ID });

    expect(stats).toMatchObject({ membersSeen: 1, membersLeft: 1, roles: { deleted: 1 } });
    expect((await prisma.user.findUnique({ where: { discordId: U1 } }))?.roleIds).toEqual([]);
    expect((await prisma.user.findUnique({ where: { discordId: U2 } }))?.inGuild).toBe(false);
    expect(await prisma.rolePermission.count()).toBe(0);
  });

  it("n'évince personne et ne supprime rien si Discord échoue en cours de route", async () => {
    const fake = new FakeDiscord();
    fake.addRole(R_A, 'A');
    fake.addMember({ id: U1, roles: [R_A] });
    const client = clientFor(fake);
    await reconcileGuild({ prisma, client, guildId: GUILD_ID });
    fake.down = true;
    await expect(reconcileGuild({ prisma, client, guildId: GUILD_ID })).rejects.toThrow();
    const u = await prisma.user.findUnique({ where: { discordId: U1 } });
    expect(u).toMatchObject({ inGuild: true, roleIds: [R_A] });
    expect((await prisma.discordRole.findUnique({ where: { id: R_A } }))?.deletedAt).toBeNull();
  });

  it("une liste de membres vide ne provoque pas d'éviction de masse", async () => {
    const fake = new FakeDiscord();
    fake.addRole(R_A, 'A');
    fake.addMember({ id: U1, roles: [R_A] });
    const client = clientFor(fake);
    await reconcileGuild({ prisma, client, guildId: GUILD_ID });
    fake.members.clear();
    await reconcileGuild({ prisma, client, guildId: GUILD_ID });
    expect((await prisma.user.findUnique({ where: { discordId: U1 } }))?.inGuild).toBe(true);
  });

  it('purge les sessions expirées', async () => {
    const fake = new FakeDiscord();
    fake.addMember({ id: U1 });
    const client = clientFor(fake);
    await reconcileGuild({ prisma, client, guildId: GUILD_ID });
    const u = await prisma.user.findUniqueOrThrow({ where: { discordId: U1 } });
    await prisma.session.createMany({
      data: [
        { tokenHash: 'old', userId: u.id, expiresAt: new Date(Date.now() - 1000) },
        { tokenHash: 'new', userId: u.id, expiresAt: new Date(Date.now() + 100000) },
      ],
    });
    const stats = await reconcileGuild({ prisma, client, guildId: GUILD_ID });
    expect(stats.sessionsPurged).toBe(1);
  });
});

describe('phase 1.1 — cohérence de la synchronisation', () => {
  it("applyMemberState(ifOlderThan) n'écrase jamais un état plus récent (comparaison atomique)", async () => {
    const t0 = new Date(Date.now() - 10_000);
    await applyMemberState(prisma, { discordId: U1, username: 'a', roleIds: [R_B] }, { guildId: GUILD_ID, now: new Date() }); // événement récent
    const skipped = await applyMemberState(
      prisma,
      { discordId: U1, username: 'a', roleIds: [R_A] },
      { guildId: GUILD_ID, ifOlderThan: t0 },
    );
    expect(skipped).toBeNull();
    expect((await prisma.user.findUniqueOrThrow({ where: { discordId: U1 } })).roleIds).toEqual([R_B]);
  });

  it("applyMemberState(ifOlderThan) écrit si l'état est plus ancien ou absent", async () => {
    const created = await applyMemberState(
      prisma,
      { discordId: U1, username: 'a', roleIds: [R_A] },
      { guildId: GUILD_ID, ifOlderThan: new Date() },
    );
    expect(created?.roleIds).toEqual([R_A]);
    await new Promise((r) => setTimeout(r, 5));
    const updated = await applyMemberState(
      prisma,
      { discordId: U1, username: 'a', roleIds: [R_B] },
      { guildId: GUILD_ID, ifOlderThan: new Date() },
    );
    expect(updated?.roleIds).toEqual([R_B]);
  });

  it('invalidateMember / invalidateAllMembers : le cache n’est plus considéré comme vérifié', async () => {
    await applyMemberState(prisma, { discordId: U1, username: 'a', roleIds: [R_A] }, { guildId: GUILD_ID });
    await applyMemberState(prisma, { discordId: U2, username: 'b', roleIds: [R_A] }, { guildId: GUILD_ID });
    await invalidateMember(prisma, U1);
    expect((await prisma.user.findUniqueOrThrow({ where: { discordId: U1 } })).rolesVerifiedAt).toBeNull();
    expect((await prisma.user.findUniqueOrThrow({ where: { discordId: U2 } })).rolesVerifiedAt).not.toBeNull();
    expect(await invalidateAllMembers(prisma)).toBe(1);
    expect((await prisma.user.findUniqueOrThrow({ where: { discordId: U2 } })).rolesVerifiedAt).toBeNull();
  });

  it('réconciliation : un départ doit être CONFIRMÉ par Discord (absent de la liste ne suffit pas)', async () => {
    const fake = new FakeDiscord();
    fake.addRole(R_A, 'A');
    fake.addMember({ id: U1, roles: [R_A] });
    fake.addMember({ id: U2, roles: [R_A] });
    const client = clientFor(fake);
    await reconcileGuild({ prisma, client, guildId: GUILD_ID });
    // U2 disparaît de la LISTE, mais Discord ne confirme pas son départ (la requête individuelle le renvoie encore).
    const realFetch = fake.fetch;
    const flaky: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes(`/members/${U2}`)) return new Response(JSON.stringify({ message: 'Internal Server Error' }), { status: 500 });
      if (url.includes('/members?')) {
        const res = await realFetch(input, init);
        const list = (await res.json()) as { user: { id: string } }[];
        return new Response(JSON.stringify(list.filter((m) => m.user.id !== U2)), { status: 200 });
      }
      return realFetch(input, init);
    };
    const client2 = new DiscordClient({
      apiBase: 'https://discord.test/api/v10',
      botToken: 'bot',
      fetch: flaky,
      sleep: noSleep,
      maxRetries: 0,
    });
    await new Promise((r) => setTimeout(r, 5));
    const stats = await reconcileGuild({ prisma, client: client2, guildId: GUILD_ID });
    expect(stats.membersLeft).toBe(0);
    const u2 = await prisma.user.findUniqueOrThrow({ where: { discordId: U2 } });
    expect(u2.inGuild).toBe(true); // rien n'est supprimé sur une confirmation impossible…
    expect(u2.rolesVerifiedAt).toBeNull(); // …mais son cache est invalidé : revérification en direct à la prochaine action
  });

  it('réconciliation : un départ confirmé (membre inconnu) retire les droits et révoque les sessions', async () => {
    const fake = new FakeDiscord();
    fake.addRole(R_A, 'A');
    fake.addMember({ id: U1, roles: [R_A] });
    fake.addMember({ id: U2, roles: [R_A] });
    const client = clientFor(fake);
    await reconcileGuild({ prisma, client, guildId: GUILD_ID });
    const u2 = await prisma.user.findUniqueOrThrow({ where: { discordId: U2 } });
    await prisma.session.create({ data: { tokenHash: 'h', userId: u2.id, expiresAt: new Date(Date.now() + 1e6) } });
    fake.members.delete(U2);
    await new Promise((r) => setTimeout(r, 5));
    const stats = await reconcileGuild({ prisma, client, guildId: GUILD_ID });
    expect(stats.membersLeft).toBe(1);
    expect(await prisma.session.count()).toBe(0);
    expect(await prisma.user.findUniqueOrThrow({ where: { discordId: U2 } })).toMatchObject({ inGuild: false, roleIds: [] });
  });
});
