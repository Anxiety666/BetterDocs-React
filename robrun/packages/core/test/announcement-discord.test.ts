import { beforeEach, describe, expect, it } from 'vitest';
import {
  DiscordClient,
  buildDiscordAnnouncement,
  checkPublishTarget,
  createAnnouncement,
  describeChannels,
  evaluateChannelPrivacy,
  getAnnouncementChannelId,
  listManagedAnnouncements,
  loadChannelContext,
  neutralizeMentions,
  processAnnouncementDiscordQueue,
  recheckPublishedPrivacy,
  retryDiscordPublication,
  setAnnouncementArchived,
  setAnnouncementChannelId,
  updateAnnouncement,
  type AnnouncementInput,
  type ChannelContext,
} from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';
import { FakeDiscord, GUILD_ID } from '../../../test-support/fake-discord';
import { noSleep } from '../../../test-support/noop';

const prisma = testPrisma();
const V = 1n << 10n; // View Channel
const S = 1n << 11n; // Send Messages
const E = 1n << 14n; // Embed Links
const ALLOW_BOT = String(V | S | E);

const ROLE_CAP = '710000000000000101';
const ROLE_OFF = '710000000000000102';
const ROLE_OTHER = '710000000000000103';
const CH_PRIVATE = '810000000000000001';
const CH_PUBLIC = '810000000000000002';
const CH_LEAKY = '810000000000000003';
const BOT_ROLE = '710000000000000199';
const actor = { discordId: '820000000000000008', username: 'Aigle' };
// Dates décalées d'un nombre entier de jours pour que NOW ne soit jamais dans le passé de l'horloge réelle (la base et le faux Discord utilisent l'heure réelle).
const BASE = new Date('2026-12-12T10:00:00Z').getTime();
const SHIFT = Math.max(0, Math.ceil((Date.now() - BASE) / 86_400_000)) * 86_400_000;
const shifted = (iso: string): Date => new Date(new Date(iso).getTime() + SHIFT);
const NOW = shifted('2026-12-12T10:00:00Z');
const input = (over: Partial<AnnouncementInput> = {}): AnnouncementInput => ({
  title: 'Sortie du soir',
  content: 'Rendez-vous à 21 h.',
  importance: 'INFO',
  pinned: false,
  publishAt: null,
  expiresAt: null,
  roleIds: [],
  ...over,
});

let fake: FakeDiscord;
let discord: DiscordClient;
const env = (siteUrl: string | null = 'https://site.test') => ({ prisma, discord, guildId: GUILD_ID, siteUrl, now: () => NOW });

async function seedRoles() {
  for (const [id, name] of [
    [ROLE_CAP, 'Capitaine'],
    [ROLE_OFF, 'Officier'],
    [ROLE_OTHER, 'Équipier'],
  ] as const)
    await prisma.discordRole.create({ data: { id, name, color: 0, position: 1, managed: false } });
}

beforeEach(async () => {
  await resetDb();
  await seedRoles();
  fake = new FakeDiscord();
  discord = new DiscordClient({
    apiBase: 'http://discord.test/api/v10',
    botToken: 'bot-token-for-tests-0123456789abcdef',
    fetch: fake.fetch,
    sleep: noSleep,
  });
  // Rôles : le bot a un rôle qui lui donne voir/écrire/intégrer ; @everyone ne voit AUCUN salon par défaut ici.
  fake.everyonePermissions = '0';
  fake.addRole(BOT_ROLE, 'Bot', 9, { permissions: ALLOW_BOT, managed: true, tags: { bot_id: fake.application.id } });
  fake.botRoles = [BOT_ROLE];
  fake.addRole(ROLE_CAP, 'Capitaine', 3, { mentionable: true });
  fake.addRole(ROLE_OFF, 'Officier', 4, { mentionable: false });
  fake.addRole(ROLE_OTHER, 'Équipier', 1);
  // Salon privé : seul le rôle Capitaine voit.
  fake.addChannel(CH_PRIVATE, 'etat-major', [{ id: ROLE_CAP, type: 0, allow: String(V), deny: '0' }]);
  // Salon public : @everyone voit.
  fake.addChannel(CH_PUBLIC, 'general', [{ id: GUILD_ID, type: 0, allow: String(V | S), deny: '0' }]);
  // Salon « fuite » : le rôle Équipier (non ciblé) y voit aussi.
  fake.addChannel(CH_LEAKY, 'tous-equipiers', [
    { id: ROLE_CAP, type: 0, allow: String(V), deny: '0' },
    { id: ROLE_OTHER, type: 0, allow: String(V), deny: '0' },
  ]);
});

async function ctx(): Promise<ChannelContext> {
  return loadChannelContext(discord, GUILD_ID);
}

async function publish(channelId: string, over: Partial<AnnouncementInput> = {}, mentionRoleId: string | null = null) {
  const r = await createAnnouncement(prisma, actor, input(over), NOW, {
    discord: { publish: true, channelId, mentionRoleId },
    guildId: GUILD_ID,
  });
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.announcement;
}

describe('confidentialité — calcul des permissions du salon', () => {
  it('salon réservé au rôle ciblé : privé', async () => {
    const c = await ctx();
    const ch = c.channels.find((x) => x.id === CH_PRIVATE)!;
    const v = evaluateChannelPrivacy(c.perm, ch, [ROLE_CAP], { ignoreMemberIds: [c.botId] });
    expect(v.private).toBe(true);
    expect(v.reachesTargets).toBe(true);
  });
  it('salon visible de @everyone : refusé pour une annonce ciblée', async () => {
    const c = await ctx();
    const r = checkPublishTarget(c, CH_PUBLIC, { targetRoleIds: [ROLE_CAP], mentionRoleId: null });
    expect(r).toMatchObject({ ok: false, code: 'channel_not_private' });
  });
  it('un rôle non ciblé qui voit le salon est une fuite', async () => {
    const c = await ctx();
    const r = checkPublishTarget(c, CH_LEAKY, { targetRoleIds: [ROLE_CAP], mentionRoleId: null });
    expect(r).toMatchObject({ ok: false, code: 'channel_not_private', leaks: ['Équipier'] });
  });
  it('la permission de base d’un rôle non ciblé (sans surcharge) est aussi une fuite', async () => {
    fake.roles.get(ROLE_OTHER)!.permissions = String(V);
    const c = await ctx();
    // Dans CH_PRIVATE, @everyone n'a aucune surcharge : le rôle Équipier voit via sa permission de base.
    expect(checkPublishTarget(c, CH_PRIVATE, { targetRoleIds: [ROLE_CAP], mentionRoleId: null })).toMatchObject({
      ok: false,
      code: 'channel_not_private',
    });
  });
  it('une surcharge de membre donnant la vue est une fuite, sauf pour le bot', async () => {
    fake.channels.get(CH_PRIVATE)!.overwrites.push({ id: '830000000000000001', type: 1, allow: String(V), deny: '0' });
    expect(checkPublishTarget(await ctx(), CH_PRIVATE, { targetRoleIds: [ROLE_CAP], mentionRoleId: null })).toMatchObject({
      ok: false,
      code: 'channel_not_private',
    });
    fake.channels.get(CH_PRIVATE)!.overwrites.pop();
    fake.channels.get(CH_PRIVATE)!.overwrites.push({ id: fake.application.id, type: 1, allow: String(V), deny: '0' });
    expect(checkPublishTarget(await ctx(), CH_PRIVATE, { targetRoleIds: [ROLE_CAP], mentionRoleId: null }).ok).toBe(true);
  });
  it('annonce non ciblée : publication possible partout, avec avertissement si salon public', async () => {
    const c = await ctx();
    expect(checkPublishTarget(c, CH_PUBLIC, { targetRoleIds: [], mentionRoleId: null })).toEqual({
      ok: true,
      warnings: ['public_channel'],
    });
    expect(checkPublishTarget(c, CH_PRIVATE, { targetRoleIds: [], mentionRoleId: null })).toEqual({ ok: true, warnings: [] });
  });
  it('rôles ciblés qui ne voient pas le salon : avertissement', async () => {
    const c = await ctx();
    expect(checkPublishTarget(c, CH_PRIVATE, { targetRoleIds: [ROLE_CAP, ROLE_OFF], mentionRoleId: null })).toEqual({
      ok: true,
      warnings: [],
    });
    fake.channels.get(CH_PRIVATE)!.overwrites = [];
    const c2 = await ctx();
    // Plus aucune surcharge : personne (sauf admin) ne voit, donc privé mais invisible pour les cibles.
    expect(checkPublishTarget(c2, CH_PRIVATE, { targetRoleIds: [ROLE_CAP], mentionRoleId: null })).toEqual({
      ok: true,
      warnings: ['targets_cannot_see'],
    });
  });
  it('un rôle Administrateur ou géré ne compte pas comme fuite', async () => {
    fake.addRole('710000000000000150', 'Admins', 8, { permissions: String(1n << 3n) });
    fake.addRole('710000000000000151', 'Autre bot', 8, { permissions: String(V), managed: true, tags: { bot_id: '222222222222222299' } });
    expect(checkPublishTarget(await ctx(), CH_PRIVATE, { targetRoleIds: [ROLE_CAP], mentionRoleId: null }).ok).toBe(true);
    // Un rôle « géré » PORTÉ PAR DES MEMBRES (Booster, abonnement) qui voit le salon est une fuite.
    fake.addRole('710000000000000152', 'Booster', 8, { permissions: String(V), managed: true });
    expect(checkPublishTarget(await ctx(), CH_PRIVATE, { targetRoleIds: [ROLE_CAP], mentionRoleId: null })).toMatchObject({
      ok: false,
      leaks: ['Booster'],
    });
  });
  it('salon inconnu ou droits du bot insuffisants', async () => {
    expect(checkPublishTarget(await ctx(), '810000000000009999', { targetRoleIds: [], mentionRoleId: null })).toMatchObject({
      code: 'channel_not_found',
    });
    fake.botRoles = [];
    const c = await ctx();
    expect(checkPublishTarget(c, CH_PUBLIC, { targetRoleIds: [], mentionRoleId: null })).toMatchObject({
      ok: false,
      code: 'missing_permissions',
    });
    expect(describeChannels(c).find((x) => x.id === CH_PUBLIC)).toMatchObject({
      botCanPost: false,
      missing: ['embed_links'],
    });
  });
  it('mentions : rôle mentionnable et ciblé seulement ; @everyone, géré ou hors cibles refusés', async () => {
    const c = await ctx();
    expect(checkPublishTarget(c, CH_PRIVATE, { targetRoleIds: [ROLE_CAP], mentionRoleId: ROLE_CAP }).ok).toBe(true);
    expect(checkPublishTarget(c, CH_PRIVATE, { targetRoleIds: [ROLE_CAP, ROLE_OFF], mentionRoleId: ROLE_OFF })).toMatchObject({
      code: 'mention_not_allowed',
    }); // non mentionnable
    expect(checkPublishTarget(c, CH_PUBLIC, { targetRoleIds: [], mentionRoleId: GUILD_ID })).toMatchObject({ code: 'mention_not_allowed' }); // @everyone
    expect(checkPublishTarget(c, CH_PRIVATE, { targetRoleIds: [ROLE_CAP], mentionRoleId: ROLE_OTHER })).toMatchObject({
      code: 'mention_not_allowed',
    }); // hors cibles
    expect(checkPublishTarget(c, CH_PUBLIC, { targetRoleIds: [], mentionRoleId: '710000000000000999' })).toMatchObject({
      code: 'mention_not_allowed',
    }); // inconnu
  });
});

describe('confidentialité — durcissements (revue de sécurité)', () => {
  it('salon d’annonces (diffusable) refusé pour une annonce ciblée', async () => {
    fake.addChannel('810000000000000009', 'annonces-diffusees', [{ id: ROLE_CAP, type: 0, allow: String(V), deny: '0' }], 5);
    expect(checkPublishTarget(await ctx(), '810000000000000009', { targetRoleIds: [ROLE_CAP], mentionRoleId: null })).toMatchObject({
      code: 'channel_not_private',
    });
    expect(checkPublishTarget(await ctx(), '810000000000000009', { targetRoleIds: [], mentionRoleId: null }).ok).toBe(true);
  });
  it('la mention exige un rôle mentionnable (le droit « Mentionner @everyone » ne suffit pas)', async () => {
    fake.roles.get(BOT_ROLE)!.permissions = String(V | S | E | (1n << 17n));
    expect(checkPublishTarget(await ctx(), CH_PRIVATE, { targetRoleIds: [ROLE_CAP, ROLE_OFF], mentionRoleId: ROLE_OFF })).toMatchObject({
      code: 'mention_not_allowed',
    });
  });
  it('suppression échouée : le message reste suivi (jamais « oublié »), nouvelle tentative, puis retrait', async () => {
    const a = await publish(CH_PRIVATE, { roleIds: [ROLE_CAP] });
    await processAnnouncementDiscordQueue(env());
    const before = await prisma.announcementDiscord.findUniqueOrThrow({ where: { announcementId: a.id } });
    fake.channels.get(CH_PRIVATE)!.overwrites.push({ id: GUILD_ID, type: 0, allow: String(V), deny: '0' }); // salon devenu public
    const v = (await prisma.announcement.findUniqueOrThrow({ where: { id: a.id } })).version;
    await updateAnnouncement(prisma, actor, a.id, v, { content: 'Maj' }, NOW);
    fake.down = true; // suppression impossible (Discord injoignable) ; les contrôles échouent aussi
    for (let i = 0; i < 8; i++)
      await processAnnouncementDiscordQueue({ ...env(), now: () => new Date(NOW.getTime() + (i + 1) * 20 * 60_000) });
    fake.down = false;
    const stuck = await prisma.announcementDiscord.findUniqueOrThrow({ where: { announcementId: a.id } });
    expect(stuck.messageId).toBe(before.messageId); // toujours suivi
    expect(fake.messagesIn(CH_PRIVATE)).toHaveLength(1);
    await prisma.announcementDiscord.update({ where: { announcementId: a.id }, data: { status: 'PENDING', nextAttemptAt: new Date(0) } });
    await processAnnouncementDiscordQueue(env());
    expect(fake.messagesIn(CH_PRIVATE)).toHaveLength(0);
  });
  it('balayage : un salon rouvert après publication fait retirer le message, sans modification de l’annonce', async () => {
    const a = await publish(CH_PRIVATE, { roleIds: [ROLE_CAP] });
    await processAnnouncementDiscordQueue(env());
    expect((await recheckPublishedPrivacy(env())).removed).toBe(0);
    fake.channels.get(CH_PRIVATE)!.overwrites.push({ id: GUILD_ID, type: 0, allow: String(V), deny: '0' });
    expect((await recheckPublishedPrivacy(env())).removed).toBe(1);
    expect(fake.messagesIn(CH_PRIVATE)).toHaveLength(0);
    expect(await prisma.announcementDiscord.findUniqueOrThrow({ where: { announcementId: a.id } })).toMatchObject({
      status: 'ERROR',
      lastError: 'channel_not_private',
      messageId: null,
    });
  });
  it('une demande arrivée pendant l’envoi n’est pas écrasée (état en attente conservé)', async () => {
    const a = await publish(CH_PUBLIC);
    // Simule : l'annonce est archivée alors que le worker a déjà lu la ligne (version traitée = 1).
    const original = fake.fetch;
    let injected = false;
    fake.fetch = (input, init) => {
      if (
        !injected &&
        init?.method === 'POST' &&
        String(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url).includes('/messages')
      ) {
        injected = true;
        return original(input, init).then(async (r) => {
          await setAnnouncementArchived(prisma, actor, a.id, 1, true, NOW);
          return r;
        });
      }
      return original(input, init);
    };
    discord = new DiscordClient({
      apiBase: 'http://discord.test/api/v10',
      botToken: 'bot-token-for-tests-0123456789abcdef',
      fetch: fake.fetch,
      sleep: noSleep,
    });
    await processAnnouncementDiscordQueue(env());
    // Le tour suivant du même passage traite la demande d'archivage arrivée pendant l'envoi.
    expect(fake.messagesIn(CH_PUBLIC)).toHaveLength(0);
    expect(await prisma.announcementDiscord.findUniqueOrThrow({ where: { announcementId: a.id } })).toMatchObject({
      status: 'DELETED',
      deleteRequested: true,
      messageId: null,
    });
  });
});

describe('embed Discord', () => {
  const base = {
    title: 'Titre @everyone',
    content: 'Salut @here <@&123456789012345678> <@123456789012345678>',
    importance: 'INFO' as const,
    author: 'Aigle',
    publishAt: NOW,
    siteName: 'El Zobiom',
    primaryColor: '#c0392b',
    siteUrl: 'https://site.test',
    mentionRoleId: null,
  };
  it('neutralise toutes les mentions du texte et n’autorise aucune mention', () => {
    const m = buildDiscordAnnouncement(base);
    const text = JSON.stringify(m.embeds);
    expect(text).not.toMatch(/@(?!\u200b)/);
    expect(neutralizeMentions('@a')).toBe('@​a');
    expect(m.allowed_mentions).toEqual({ parse: [], roles: [] });
    expect(m.content).toBeUndefined();
  });
  it('contient titre, contenu, auteur, date, lien du site et couleur du clan', () => {
    const e = buildDiscordAnnouncement(base).embeds[0] as { color: number; timestamp: string; footer: { text: string }; url: string };
    expect(e.color).toBe(0xc0392b);
    expect(e.timestamp).toBe(NOW.toISOString());
    expect(e.footer.text).toContain('Aigle');
    expect(e.url).toBe('https://site.test/annonces');
    expect(buildDiscordAnnouncement({ ...base, siteUrl: null }).embeds[0]).not.toHaveProperty('url');
  });
  it('mention explicite d’un seul rôle ; importance changeant la couleur', () => {
    const m = buildDiscordAnnouncement({ ...base, importance: 'URGENT', mentionRoleId: '710000000000000101' });
    expect(m.content).toBe('<@&710000000000000101>');
    expect(m.allowed_mentions).toEqual({ parse: [], roles: ['710000000000000101'] });
    expect((m.embeds[0] as { color: number }).color).toBe(0xff3b30);
  });
  it('tronque un contenu trop long en renvoyant au site', () => {
    const e = buildDiscordAnnouncement({ ...base, content: 'x'.repeat(5000) }).embeds[0] as { description: string };
    expect([...e.description].length).toBeLessThanOrEqual(4096);
    expect(e.description).toContain('sur le site');
  });
});

describe('synchronisation avec Discord (file + worker)', () => {
  it('publie une annonce non ciblée : statut PUBLISHED et un seul message', async () => {
    const a = await publish(CH_PUBLIC);
    expect(a.discord).toMatchObject({ status: 'PENDING', channelId: CH_PUBLIC });
    await processAnnouncementDiscordQueue(env());
    const msgs = fake.messagesIn(CH_PUBLIC);
    expect(msgs).toHaveLength(1);
    const row = await prisma.announcementDiscord.findUniqueOrThrow({ where: { announcementId: a.id } });
    expect(row).toMatchObject({ status: 'PUBLISHED', messageId: msgs[0]!.id, lastError: null, lockedUntil: null });
    // Relancer le worker ne republie rien.
    await processAnnouncementDiscordQueue(env());
    expect(fake.messagesIn(CH_PUBLIC)).toHaveLength(1);
  });
  it('annonce « site uniquement » : aucune ligne, aucun appel Discord', async () => {
    const r = await createAnnouncement(prisma, actor, input(), NOW);
    expect(r.ok && r.announcement.discord).toBeNull();
    await processAnnouncementDiscordQueue(env());
    expect(fake.calls).toHaveLength(0);
  });
  it('annonce ciblée dans un salon privé : publiée ; dans un salon public : jamais envoyée', async () => {
    const ok = await publish(CH_PRIVATE, { roleIds: [ROLE_CAP] });
    const bad = await publish(CH_PUBLIC, { roleIds: [ROLE_CAP], title: 'Secret' });
    await processAnnouncementDiscordQueue(env());
    expect(fake.messagesIn(CH_PRIVATE)).toHaveLength(1);
    expect(fake.messagesIn(CH_PUBLIC)).toHaveLength(0);
    expect((await prisma.announcementDiscord.findUniqueOrThrow({ where: { announcementId: ok.id } })).status).toBe('PUBLISHED');
    expect(await prisma.announcementDiscord.findUniqueOrThrow({ where: { announcementId: bad.id } })).toMatchObject({
      status: 'ERROR',
      lastError: 'channel_not_private',
      messageId: null,
    });
  });
  it('le salon devient public après publication : le message est supprimé à la prochaine synchronisation', async () => {
    const a = await publish(CH_PRIVATE, { roleIds: [ROLE_CAP] });
    await processAnnouncementDiscordQueue(env());
    expect(fake.messagesIn(CH_PRIVATE)).toHaveLength(1);
    fake.channels.get(CH_PRIVATE)!.overwrites.push({ id: GUILD_ID, type: 0, allow: String(V), deny: '0' });
    const cur = (await prisma.announcement.findUniqueOrThrow({ where: { id: a.id } })).version;
    expect((await updateAnnouncement(prisma, actor, a.id, cur, { content: 'Nouvelle info' }, NOW)).ok).toBe(true);
    await processAnnouncementDiscordQueue(env());
    expect(fake.messagesIn(CH_PRIVATE)).toHaveLength(0);
    expect(await prisma.announcementDiscord.findUniqueOrThrow({ where: { announcementId: a.id } })).toMatchObject({
      status: 'ERROR',
      lastError: 'channel_not_private',
      messageId: null,
    });
  });
  it('ciblage ajouté à une annonce déjà publiée dans un salon public : message retiré', async () => {
    const a = await publish(CH_PUBLIC);
    await processAnnouncementDiscordQueue(env());
    expect(fake.messagesIn(CH_PUBLIC)).toHaveLength(1);
    expect((await updateAnnouncement(prisma, actor, a.id, a.version, { roleIds: [ROLE_CAP] }, NOW)).ok).toBe(true);
    await processAnnouncementDiscordQueue(env());
    expect(fake.messagesIn(CH_PUBLIC)).toHaveLength(0);
  });
  it('modification : le message est édité (sans nouveau message) ; l’état redevient PUBLISHED', async () => {
    const a = await publish(CH_PUBLIC);
    await processAnnouncementDiscordQueue(env());
    const r = await updateAnnouncement(prisma, actor, a.id, a.version, { title: 'Titre modifié' }, NOW);
    expect(r.ok && r.announcement.discord?.status).toBe('PENDING');
    await processAnnouncementDiscordQueue(env());
    const msgs = fake.messagesIn(CH_PUBLIC);
    expect(msgs).toHaveLength(1);
    expect(msgs[0]!.edits).toBe(1);
    expect(JSON.stringify(msgs[0]!.embeds)).toContain('Titre modifié');
    expect((await prisma.announcementDiscord.findUniqueOrThrow({ where: { announcementId: a.id } })).status).toBe('PUBLISHED');
  });
  it('archivage : message supprimé ; restauration : republié une seule fois', async () => {
    const a = await publish(CH_PUBLIC);
    await processAnnouncementDiscordQueue(env());
    const arch = await setAnnouncementArchived(prisma, actor, a.id, a.version, true, NOW);
    expect(arch.ok).toBe(true);
    await processAnnouncementDiscordQueue(env());
    expect(fake.messagesIn(CH_PUBLIC)).toHaveLength(0);
    expect((await prisma.announcementDiscord.findUniqueOrThrow({ where: { announcementId: a.id } })).status).toBe('DELETED');
    const v = (await prisma.announcement.findUniqueOrThrow({ where: { id: a.id } })).version;
    expect((await setAnnouncementArchived(prisma, actor, a.id, v, false, NOW)).ok).toBe(true);
    await processAnnouncementDiscordQueue(env());
    await processAnnouncementDiscordQueue(env());
    expect(fake.messagesIn(CH_PUBLIC)).toHaveLength(1);
  });
  it('retrait de Discord à la modification (publish:false) puis republication', async () => {
    const a = await publish(CH_PUBLIC);
    await processAnnouncementDiscordQueue(env());
    const off = await updateAnnouncement(prisma, actor, a.id, a.version, { pinned: true }, NOW, { discord: { publish: false } });
    expect(off.ok).toBe(true);
    await processAnnouncementDiscordQueue(env());
    expect(fake.messagesIn(CH_PUBLIC)).toHaveLength(0);
    const v = (await prisma.announcement.findUniqueOrThrow({ where: { id: a.id } })).version;
    expect(
      (
        await updateAnnouncement(prisma, actor, a.id, v, { pinned: false }, NOW, {
          discord: { publish: true, channelId: CH_PUBLIC, mentionRoleId: null },
        })
      ).ok,
    ).toBe(true);
    await processAnnouncementDiscordQueue(env());
    expect(fake.messagesIn(CH_PUBLIC)).toHaveLength(1);
  });
  it('mention : seulement sur demande explicite, un seul rôle, aucune autre mention autorisée', async () => {
    await publish(CH_PUBLIC, { title: 'Sans ping' });
    await publish(CH_PRIVATE, { title: 'Avec ping', roleIds: [ROLE_CAP] }, ROLE_CAP);
    await processAnnouncementDiscordQueue(env());
    const [plain] = fake.messagesIn(CH_PUBLIC);
    const [pinged] = fake.messagesIn(CH_PRIVATE);
    expect(plain!.content).toBeUndefined();
    expect(plain!.allowed_mentions).toEqual({ parse: [], roles: [] });
    expect(pinged!.content).toBe(`<@&${ROLE_CAP}>`);
    expect(pinged!.allowed_mentions).toEqual({ parse: [], roles: [ROLE_CAP] });
  });
  it('mention d’un rôle hors cibles ou inconnu : demande refusée à la création', async () => {
    const r1 = await createAnnouncement(prisma, actor, input({ roleIds: [ROLE_CAP] }), NOW, {
      discord: { publish: true, channelId: CH_PRIVATE, mentionRoleId: ROLE_OFF },
    });
    expect(r1).toMatchObject({ ok: false, code: 'invalid' });
    const r2 = await createAnnouncement(prisma, actor, input(), NOW, {
      discord: { publish: true, channelId: CH_PUBLIC, mentionRoleId: '710000000000000777' },
    });
    expect(r2).toMatchObject({ ok: false, code: 'invalid' });
    expect(await prisma.announcement.count()).toBe(0);
  });
  it('une édition ne renvoie pas de nouvelle notification (mentions autorisées vides)', async () => {
    const a = await publish(CH_PRIVATE, { roleIds: [ROLE_CAP] }, ROLE_CAP);
    await processAnnouncementDiscordQueue(env());
    await updateAnnouncement(prisma, actor, a.id, a.version, { content: 'Mise à jour' }, NOW);
    await processAnnouncementDiscordQueue(env());
    const m = fake.messagesIn(CH_PRIVATE)[0]!;
    expect(m.allowed_mentions).toEqual({ parse: [], roles: [] });
  });
  it('programmée : rien n’est envoyé avant la date de publication', async () => {
    await publish(CH_PUBLIC, { publishAt: new Date(NOW.getTime() + 3_600_000) });
    await processAnnouncementDiscordQueue(env());
    expect(fake.messagesIn(CH_PUBLIC)).toHaveLength(0);
    const later = { ...env(), now: () => new Date(NOW.getTime() + 3_700_000) };
    await processAnnouncementDiscordQueue(later);
    expect(fake.messagesIn(CH_PUBLIC)).toHaveLength(1);
  });
  it('droits du bot manquants : statut ERROR (missing_permissions), puis relance réussie', async () => {
    fake.botRoles = [];
    const a = await publish(CH_PUBLIC);
    await processAnnouncementDiscordQueue(env());
    expect(await prisma.announcementDiscord.findUniqueOrThrow({ where: { announcementId: a.id } })).toMatchObject({
      status: 'ERROR',
      lastError: 'missing_permissions',
    });
    fake.botRoles = [BOT_ROLE];
    expect(await retryDiscordPublication(prisma, actor, a.id)).toEqual({ ok: true });
    await processAnnouncementDiscordQueue(env());
    expect(fake.messagesIn(CH_PUBLIC)).toHaveLength(1);
    expect((await prisma.announcementDiscord.findUniqueOrThrow({ where: { announcementId: a.id } })).status).toBe('PUBLISHED');
    expect(await retryDiscordPublication(prisma, actor, a.id)).toEqual({ ok: false, code: 'not_in_error' });
    expect(await retryDiscordPublication(prisma, actor, 'inconnue')).toEqual({ ok: false, code: 'not_found' });
  });
  it('refus 403 de Discord à l’envoi : ERROR sans boucle de relance', async () => {
    fake.channelWriteErrors.set(CH_PUBLIC, { status: 403, code: 50013 });
    const a = await publish(CH_PUBLIC);
    await processAnnouncementDiscordQueue(env());
    const row = await prisma.announcementDiscord.findUniqueOrThrow({ where: { announcementId: a.id } });
    expect(row).toMatchObject({ status: 'ERROR', lastError: 'missing_permissions' });
    const calls = fake.calls.length;
    await processAnnouncementDiscordQueue(env());
    expect(fake.calls.length).toBe(calls);
  });
  it('Discord indisponible : nouvelle tentative différée, puis ERROR après plusieurs échecs', async () => {
    const a = await publish(CH_PUBLIC);
    fake.down = true;
    let t = NOW.getTime();
    for (let i = 0; i < 6; i++) {
      await processAnnouncementDiscordQueue({ ...env(), now: () => new Date(t) });
      t += 20 * 60_000;
    }
    const row = await prisma.announcementDiscord.findUniqueOrThrow({ where: { announcementId: a.id } });
    expect(row.status).toBe('ERROR');
    expect(row.lastError).toBe('discord_unavailable');
    fake.down = false;
    expect(fake.messagesIn(CH_PUBLIC)).toHaveLength(0);
  });
  it('anti-doublon : deux workers simultanés ne créent qu’un message', async () => {
    await publish(CH_PUBLIC);
    await Promise.all([processAnnouncementDiscordQueue(env()), processAnnouncementDiscordQueue(env())]);
    expect(fake.messagesIn(CH_PUBLIC)).toHaveLength(1);
  });
  it('anti-doublon : même nonce après un plantage entre l’envoi et l’enregistrement', async () => {
    const a = await publish(CH_PUBLIC);
    await processAnnouncementDiscordQueue(env());
    const row = await prisma.announcementDiscord.findUniqueOrThrow({ where: { announcementId: a.id } });
    // Simule la perte de l'identifiant du message : le renvoi avec le MÊME nonce renvoie le message existant.
    await prisma.announcementDiscord.update({
      where: { announcementId: a.id },
      data: { status: 'PENDING', messageId: null, lockedUntil: null },
    });
    await processAnnouncementDiscordQueue(env());
    expect(fake.messagesIn(CH_PUBLIC)).toHaveLength(1);
    expect((await prisma.announcementDiscord.findUniqueOrThrow({ where: { announcementId: a.id } })).messageId).toBe(row.messageId);
  });
  it('message supprimé à la main sur Discord : ERROR message_missing ; la relance en republie un', async () => {
    const a = await publish(CH_PUBLIC);
    await processAnnouncementDiscordQueue(env());
    fake.messages.clear();
    const v = (await prisma.announcement.findUniqueOrThrow({ where: { id: a.id } })).version;
    await updateAnnouncement(prisma, actor, a.id, v, { content: 'Encore' }, NOW);
    await processAnnouncementDiscordQueue(env());
    expect(await prisma.announcementDiscord.findUniqueOrThrow({ where: { announcementId: a.id } })).toMatchObject({
      status: 'ERROR',
      lastError: 'message_missing',
    });
    await retryDiscordPublication(prisma, actor, a.id);
    await processAnnouncementDiscordQueue(env());
    expect(fake.messagesIn(CH_PUBLIC)).toHaveLength(1);
  });
  it('le DTO de gestion expose le statut et le lien du message ; jamais le contenu dans l’audit', async () => {
    const a = await publish(CH_PUBLIC, { content: 'Texte confidentiel XYZ' });
    await processAnnouncementDiscordQueue(env());
    const list = await listManagedAnnouncements(prisma, { status: 'all', now: NOW, page: 1, pageSize: 10, guildId: GUILD_ID });
    const dto = list.announcements.find((x) => x.id === a.id)!;
    expect(dto.discord).toMatchObject({ status: 'PUBLISHED', channelId: CH_PUBLIC });
    expect(dto.discord!.messageUrl).toMatch(new RegExp(`^https://discord.com/channels/${GUILD_ID}/${CH_PUBLIC}/\\d+$`));
    const logs = JSON.stringify(await prisma.auditLog.findMany());
    expect(logs).not.toContain('XYZ');
  });
});

describe('réglage du salon de destination', () => {
  it('enregistre, relit et efface le salon, avec trace d’audit', async () => {
    expect(await getAnnouncementChannelId(prisma)).toBeNull();
    await setAnnouncementChannelId(prisma, actor, CH_PUBLIC, NOW);
    expect(await getAnnouncementChannelId(prisma)).toBe(CH_PUBLIC);
    await setAnnouncementChannelId(prisma, actor, null, NOW);
    expect(await getAnnouncementChannelId(prisma)).toBeNull();
    expect(await prisma.auditLog.count({ where: { action: 'announcement.discord_channel_set' } })).toBe(2);
  });
});
