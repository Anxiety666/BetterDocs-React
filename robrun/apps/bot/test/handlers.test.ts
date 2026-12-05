import { beforeEach, describe, expect, it } from 'vitest';
import { createLogger } from '@robrun/core';
import { onMemberRemove, onMemberUpsert, onRoleDelete, onRoleUpsert, type Ctx, type MemberLike } from '../src/handlers';
import { resetDb, testPrisma } from '../../../test-support/db';
import { GUILD_ID } from '../../../test-support/fake-discord';

const prisma = testPrisma();
const ctx: Ctx = { prisma, guildId: GUILD_ID, logger: createLogger('test') };
const U = '500000000000000001';
const R1 = '600000000000000001';
const R2 = '600000000000000002';
const OTHER_GUILD = '999999999999999999';

const fresh = (roles: string[], guild = GUILD_ID): MemberLike => ({
  id: U, guild: { id: guild }, user: { id: U, username: 'joueur', globalName: 'Joueur', avatar: null },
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

  it("une erreur de base ne fait pas planter le gestionnaire", async () => {
    const broken = { ...ctx, prisma: { user: { findUnique: () => { throw new Error('db down'); } } } as never };
    await expect(onMemberUpsert(broken, fresh([R1]))).resolves.toBeUndefined();
  });
});
