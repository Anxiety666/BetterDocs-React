import { beforeEach, describe, expect, it } from 'vitest';
import { createLogger } from '@robrun/core';
import { onGatewayResynced, onMemberRemove, onMemberUpsert, onRoleDelete, onRoleUpsert, type Ctx, type MemberLike } from '../src/handlers';
import { KeyedQueue } from '../src/queue';
import { resetDb, testPrisma } from '../../../test-support/db';
import { GUILD_ID } from '../../../test-support/fake-discord';

const prisma = testPrisma();
const ctx: Ctx = { prisma, guildId: GUILD_ID, logger: createLogger('test'), queue: new KeyedQueue() };
const U = '500000000000000001';
const R1 = '600000000000000001';
const R2 = '600000000000000002';
const OTHER_GUILD = '999999999999999999';

const fresh = (roles: string[], guild = GUILD_ID): MemberLike => ({
  id: U,
  guild: { id: guild },
  user: { id: U, username: 'joueur', globalName: 'Joueur', avatar: null },
  roles: { cache: { keys: () => new Set(roles).values() } },
});
const role = (id: string, name: string, guild = GUILD_ID) => ({ id, name, guild: { id: guild }, color: 0, position: 1, managed: false });

beforeEach(resetDb);

describe('événements du bot', () => {
  it("ajout, retrait puis départ : l'état suit Discord", async () => {
    await onRoleUpsert(ctx, role(R1, 'Rôle 1'));
    await onMemberUpsert(ctx, fresh([R1]));
    expect((await prisma.user.findUniqueOrThrow({ where: { discordId: U } })).roleIds).toEqual([R1]);
    await onMemberUpsert(ctx, fresh([R1, R2]));
    expect((await prisma.user.findUniqueOrThrow({ where: { discordId: U } })).roleIds.sort()).toEqual([R1, R2]);
    await onMemberUpsert(ctx, fresh([R2]));
    expect((await prisma.user.findUniqueOrThrow({ where: { discordId: U } })).roleIds).toEqual([R2]);
    await onMemberRemove(ctx, { id: U, guild: { id: GUILD_ID } });
    expect(await prisma.user.findUniqueOrThrow({ where: { discordId: U } })).toMatchObject({ inGuild: false, roleIds: [] });
  });

  it('renommage et suppression de rôle', async () => {
    await onRoleUpsert(ctx, role(R1, 'Avant'));
    await onRoleUpsert(ctx, role(R1, 'Après'));
    expect((await prisma.discordRole.findUniqueOrThrow({ where: { id: R1 } })).name).toBe('Après');
    await prisma.rolePermission.create({ data: { roleId: R1, permission: 'dashboard.view' } });
    await onMemberUpsert(ctx, fresh([R1]));
    await onRoleDelete(ctx, { id: R1, guild: { id: GUILD_ID } });
    expect(await prisma.rolePermission.count()).toBe(0);
    expect((await prisma.user.findUniqueOrThrow({ where: { discordId: U } })).roleIds).toEqual([]);
  });

  it('ignore les événements des autres serveurs et @everyone', async () => {
    await onMemberUpsert(ctx, fresh([R1], OTHER_GUILD));
    await onRoleUpsert(ctx, role(R1, 'Étranger', OTHER_GUILD));
    await onRoleUpsert(ctx, role(GUILD_ID, '@everyone'));
    expect(await prisma.user.count()).toBe(0);
    expect(await prisma.discordRole.count()).toBe(0);
    await onMemberUpsert(ctx, fresh([R1]));
    await onMemberRemove(ctx, { id: U, guild: { id: OTHER_GUILD } });
    expect((await prisma.user.findUniqueOrThrow({ where: { discordId: U } })).inGuild).toBe(true);
  });

  it('une erreur de base ne fait pas planter le gestionnaire', async () => {
    const broken = {
      ...ctx,
      prisma: {
        user: {
          findUnique: () => {
            throw new Error('db down');
          },
        },
      } as never,
    };
    await expect(onMemberUpsert(broken, fresh([R1]))).resolves.toBeUndefined();
  });

  it('événements désordonnés dans le temps mais ordonnés par membre : le départ ne précède jamais une arrivée plus ancienne', async () => {
    const slowAdd = onMemberUpsert(ctx, fresh([R1]));
    const leave = onMemberRemove(ctx, { id: U, guild: { id: GUILD_ID } });
    await Promise.all([slowAdd, leave]);
    expect(await prisma.user.findUniqueOrThrow({ where: { discordId: U } })).toMatchObject({ inGuild: false, roleIds: [] });
  });

  it('départ : les sessions du membre sont révoquées immédiatement', async () => {
    await onMemberUpsert(ctx, fresh([R1]));
    const user = await prisma.user.findUniqueOrThrow({ where: { discordId: U } });
    await prisma.session.create({ data: { tokenHash: 'h1', userId: user.id, expiresAt: new Date(Date.now() + 1e6) } });
    await onMemberRemove(ctx, { id: U, guild: { id: GUILD_ID } });
    expect(await prisma.session.count()).toBe(0);
  });

  it("événement non traitable : le cache du membre est INVALIDÉ (jamais conservé comme s'il était à jour)", async () => {
    await onMemberUpsert(ctx, fresh([R1]));
    expect((await prisma.user.findUniqueOrThrow({ where: { discordId: U } })).rolesVerifiedAt).not.toBeNull();
    // L'écriture de l'état échoue (rôle invalide pour la base), l'invalidation, elle, réussit.
    const failing = {
      ...ctx,
      prisma: new Proxy(prisma, {
        get: (t, k) =>
          k === 'user'
            ? new Proxy(t.user, {
                get: (u, m) =>
                  m === 'upsert'
                    ? () => {
                        throw new Error('écriture impossible');
                      }
                    : (u as never)[m],
              })
            : (t as never)[k],
      }),
    };
    await onMemberUpsert(failing, fresh([R2]));
    const after = await prisma.user.findUniqueOrThrow({ where: { discordId: U } });
    expect(after.rolesVerifiedAt).toBeNull();
  });

  it('suppression de rôle non traitable : TOUS les caches sont invalidés (le rôle supprimé ne doit plus accorder de droit)', async () => {
    await onMemberUpsert(ctx, fresh([R1]));
    const failing = {
      ...ctx,
      prisma: new Proxy(prisma, {
        get: (t, k) =>
          k === '$transaction'
            ? () => {
                throw new Error('transaction impossible');
              }
            : (t as never)[k],
      }),
    };
    await onRoleDelete(failing, { id: R1, guild: { id: GUILD_ID } });
    expect((await prisma.user.findUniqueOrThrow({ where: { discordId: U } })).rolesVerifiedAt).toBeNull();
  });

  it('reconnexion de la passerelle : le cache de chaque membre est invalidé', async () => {
    await onMemberUpsert(ctx, fresh([R1]));
    await onGatewayResynced(ctx, 'test');
    expect((await prisma.user.findUniqueOrThrow({ where: { discordId: U } })).rolesVerifiedAt).toBeNull();
  });
});
