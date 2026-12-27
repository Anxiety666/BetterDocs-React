import { beforeEach, describe, expect, it } from 'vitest';
import {
  DiscordClient,
  createLogger,
  saveRecruitmentConfig,
  saveTicketCategory,
  saveVoiceConfig,
  saveWelcomeConfig,
  type CenterDeps,
} from '@robrun/core';
import { startManagerGateway } from '../src/manager/gateway';
import {
  handleManagerInteraction,
  isManagerCustomId,
  type ManagerEnv,
  type ManagerInteractionLike,
  type ModalSpec,
} from '../src/manager/interactions';
import { resetDb, testPrisma } from '../../../test-support/db';
import { FakeDiscord, GUILD_ID } from '../../../test-support/fake-discord';
import { noSleep } from '../../../test-support/noop';

/** PHASE 13.7.5 — interactions et passerelle du SERVER MANAGER côté bot (faux Discord, base réelle, aucune action réelle). */
const prisma = testPrisma();
const logger = createLogger('test');
const BOT_ROLE = '820000000000000010';
const STAFF = '820000000000000011';
const PLAIN = '820000000000000013';
const CAT_CH = '830000000000000050';
const TEXT_CH = '830000000000000051';
const TRIGGER = '830000000000000052';
const ALICE = '810000000000000021';
const BOB = '810000000000000022';
const REC = '810000000000000023';

let fake: FakeDiscord;
let deps: CenterDeps;
let env: ManagerEnv;
let staffViewer: { userId: string; discordId: string; username: string };

beforeEach(async () => {
  await resetDb();
  fake = new FakeDiscord();
  fake.addRole(BOT_ROLE, 'El Zobbot', 50, { permissions: String((1n << 28n) | (1n << 4n) | (1n << 10n)) });
  fake.addRole(STAFF, 'Recruteurs', 20, { permissions: '0' });
  fake.addRole(PLAIN, 'Éclaireur', 5, { permissions: String(1n << 11n) });
  fake.botRoles = [BOT_ROLE];
  fake.addMember({ id: ALICE, username: 'alice', roles: [] });
  fake.addMember({ id: BOB, username: 'bob', roles: [] });
  fake.addMember({ id: REC, username: 'rec', roles: [STAFF] });
  fake.addChannel(CAT_CH, 'Tickets', [], 4);
  fake.addChannel(TEXT_CH, 'bienvenue', [], 0);
  fake.addChannel(TRIGGER, 'Créer un salon', [], 2);
  const discord = new DiscordClient({
    apiBase: 'https://discord.test/api/v10',
    botToken: 'bot',
    fetch: fake.fetch,
    sleep: noSleep,
    maxRetries: 0,
  });
  deps = { prisma, discord, guildId: GUILD_ID, now: () => new Date() };
  env = { prisma, discord, guildId: GUILD_ID, siteUrl: null, logger, now: () => new Date(), ownerDiscordIds: [] };
  const u = await prisma.user.create({ data: { discordId: REC, username: 'rec', roleIds: [STAFF], inGuild: true } });
  staffViewer = { userId: u.id, discordId: REC, username: 'rec' };
});

interface Recorded {
  replies: { content?: string; components?: unknown[] }[];
  modal: ModalSpec | null;
  deferred: boolean;
}
function click(
  customId: string,
  userId: string,
  opts: { values?: string[]; modal?: Record<string, string>; guildId?: string } = {},
): { i: ManagerInteractionLike; rec: Recorded } {
  const rec: Recorded = { replies: [], modal: null, deferred: false };
  const i: ManagerInteractionLike = {
    id: 'i1',
    guildId: opts.guildId ?? GUILD_ID,
    user: { id: userId, bot: false, username: userId === ALICE ? 'alice' : userId === BOB ? 'bob' : 'rec' },
    customId,
    kind: opts.modal ? 'modal' : 'component',
    ...(opts.values ? { values: opts.values } : {}),
    field: (id) => opts.modal?.[id] ?? '',
    reply: (p) => Promise.resolve(void rec.replies.push(p)),
    deferReply: () => Promise.resolve(void (rec.deferred = true)),
    editReply: (p) => Promise.resolve(void rec.replies.push(p)),
    showModal: (m) => Promise.resolve(void (rec.modal = m)),
  };
  return { i, rec };
}
const noVoice = { membersIn: () => [] as string[] };
const run = async (c: ReturnType<typeof click>, voice = noVoice) => handleManagerInteraction(env, voice, c.i);
const last = (c: ReturnType<typeof click>) => c.rec.replies.at(-1)?.content ?? '';

const category = {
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
};

describe('interactions du SERVER MANAGER (bot)', () => {
  it('ne traite que ses propres identifiants et refuse un autre serveur', async () => {
    expect(isManagerCustomId('tkt:open')).toBe(true);
    expect(isManagerCustomId('evt:1:yes')).toBe(false);
    expect(await run(click('evt:1:yes', ALICE))).toBe(false);
    const c = click('tkt:open', ALICE, { values: ['aide'], guildId: '999999999999999999' });
    expect(await run(c)).toBe(true);
    expect(last(c)).toContain('serveur du clan');
    expect(c.rec.modal).toBeNull();
  });

  it('ticket : menu → formulaire → salon privé + message d’accueil ; catégorie confidentielle invisible', async () => {
    await saveTicketCategory(deps, staffViewer as never, category);
    await saveTicketCategory(
      deps,
      staffViewer as never,
      { ...category, key: 'finance', label: 'Finance', kind: 'FINANCE', confidential: true } as never,
    );
    const menu = click('tkt:open', ALICE, { values: ['aide'] });
    await run(menu);
    expect(menu.rec.modal?.customId).toBe('tkt:form:aide');
    expect(menu.rec.modal?.fields.map((f) => f.id)).toEqual(['subject', 'sujet']);
    const hidden = click('tkt:open', ALICE, { values: ['finance'] });
    await run(hidden);
    expect(hidden.rec.modal).toBeNull();
    expect(last(hidden)).toContain('pas disponible');
    const forced = click('tkt:form:finance', ALICE, { modal: { subject: 'x', sujet: 'y' } });
    await run(forced);
    expect(last(forced)).toContain('pas disponible');
    expect(await prisma.ticket.count()).toBe(0);
    const submit = click('tkt:form:aide', ALICE, { modal: { subject: 'Bloqué', sujet: 'Je bloque' } });
    await run(submit);
    expect(last(submit)).toMatch(/Ticket n° 1 ouvert/);
    expect(await prisma.ticket.count()).toBe(1);
    const t = await prisma.ticket.findFirstOrThrow();
    expect(fake.messagesIn(t.channelId ?? '').length).toBeGreaterThan(0);
  });

  it('ticket : fermer/prendre en charge revérifient les rôles EN DIRECT', async () => {
    await saveTicketCategory(deps, staffViewer as never, category);
    await run(click('tkt:form:aide', ALICE, { modal: { subject: 'S', sujet: 'Q' } }));
    const bobClose = click('tkt:close:1', BOB);
    await run(bobClose);
    expect(last(bobClose)).toContain('ne pouvez pas');
    const claim = click('tkt:claim:1', REC);
    await run(claim);
    expect(last(claim)).toContain('pris en charge');
    // Le rôle est retiré sur Discord : le clic suivant est refusé sans attendre un cache.
    fake.members.get(REC)!.roles = [];
    const again = click('tkt:claim:1', REC);
    await run(again);
    expect(last(again)).toContain('ne pouvez pas');
    const own = click('tkt:close:1', ALICE);
    await run(own);
    expect(last(own)).toContain('fermé');
  });

  it('candidature : formulaire, notification sans réponse, une seule en cours', async () => {
    await saveRecruitmentConfig(deps, staffViewer, {
      enabled: true,
      questions: [{ id: 'motivation', label: 'Motivation', required: true, maxLength: 300 }],
      notifyChannelId: TEXT_CH,
      acceptRoleId: PLAIN,
      acceptedTemplate: '',
      refusedTemplate: '',
    });
    const open = click('rec:apply', ALICE);
    await run(open);
    expect(open.rec.modal?.customId).toBe('rec:form');
    const send = click('rec:form', ALICE, { modal: { motivation: 'Secret motivation' } });
    await run(send);
    expect(last(send)).toContain('Candidature n° 1');
    expect(JSON.stringify([...fake.messages.values()])).not.toContain('Secret motivation');
    const twice = click('rec:form', ALICE, { modal: { motivation: 'encore' } });
    await run(twice);
    expect(last(twice)).toContain('déjà une candidature');
  });

  it('règlement : n’attribue que le rôle configuré, jamais celui d’un identifiant forgé', async () => {
    await saveWelcomeConfig(deps, staffViewer, {
      enabled: true,
      welcomeChannelId: TEXT_CH,
      welcomeMessage: { title: 'Salut', description: 'Bienvenue', color: 1, footer: '', banner: null },
      leaveEnabled: false,
      leaveChannelId: null,
      leaveMessage: { title: '', description: '', color: 0, footer: '', banner: null },
      rulesChannelId: TEXT_CH,
      rulesText: 'Respect',
      rulesRoleId: PLAIN,
      steps: [],
      selfRoleIds: [],
    });
    const forged = click(`mgr:selfrole:${STAFF}`, ALICE);
    await run(forged);
    expect(last(forged)).toContain('pas proposé');
    expect(fake.members.get(ALICE)!.roles).not.toContain(STAFF);
    const rules = click('mgr:rules', ALICE);
    await run(rules);
    expect(last(rules)).toContain('terminée');
    expect(fake.members.get(ALICE)!.roles).toContain(PLAIN);
  });
});

describe('passerelle du SERVER MANAGER (bot)', () => {
  const voiceCfg = {
    enabled: true,
    triggerChannelId: TRIGGER,
    categoryId: CAT_CH,
    nameTemplate: 'Salon de {pseudo}',
    defaultLimit: 4,
    maxLimit: 10,
    deleteWhenEmpty: true,
    emptyDelaySec: 30,
  };
  const make = (now: () => Date = () => new Date()) => startManagerGateway({ deps, prisma, logger, now });
  const wait = async (cond: () => Promise<boolean>, ms = 3_000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await cond()) return true;
      await new Promise((r) => setTimeout(r, 40));
    }
    return false;
  };

  it('salon déclencheur → salon temporaire et panneau ; le propriétaire seul le pilote ; suppression seulement si l’occupation est connue', async () => {
    await saveVoiceConfig(deps, staffViewer, voiceCfg);
    const gw = make();
    gw.onPacket({
      t: 'VOICE_STATE_UPDATE',
      d: { guild_id: GUILD_ID, user_id: ALICE, channel_id: TRIGGER, member: { user: { username: 'alice' } } },
    });
    expect(await wait(async () => (await prisma.tempVoiceChannel.count()) === 1)).toBe(true);
    const row = await prisma.tempVoiceChannel.findFirstOrThrow();
    expect(await wait(() => Promise.resolve(fake.messagesIn(row.channelId).length > 0))).toBe(true);
    expect(gw.membersIn(row.channelId)).toEqual([ALICE]);
    const panelId = `vox:lock:${row.channelId}`;
    const intruder = click(panelId, BOB);
    await handleManagerInteraction(env, gw, intruder.i);
    expect(last(intruder)).toContain('propriétaire');
    const owner = click(panelId, ALICE);
    await handleManagerInteraction(env, gw, owner.i);
    expect(last(owner)).toContain('verrouillé');
    // Occupation inconnue (coupure) : aucune suppression.
    gw.onPacket({ t: 'VOICE_STATE_UPDATE', d: { guild_id: GUILD_ID, user_id: ALICE, channel_id: null } });
    gw.markUnknown();
    await gw.sweepOnce();
    await prisma.tempVoiceChannel.updateMany({ data: { emptySince: new Date(Date.now() - 120_000) } });
    await gw.sweepOnce();
    expect(fake.channels.has(row.channelId)).toBe(true);
    // État rétabli par GUILD_CREATE : le salon vide est supprimé.
    gw.onPacket({ t: 'GUILD_CREATE', d: { id: GUILD_ID, voice_states: [] } });
    await gw.sweepOnce();
    expect(fake.channels.has(row.channelId)).toBe(false);
    gw.stop();
  });

  it('compte les messages par salon sans contenu, ignore les robots, et enregistre arrivées et départs', async () => {
    const gw = make();
    const msg = (bot: boolean) => ({
      t: 'MESSAGE_CREATE',
      d: { guild_id: GUILD_ID, channel_id: TEXT_CH, content: 'très secret', author: { id: ALICE, bot } },
    });
    gw.onPacket(msg(false));
    gw.onPacket(msg(false));
    gw.onPacket(msg(true));
    gw.onPacket({ t: 'MESSAGE_CREATE', d: { guild_id: '999999999999999999', channel_id: TEXT_CH, author: { id: ALICE } } });
    gw.onPacket({ t: 'GUILD_MEMBER_ADD', d: { guild_id: GUILD_ID, user: { id: BOB, username: 'bob' } } });
    gw.onPacket({ t: 'GUILD_MEMBER_REMOVE', d: { guild_id: GUILD_ID, user: { id: BOB, username: 'bob' } } });
    expect(await wait(async () => (await prisma.communityStatDaily.count({ where: { metric: { in: ['join', 'leave'] } } })) === 2)).toBe(
      true,
    );
    await gw.flushOnce();
    const rows = await prisma.communityStatDaily.findMany({ where: { metric: 'messages' } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ scopeId: TEXT_CH, value: 2 });
    expect(JSON.stringify(await prisma.communityStatDaily.findMany())).not.toContain('secret');
    gw.stop();
  });

  it('arrivée : message d’accueil publié et parcours d’intégration démarré seulement si l’accueil est activé', async () => {
    const gw = make();
    gw.onPacket({ t: 'GUILD_MEMBER_ADD', d: { guild_id: GUILD_ID, user: { id: BOB, username: 'bob' } } });
    await new Promise((r) => setTimeout(r, 300));
    expect(await prisma.onboardingProgress.count()).toBe(0);
    await saveWelcomeConfig(deps, staffViewer, {
      enabled: true,
      welcomeChannelId: TEXT_CH,
      welcomeMessage: { title: 'Bienvenue {membre}', description: 'Nous sommes {nombre}.', color: 1, footer: '', banner: null },
      leaveEnabled: false,
      leaveChannelId: null,
      leaveMessage: { title: '', description: '', color: 0, footer: '', banner: null },
      rulesChannelId: null,
      rulesText: '',
      rulesRoleId: null,
      steps: [],
      selfRoleIds: [],
    });
    gw.onPacket({ t: 'GUILD_MEMBER_ADD', d: { guild_id: GUILD_ID, user: { id: BOB, username: 'bob' } } });
    expect(await wait(() => Promise.resolve(fake.messagesIn(TEXT_CH).length > 0))).toBe(true);
    expect(await prisma.onboardingProgress.count()).toBe(1);
    gw.stop();
  });
});
