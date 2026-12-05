import { beforeEach, describe, expect, it } from 'vitest';
import { DiscordClient, applyMemberState, policyFor, resolveAccess, type ResolveDeps } from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';
import { FakeDiscord, GUILD_ID, OWNER_ID } from '../../../test-support/fake-discord';

const prisma = testPrisma();
const U1 = '500000000000000001';
const R_A = '600000000000000001';
const R_B = '600000000000000002';
const settings = { permissionsMaxAgeSeconds: 300, sensitiveMaxAgeSeconds: 60, staleGraceSeconds: 3600 };

let fake: FakeDiscord;
let deps: ResolveDeps;
let userId: string;

async function seed(rolesVerifiedAgoSeconds: number, roleIds = [R_A]) {
  await prisma.discordRole.createMany({ data: [{ id: R_A, name: 'A' }, { id: R_B, name: 'B' }] });
  await prisma.rolePermission.createMany({
    data: [
      { roleId: R_A, permission: 'dashboard.view' },
      { roleId: R_A, permission: 'permissions.manage' },
      { roleId: R_B, permission: 'profile.view' },
    ],
  });
  const u = await applyMemberState(prisma, { discordId: U1, username: 'u1', roleIds }, { guildId: GUILD_ID, now: new Date(Date.now() - rolesVerifiedAgoSeconds * 1000) });
  userId = u!.id;
}

beforeEach(async () => {
  await resetDb();
  fake = new FakeDiscord();
  fake.addMember({ id: U1, username: 'u1', roles: [R_A] });
  deps = {
    prisma,
    discord: new DiscordClient({ apiBase: 'https://discord.test/api/v10', botToken: 'bot', fetch: fake.fetch, sleep: async () => {}, maxRetries: 0 }),
    guildId: GUILD_ID,
    ownerDiscordId: OWNER_ID,
  };
});

describe('résolution des droits', () => {
  it('utilise le cache quand la vérification est récente (aucun appel Discord)', async () => {
    await seed(10);
    const r = await resolveAccess(deps, userId, policyFor(['dashboard.view'], settings));
    expect(r.status).toBe('ok');
    expect(fake.calls.length).toBe(0);
  });

  it('cumule les permissions de plusieurs rôles', async () => {
    await seed(10, [R_A, R_B]);
    const r = await resolveAccess(deps, userId, policyFor([], settings));
    expect(r.status === 'ok' && [...r.permissions].sort()).toEqual(['dashboard.view', 'permissions.manage', 'profile.view']);
  });

  it("revérifie en direct pour une action sensible et applique le retrait d'un rôle", async () => {
    await seed(120); // plus vieux que 60 s
    fake.members.get(U1)!.roles = []; // rôle retiré sur Discord, événement non reçu
    const r = await resolveAccess(deps, userId, policyFor(['permissions.manage'], settings));
    expect(r.status === 'ok' && r.permissions.size).toBe(0);
    expect(fake.calls.length).toBe(1);
  });

  it("une permission ordinaire tolère un cache de 2 min, pas une action sensible", async () => {
    await seed(120);
    expect((await resolveAccess(deps, userId, policyFor(['dashboard.view'], settings))).status).toBe('ok');
    expect(fake.calls.length).toBe(0);
    await resolveAccess(deps, userId, policyFor(['admin.access'], settings));
    expect(fake.calls.length).toBe(1);
  });

  it("Discord indisponible : une action sensible n'obtient AUCUN privilège", async () => {
    await seed(120);
    fake.down = true;
    expect((await resolveAccess(deps, userId, policyFor(['permissions.manage'], settings))).status).toBe('unverifiable');
  });

  it('Discord indisponible : une action ordinaire reste tolérée dans la fenêtre de grâce, marquée dégradée', async () => {
    await seed(600);
    fake.down = true;
    const r = await resolveAccess(deps, userId, policyFor(['dashboard.view'], settings));
    expect(r.status).toBe('ok');
    expect(r.status === 'ok' && r.degraded).toBe(true);
  });

  it('Discord indisponible au-delà de la fenêtre de grâce : accès refusé', async () => {
    await seed(7200);
    fake.down = true;
    expect((await resolveAccess(deps, userId, policyFor(['dashboard.view'], settings))).status).toBe('unverifiable');
  });

  it('jeton du bot invalide (401) : traité comme non vérifiable, pas comme autorisé', async () => {
    await seed(120);
    fake.forceStatus = 401;
    expect((await resolveAccess(deps, userId, policyFor(['permissions.manage'], settings))).status).toBe('unverifiable');
  });

  it("départ du serveur pendant la session : accès refusé et état mis à jour", async () => {
    await seed(120);
    fake.members.delete(U1);
    expect((await resolveAccess(deps, userId, policyFor(['permissions.manage'], settings))).status).toBe('not_in_guild');
    expect((await prisma.user.findUnique({ where: { id: userId } }))?.inGuild).toBe(false);
  });

  it('un utilisateur marqué hors serveur est refusé sans appel Discord', async () => {
    await seed(10);
    await prisma.user.update({ where: { id: userId }, data: { inGuild: false } });
    expect((await resolveAccess(deps, userId, policyFor([], settings))).status).toBe('not_in_guild');
    expect(fake.calls.length).toBe(0);
  });

  it("n'applique pas les permissions d'un rôle supprimé", async () => {
    await seed(10);
    await prisma.discordRole.update({ where: { id: R_A }, data: { deletedAt: new Date() } });
    const r = await resolveAccess(deps, userId, policyFor([], settings));
    expect(r.status === 'ok' && r.permissions.size).toBe(0);
  });

  it("l'administrateur principal détient tout, mais doit toujours être membre du serveur", async () => {
    await seed(10);
    const owner = await applyMemberState(prisma, { discordId: OWNER_ID, username: 'owner', roleIds: [] }, { guildId: GUILD_ID });
    const r = await resolveAccess(deps, owner!.id, policyFor([], settings));
    expect(r.status === 'ok' && r.isOwner && r.permissions.has('permissions.manage')).toBe(true);
    await prisma.user.update({ where: { id: owner!.id }, data: { inGuild: false } });
    expect((await resolveAccess(deps, owner!.id, policyFor([], settings))).status).toBe('not_in_guild');
  });
});
