import { beforeEach, describe, expect, it } from 'vitest';
import { DiscordClient, applyMemberState, invalidateMember, policyFor, resolveAccess, type ResolveDeps } from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';
import { FakeDiscord, GUILD_ID, OWNER_ID } from '../../../test-support/fake-discord';
import { noSleep } from '../../../test-support/noop';

const prisma = testPrisma();
const U1 = '500000000000000001';
const R_A = '600000000000000001';
const R_B = '600000000000000002';
const settings = { permissionsMaxAgeSeconds: 60, sensitiveMaxAgeSeconds: 10 };

let fake: FakeDiscord;
let deps: ResolveDeps;
let userId: string;

async function seed(rolesVerifiedAgoSeconds: number, roleIds = [R_A]) {
  await prisma.discordRole.createMany({
    data: [
      { id: R_A, name: 'A' },
      { id: R_B, name: 'B' },
    ],
  });
  await prisma.rolePermission.createMany({
    data: [
      { roleId: R_A, permission: 'dashboard.view' },
      { roleId: R_A, permission: 'permissions.manage' },
      { roleId: R_B, permission: 'profile.view' },
    ],
  });
  const u = await applyMemberState(
    prisma,
    { discordId: U1, username: 'u1', roleIds },
    { guildId: GUILD_ID, now: new Date(Date.now() - rolesVerifiedAgoSeconds * 1000) },
  );
  userId = u!.id;
}

beforeEach(async () => {
  await resetDb();
  fake = new FakeDiscord();
  fake.addMember({ id: U1, username: 'u1', roles: [R_A] });
  deps = {
    prisma,
    discord: new DiscordClient({
      apiBase: 'https://discord.test/api/v10',
      botToken: 'bot',
      fetch: fake.fetch,
      sleep: noSleep,
      maxRetries: 0,
    }),
    guildId: GUILD_ID,
    ownerDiscordIds: [OWNER_ID],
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

  it('fraîcheur : ordinaire = cache valable 60 s ; sensible = 10 s ; au-delà, vérification Discord en direct', async () => {
    await seed(45);
    await resolveAccess(deps, userId, policyFor(['dashboard.view'], settings));
    expect(fake.calls.length).toBe(0); // 45 s < 60 s : cache accepté
    await resolveAccess(deps, userId, policyFor(['admin.access'], settings));
    expect(fake.calls.length).toBe(1); // 45 s > 10 s : sensible => direct
  });

  it('plus AUCUNE tolérance ordinaire : cache de 61 s + Discord indisponible => refus', async () => {
    await seed(61);
    fake.down = true;
    expect((await resolveAccess(deps, userId, policyFor(['dashboard.view'], settings))).status).toBe('unverifiable');
  });

  it("l'ancienne tolérance d'une heure n'existe plus (cache de 10 min, 2 h, Discord indisponible)", async () => {
    for (const age of [600, 7200]) {
      await resetDb();
      await seed(age);
      fake.down = true;
      expect((await resolveAccess(deps, userId, policyFor(['dashboard.view'], settings))).status).toBe('unverifiable');
    }
  });

  it("une action modifiante exige une vérification EN DIRECT (fresh) même si le cache date d'une seconde", async () => {
    await seed(1);
    await resolveAccess(deps, userId, policyFor(['permissions.manage'], settings, { fresh: true }));
    expect(fake.calls.length).toBe(1);
  });

  it('vérifications simultanées du même utilisateur : un seul appel Discord (anti-redondance)', async () => {
    await seed(300);
    const rs = await Promise.all(Array.from({ length: 8 }, () => resolveAccess(deps, userId, policyFor(['dashboard.view'], settings))));
    expect(rs.every((r) => r.status === 'ok')).toBe(true);
    expect(fake.calls.filter((c) => c.path.includes('/members/')).length).toBe(1);
  });

  it("une exigence plus stricte ne réutilise pas le résultat d'une vérification plus laxiste en cours", async () => {
    await seed(30);
    const [lax, strict] = await Promise.all([
      resolveAccess(deps, userId, policyFor(['dashboard.view'], settings)),
      resolveAccess(deps, userId, policyFor(['dashboard.view'], settings, { fresh: true })),
    ]);
    expect(lax.status).toBe('ok');
    expect(strict.status).toBe('ok');
    expect(fake.calls.length).toBe(1); // seule la requête stricte a dû aller chercher l'état en direct
  });

  it('invalidation par le bot : le cache invalidé force une vérification en direct, qui reflète le retrait de rôle', async () => {
    await seed(1);
    fake.members.get(U1)!.roles = [];
    await invalidateMember(prisma, U1);
    const r = await resolveAccess(deps, userId, policyFor(['dashboard.view'], settings));
    expect(r.status === 'ok' && r.permissions.size).toBe(0);
    expect(fake.calls.length).toBe(1);
  });

  it("un événement du bot traité PENDANT la vérification n'est pas écrasé par la réponse (plus ancienne)", async () => {
    await seed(300);
    // Réponse Discord « ancienne » (rôle A) ; pendant l'appel, le bot enregistre le retrait du rôle (événement plus récent).
    const slowFetch: typeof fetch = async (input, init) => {
      const res = await fake.fetch(input, init);
      await applyMemberState(prisma, { discordId: U1, username: 'u1', roleIds: [] }, { guildId: GUILD_ID });
      return res;
    };
    deps = {
      ...deps,
      discord: new DiscordClient({
        apiBase: 'https://discord.test/api/v10',
        botToken: 'bot',
        fetch: slowFetch,
        sleep: noSleep,
        maxRetries: 0,
      }),
    };
    const r = await resolveAccess(deps, userId, policyFor(['dashboard.view'], settings));
    expect(r.status === 'ok' && r.roleIds).toEqual([]);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).roleIds).toEqual([]);
  });

  it('disjoncteur : après 3 pannes Discord consécutives, plus aucun appel pendant 5 s, puis reprise', async () => {
    await seed(300);
    let offset = 0;
    deps = { ...deps, now: () => new Date(Date.now() + offset) };
    fake.down = true;
    for (let i = 0; i < 3; i++)
      expect((await resolveAccess(deps, userId, policyFor(['dashboard.view'], settings))).status).toBe('unverifiable');
    const callsAfterThree = fake.calls.length;
    expect(callsAfterThree).toBeGreaterThanOrEqual(3);
    expect((await resolveAccess(deps, userId, policyFor(['dashboard.view'], settings))).status).toBe('unverifiable');
    expect(fake.calls.length).toBe(callsAfterThree); // disjoncteur ouvert : aucun appel
    offset += 6_000;
    fake.down = false;
    expect((await resolveAccess(deps, userId, policyFor(['dashboard.view'], settings))).status).toBe('ok');
  });

  it('jeton du bot invalide (401) : traité comme non vérifiable, pas comme autorisé', async () => {
    await seed(120);
    fake.forceStatus = 401;
    expect((await resolveAccess(deps, userId, policyFor(['permissions.manage'], settings))).status).toBe('unverifiable');
  });

  it('départ du serveur pendant la session : accès refusé et état mis à jour', async () => {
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
