import { beforeEach, describe, expect, it } from 'vitest';
import {
  DiscordClient,
  buildPanel,
  saveRecruitmentConfig,
  saveTicketCategory,
  saveWelcomeConfig,
  toggleSelfRole,
  type CenterDeps,
  type TicketViewer,
} from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';
import { FakeDiscord, GUILD_ID } from '../../../test-support/fake-discord';
import { noSleep } from '../../../test-support/noop';

/** PHASE 13.7.5 — correctifs de la revue de sécurité indépendante (rôles automatiques, confidentialité des tickets, import, vocaux). */
const prisma = testPrisma();
const BOT_ROLE = '820000000000000010';
const STAFF = '820000000000000011';
const HIGH = '820000000000000012';
const PLAIN = '820000000000000013';
const CRIT = '820000000000000014';
const MANAGED = '820000000000000015';
const CAT_CH = '830000000000000050';
const TEXT_CH = '830000000000000051';
const VOICE_TRIGGER = '830000000000000052';
const USER_A = '810000000000000021';
const USER_B = '810000000000000022';
const STAFF_DISCORD = '810000000000000023';
const OTHER_STAFF = '810000000000000024';

let fake: FakeDiscord;
let deps: CenterDeps;
let staff: TicketViewer;

beforeEach(async () => {
  await resetDb();
  fake = new FakeDiscord();
  fake.addRole(BOT_ROLE, 'El Zobbot', 50, { permissions: String((1n << 28n) | (1n << 4n) | (1n << 10n)) });
  fake.addRole(STAFF, 'Recruteurs', 20, { permissions: '0' });
  fake.addRole(HIGH, 'Chef', 60, { permissions: '0' });
  fake.addRole(PLAIN, 'Éclaireur', 5, { permissions: String(1n << 11n) });
  fake.addRole(CRIT, 'Modération', 6, { permissions: String(1n << 1n) });
  fake.addRole(MANAGED, 'Intégration', 7, { permissions: '0', managed: true });
  fake.botRoles = [BOT_ROLE];
  fake.addMember({ id: USER_A, username: 'alice', roles: [] });
  fake.addMember({ id: USER_B, username: 'bob', roles: [] });
  fake.addMember({ id: STAFF_DISCORD, username: 'rec', roles: [STAFF] });
  fake.addMember({ id: OTHER_STAFF, username: 'autre', roles: [] });
  fake.addChannel(CAT_CH, 'Tickets', [], 4);
  fake.addChannel(TEXT_CH, 'bienvenue', [], 0);
  fake.addChannel(VOICE_TRIGGER, 'Créer un salon', [], 2);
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
    now: () => new Date(),
  };
  const u = await prisma.user.create({ data: { discordId: STAFF_DISCORD, username: 'rec', roleIds: [STAFF], inGuild: true } });
  staff = { userId: u.id, discordId: STAFF_DISCORD, username: 'rec', roleIds: [STAFF], isOwner: false };
});

const welcomeInput = (over: Record<string, unknown> = {}) => ({
  enabled: true,
  welcomeChannelId: TEXT_CH,
  welcomeMessage: {
    title: 'Bienvenue {membre}',
    description: 'Nous sommes {nombre} sur {serveur}.',
    color: 0x3fa7a0,
    footer: '',
    banner: null,
  },
  leaveEnabled: false,
  leaveChannelId: null,
  leaveMessage: { title: '', description: '', color: 0, footer: '', banner: null },
  rulesChannelId: TEXT_CH,
  rulesText: 'Respect.',
  rulesRoleId: PLAIN,
  steps: [{ id: 'presentation', title: 'Présentez-vous', text: 'Dites bonjour.' }],
  selfRoleIds: [PLAIN],
  ...over,
});

const category = (over: Record<string, unknown> = {}) => ({
  key: 'aide',
  label: 'Assistance',
  description: '',
  kind: 'SUPPORT' as const,
  handlerRoleIds: [STAFF],
  parentChannelId: CAT_CH,
  questions: [{ id: 'sujet', label: 'Votre souci', required: true, maxLength: 200 }],
  firstResponseMin: 60,
  resolveMin: 600,
  confidential: false,
  enabled: true,
  position: 0,
  ...over,
});

const viewerOf = () => ({ userId: staff.userId, discordId: staff.discordId, username: 'rec' });
const recruit = (over: Record<string, unknown> = {}) => ({
  enabled: true,
  questions: [{ id: 'motivation', label: 'Motivation', required: true, maxLength: 300 }],
  notifyChannelId: TEXT_CH,
  acceptRoleId: PLAIN,
  acceptedTemplate: 'Bienvenue {membre}',
  refusedTemplate: '',
  ...over,
});

describe('revue de sécurité 13.7.5 — rôles attribués automatiquement', () => {
  it('refuse un rôle qui porte une permission du site, à la configuration ET à l’attribution', async () => {
    const role = await prisma.discordRole.upsert({
      where: { id: PLAIN },
      update: {},
      create: { id: PLAIN, name: 'Éclaireur', position: 5, permissions: '0' } as never,
    });
    expect((await saveWelcomeConfig(deps, viewerOf(), welcomeInput() as never)).ok).toBe(true);
    await prisma.rolePermission.create({ data: { roleId: role.id, permission: 'members.view' } });
    expect(await saveWelcomeConfig(deps, viewerOf(), welcomeInput() as never)).toMatchObject({ ok: false, code: 'role_interdit' });
    expect(await saveRecruitmentConfig(deps, staff, recruit() as never)).toMatchObject({ ok: false, code: 'role_interdit' });
    // attribution : la configuration existait avant l'octroi (cas d'un droit accordé après coup)
    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    await saveWelcomeConfig(deps, viewerOf(), welcomeInput());
    await prisma.rolePermission.create({ data: { roleId: role.id, permission: 'members.view' } });
    expect(await toggleSelfRole(deps, USER_A, PLAIN)).toMatchObject({ ok: false, code: 'role_interdit' });
  });

  it('refuse qu’un rôle gestionnaire de tickets soit aussi attribuable automatiquement (et inversement)', async () => {
    await prisma.discordRole.upsert({
      where: { id: PLAIN },
      update: {},
      create: { id: PLAIN, name: 'Éclaireur', position: 5, permissions: '0' } as never,
    });
    await saveTicketCategory(deps, staff, category({ handlerRoleIds: [PLAIN], key: 'x' }));
    expect(await saveWelcomeConfig(deps, viewerOf(), welcomeInput() as never)).toMatchObject({ ok: false, code: 'role_interdit' });
    await prisma.ticketCategory.deleteMany({});
    expect((await saveWelcomeConfig(deps, viewerOf(), welcomeInput() as never)).ok).toBe(true);
    expect(await saveTicketCategory(deps, staff, category({ handlerRoleIds: [PLAIN] }))).toMatchObject({
      ok: false,
      code: 'role_interdit',
    });
  });
});

describe('revue de sécurité 13.7.5 — tickets confidentiels', () => {
  it('le panneau public ne publie pas le libellé d’une catégorie confidentielle', async () => {
    await saveTicketCategory(deps, staff, category());
    await saveTicketCategory(deps, staff, category({ key: 'plainte', label: 'Plainte interne', confidential: true }));
    const t = await buildPanel(deps, { kind: 'tickets', banner: null });
    if (!t.ok) throw new Error(t.code);
    expect(JSON.stringify(t.body)).not.toContain('Plainte interne');
    expect(JSON.stringify(t.body)).toContain('Assistance');
  });
});
