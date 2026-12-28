import { describe, expect, it } from 'vitest';
import { handleCenterSend } from '@/server/handlers/discord-center';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';
import { computeChannelPermissions } from '../../../packages/core/src/announcements/discord-permissions';

/** PHASE 13.7.4 — corrections issues de la revue de sécurité indépendante (faux Discord). */
const GUILD = '111111111111111111';

const BIT = (n: number) => 1n << BigInt(n);
const EVERYONE = BIT(10) | BIT(11) | BIT(14) | BIT(15) | BIT(16); // voir, écrire, intégrer, fichiers, historique
const SITE = [
  'admin.access',
  'discord.channels.view',
  'discord.messages.read',
  'discord.messages.send',
  'discord.messages.react',
  'discord.messages.pin',
  'discord.polls.create',
  'discord.schedule.manage',
  'discord.moderation.view',
  'discord.moderation.warn',
  'discord.moderation.delete_message',
  'discord.moderation.timeout',
  'discord.moderation.kick',
  'discord.moderation.ban',
  'discord.moderation.manage',
];

/** PHASE 13.7.6 — le propriétaire du serveur a tous les droits sur Discord, même sans rôle Administrateur ni rôle du tout. */
let env: Env;
const db = () => testPrisma();
let seq = 0;
const key = () => `p${String(++seq).padStart(6, '0')}abcdefghij`;
const json = async <T = Record<string, unknown>>(r: Response) => (await r.json()) as T;

describe('permissions : propriétaire du serveur (pur)', () => {
  const ctx = { guildId: GUILD, roles: [{ id: GUILD, name: '@everyone', color: 0, position: 0, managed: false, permissions: '0' }] };
  const channel = { overwrites: [{ id: GUILD, type: 'role' as const, allow: '0', deny: String(BIT(10)) }] };
  it('le propriétaire voit et écrit partout ; un autre membre sans droit non', () => {
    expect(computeChannelPermissions({ ...ctx, ownerId: 'o1' }, channel, { id: 'o1', roleIds: [] }) & BIT(11)).toBe(BIT(11));
    expect(computeChannelPermissions({ ...ctx, ownerId: 'o1' }, channel, { id: 'o2', roleIds: [] })).toBe(0n);
    expect(computeChannelPermissions(ctx, channel, { id: 'o1', roleIds: [] })).toBe(0n);
  });
});

describe('DISCORD CONTROL CENTER : le propriétaire du serveur peut écrire', () => {
  it('sans aucun droit Discord par rôle, le propriétaire envoie ; un autre membre identique est refusé', async () => {
    env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
    const R_BOT = '730000000000000045';
    const R_SITE = '730000000000000042';
    env.fake.addRole(R_BOT, 'El Zobbot', 50, { permissions: String(EVERYONE) });
    env.fake.addRole(R_SITE, 'Gestion du site', 25, { permissions: '0' });
    await db().discordRole.createMany({
      data: [
        { id: R_BOT, name: 'El Zobbot', position: 50 },
        { id: R_SITE, name: 'Gestion du site', position: 25 },
      ],
    });
    await db().rolePermission.createMany({ data: SITE.map((permission) => ({ roleId: R_SITE, permission })) });
    env.fake.botRoles = [R_BOT];
    env.fake.everyonePermissions = '0';
    env.fake.addChannel('740000000000000001', 'general', [{ id: R_BOT, type: 0, allow: String(EVERYONE), deny: '0' }]);
    const proprio = await member(env, 'proprietaire', [R_SITE]);
    const autre = await member(env, 'autre', [R_SITE]);
    env.fake.guildOwnerId = proprio.id;
    await db().discordCenterSettings.upsert({
      where: { id: 'center' },
      create: { id: 'center', readEnabled: true, sendEnabled: true, updatedAt: new Date() },
      update: { readEnabled: true, sendEnabled: true },
    });
    const post = (s: LoginResult) =>
      handleCenterSend(
        env.deps,
        request('/x', {
          cookie: s.cookie!,
          csrf: s.csrf!,
          method: 'POST',
          body: { idempotencyKey: key(), compose: { content: 'bonjour' } },
        }),
        '740000000000000001',
      );
    expect((await post(autre.session)).status).toBe(404);
    const r = await post(proprio.session);
    expect(r.status, JSON.stringify(await json(r.clone()))).toBe(201);
    expect(env.fake.messagesIn('740000000000000001')).toHaveLength(1);
  });
});
