import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DiscordClient,
  actFromChannel,
  addNote,
  applicationNotifyBody,
  buildPanel,
  bump,
  changeTicket,
  communityDashboard,
  completeOnboardingStep,
  decideApplication,
  getApplication,
  getTicket,
  listTickets,
  onTriggerJoin,
  openTicket,
  ownerAction,
  parseOnboardingId,
  purgeOldStats,
  renderWelcome,
  renderVoiceName,
  saveRecruitmentConfig,
  saveTicketCategory,
  saveVoiceConfig,
  saveWelcomeConfig,
  submitApplication,
  sweepTempVoice,
  toggleSelfRole,
  type CenterDeps,
  type TicketViewer,
} from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';
import { FakeDiscord, GUILD_ID } from '../../../test-support/fake-discord';
import { noSleep } from '../../../test-support/noop';

/** PHASE 13.7.5 — accueil, tickets, recrutement, vocaux temporaires, statistiques (faux Discord, base réelle). */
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
const NOW = new Date();

let fake: FakeDiscord;
let deps: CenterDeps;
let staff: TicketViewer;
let outsider: TicketViewer;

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
  const o = await prisma.user.create({ data: { discordId: OTHER_STAFF, username: 'autre', roleIds: [], inGuild: true } });
  outsider = { userId: o.id, discordId: OTHER_STAFF, username: 'autre', roleIds: [], isOwner: false };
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

describe('accueil et intégration', () => {
  it('rend les variables sans mention brute ni balisage', () => {
    const out = renderWelcome('Salut {membre} ! {nombre}', { membre: '@everyone [x](http://e.com)', nombre: '12' });
    expect(out).not.toContain('@everyone [');
    expect(out).toContain('12');
  });

  it('refuse variables inconnues, rôles critiques/gérés/au-dessus du bot et salons invalides', async () => {
    const viewer = { userId: staff.userId, discordId: staff.discordId, username: 'rec' };
    expect(
      await saveWelcomeConfig(
        deps,
        viewer,
        welcomeInput({ welcomeMessage: { title: '{secret}', description: '', color: 0, footer: '', banner: null } }) as never,
      ),
    ).toMatchObject({ ok: false, code: 'variable_inconnue' });
    for (const bad of [CRIT, MANAGED, HIGH, GUILD_ID])
      expect(await saveWelcomeConfig(deps, viewer, welcomeInput({ selfRoleIds: [bad] }) as never)).toMatchObject({
        ok: false,
        code: 'role_interdit',
      });
    expect(await saveWelcomeConfig(deps, viewer, welcomeInput({ welcomeChannelId: VOICE_TRIGGER }) as never)).toMatchObject({
      ok: false,
      code: 'salon_invalide',
    });
    expect((await saveWelcomeConfig(deps, viewer, welcomeInput() as never)).ok).toBe(true);
  });

  it('suit la progression, attribue le rôle du règlement une seule fois et revérifie le rôle à chaque clic', async () => {
    const viewer = { userId: staff.userId, discordId: staff.discordId, username: 'rec' };
    await saveWelcomeConfig(deps, viewer, welcomeInput());
    const first = await completeOnboardingStep(deps, USER_A, { kind: 'rules' });
    expect(first).toMatchObject({ ok: true, roleGranted: true, completed: false });
    expect(fake.members.get(USER_A)?.roles).toContain(PLAIN);
    expect(await completeOnboardingStep(deps, USER_A, { kind: 'rules' })).toMatchObject({ ok: true, roleGranted: false });
    expect(await completeOnboardingStep(deps, USER_A, { kind: 'step', stepId: 'inconnue' })).toMatchObject({
      ok: false,
      code: 'etape_inconnue',
    });
    expect(await completeOnboardingStep(deps, USER_A, { kind: 'step', stepId: 'presentation' })).toMatchObject({
      ok: true,
      completed: true,
    });
    // le rôle devient dangereux après coup : plus jamais attribué
    fake.roles.get(PLAIN)!.permissions = String(1n << 3n);
    expect(await completeOnboardingStep(deps, USER_B, { kind: 'rules' })).toMatchObject({ ok: false, code: 'role_interdit' });
    expect(fake.members.get(USER_B)?.roles).toEqual([]);
  });

  it('les rôles en libre-service se limitent à la liste et basculent', async () => {
    const viewer = { userId: staff.userId, discordId: staff.discordId, username: 'rec' };
    await saveWelcomeConfig(deps, viewer, welcomeInput());
    expect(await toggleSelfRole(deps, USER_A, PLAIN)).toMatchObject({ ok: true, added: true });
    expect(await toggleSelfRole(deps, USER_A, PLAIN)).toMatchObject({ ok: true, added: false });
    expect(await toggleSelfRole(deps, USER_A, CRIT)).toMatchObject({ ok: false, code: 'role_non_propose' });
    expect(parseOnboardingId('mgr:selfrole:123')).toEqual({ action: 'selfrole', arg: '123' });
    expect(parseOnboardingId('mgr:evil:1')).toBeNull();
  });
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

describe('TICKET CENTER', () => {
  it('ouvre un ticket dans un salon privé, avec limites par membre', async () => {
    expect((await saveTicketCategory(deps, staff, category())).ok).toBe(true);
    const r = await openTicket(
      deps,
      { discordId: USER_A, username: 'alice' },
      { categoryKey: 'aide', subject: 'Problème', answers: { sujet: 'Je bloque' } },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const ch = fake.channels.get(r.channelId)!;
    const everyone = ch.overwrites.find((o) => o.id === GUILD_ID)!;
    expect(BigInt(everyone.deny) & (1n << 10n)).toBe(1n << 10n);
    expect(ch.overwrites.some((o) => o.id === USER_A && o.type === 1)).toBe(true);
    expect(ch.overwrites.some((o) => o.id === STAFF)).toBe(true);
    expect(
      await openTicket(deps, { discordId: USER_A, username: 'alice' }, { categoryKey: 'aide', subject: 'x', answers: { sujet: 'y' } }),
    ).toMatchObject({ ok: false, code: 'trop_rapide' });
    expect(
      await openTicket(deps, { discordId: USER_B, username: 'bob' }, { categoryKey: 'aide', subject: 'x', answers: {} }),
    ).toMatchObject({ ok: false, code: 'reponse_requise' });
    expect(
      await openTicket(deps, { discordId: USER_B, username: 'bob' }, { categoryKey: 'nope', subject: 'x', answers: {} }),
    ).toMatchObject({ ok: false });
  });

  it('refuse un rôle gestionnaire invalide ou @everyone', async () => {
    expect(await saveTicketCategory(deps, staff, category({ handlerRoleIds: [GUILD_ID] }))).toMatchObject({
      ok: false,
      code: 'role_invalide',
    });
    expect(await saveTicketCategory(deps, staff, category({ parentChannelId: TEXT_CH }))).toMatchObject({
      ok: false,
      code: 'categorie_invalide',
    });
  });

  it('cloisonne les catégories confidentielles, protège contre les modifications concurrentes et garde un historique en ajout seul', async () => {
    await saveTicketCategory(deps, staff, category({ key: 'finance', label: 'Finance', kind: 'FINANCE', confidential: true }));
    const t = await openTicket(
      deps,
      { discordId: USER_A, username: 'alice' },
      { categoryKey: 'finance', subject: 'Facture', answers: { sujet: 'x' } },
    );
    if (!t.ok) throw new Error(t.code);
    expect((await listTickets(deps, outsider)).tickets).toHaveLength(0);
    expect(await getTicket(deps, outsider, t.ticketId)).toMatchObject({ ok: false, code: 'ticket_introuvable' });
    expect((await listTickets(deps, staff)).tickets).toHaveLength(1);
    expect(await changeTicket(deps, outsider, t.ticketId, 0, { kind: 'priority', priority: 'URGENT' })).toMatchObject({
      ok: false,
      code: 'ticket_introuvable',
    });
    const a = await changeTicket(deps, staff, t.ticketId, 0, { kind: 'assign', assigneeUserId: staff.userId });
    expect(a).toMatchObject({ ok: true, ticket: { status: 'IN_PROGRESS', version: 1 } });
    expect(await changeTicket(deps, staff, t.ticketId, 0, { kind: 'priority', priority: 'HIGH' })).toMatchObject({
      ok: false,
      code: 'perime',
    });
    expect(await changeTicket(deps, staff, t.ticketId, 1, { kind: 'assign', assigneeUserId: outsider.userId })).toMatchObject({
      ok: false,
      code: 'assigne_invalide',
    });
    expect(await changeTicket(deps, staff, t.ticketId, 1, { kind: 'close', reason: '' })).toMatchObject({
      ok: false,
      code: 'motif_requis',
    });
    expect(await changeTicket(deps, staff, t.ticketId, 1, { kind: 'close', reason: 'Résolu' })).toMatchObject({
      ok: true,
      ticket: { status: 'CLOSED' },
    });
    expect(await changeTicket(deps, staff, t.ticketId, 2, { kind: 'priority', priority: 'LOW' })).toMatchObject({
      ok: false,
      code: 'ticket_ferme',
    });
    expect(await changeTicket(deps, staff, t.ticketId, 2, { kind: 'reopen' })).toMatchObject({ ok: true, ticket: { status: 'OPEN' } });
    const ev = await prisma.ticketEvent.findMany({ where: { ticketId: t.ticketId }, orderBy: { id: 'asc' } });
    expect(ev.map((e) => e.kind)).toEqual(['OPENED', 'ASSIGNED', 'CLOSED', 'REOPENED']);
    await expect(prisma.ticketEvent.deleteMany({ where: { ticketId: t.ticketId } })).rejects.toThrow();
  });

  it('les boutons du salon exigent un rôle gestionnaire (fermeture aussi pour le demandeur)', async () => {
    await saveTicketCategory(deps, staff, category());
    const t = await openTicket(
      deps,
      { discordId: USER_A, username: 'alice' },
      { categoryKey: 'aide', subject: 'x', answers: { sujet: 'y' } },
    );
    if (!t.ok) throw new Error(t.code);
    expect(await actFromChannel(deps, { discordId: USER_B, roleIds: [] }, t.number, 'close')).toMatchObject({
      ok: false,
      code: 'non_autorise',
    });
    expect(await actFromChannel(deps, { discordId: USER_A, roleIds: [] }, t.number, 'claim')).toMatchObject({
      ok: false,
      code: 'non_autorise',
    });
    expect(await actFromChannel(deps, { discordId: STAFF_DISCORD, roleIds: [STAFF] }, t.number, 'claim')).toMatchObject({ ok: true });
    expect(await actFromChannel(deps, { discordId: USER_A, roleIds: [] }, t.number, 'close')).toMatchObject({ ok: true });
    expect(await actFromChannel(deps, { discordId: USER_A, roleIds: [] }, t.number, 'close')).toMatchObject({
      ok: false,
      code: 'ticket_ferme',
    });
  });
});

describe('centre de recrutement', () => {
  const cfg = (over: Record<string, unknown> = {}) => ({
    enabled: true,
    questions: [{ id: 'motivation', label: 'Motivation', required: true, maxLength: 300 }],
    notifyChannelId: TEXT_CH,
    acceptRoleId: PLAIN,
    acceptedTemplate: 'Bienvenue {membre}',
    refusedTemplate: '',
    ...over,
  });

  it('valide la configuration, accepte une candidature et attribue le rôle', async () => {
    expect(await saveRecruitmentConfig(deps, staff, cfg({ acceptRoleId: CRIT }) as never)).toMatchObject({
      ok: false,
      code: 'role_interdit',
    });
    expect(await saveRecruitmentConfig(deps, staff, cfg({ acceptedTemplate: '{secret}' }) as never)).toMatchObject({ ok: false });
    expect((await saveRecruitmentConfig(deps, staff, cfg() as never)).ok).toBe(true);
    const sub = await submitApplication(deps, USER_A, { motivation: 'Je veux aider' });
    if (!sub.ok) throw new Error(sub.code);
    expect(await submitApplication(deps, USER_A, { motivation: 'encore' })).toMatchObject({ ok: false, code: 'candidature_en_cours' });
    expect(applicationNotifyBody(sub.number).embeds[0]?.description).not.toContain('Je veux aider');
    expect((await addNote(deps, staff, sub.id, 'Sérieux')).ok).toBe(true);
    const withNotes = await getApplication(deps, sub.id, true);
    expect(withNotes.ok && withNotes.application.notes).toHaveLength(1);
    const without = await getApplication(deps, sub.id, false);
    expect(without.ok && without.application.notes).toHaveLength(0);
    expect(await decideApplication(deps, staff, sub.id, 5, 'ACCEPTED', '')).toMatchObject({ ok: false, code: 'perime' });
    expect(await decideApplication(deps, staff, sub.id, 0, 'REFUSED', '')).toMatchObject({ ok: false, code: 'motif_requis' });
    const done = await decideApplication(deps, staff, sub.id, 0, 'ACCEPTED', '');
    expect(done).toMatchObject({ ok: true, roleGranted: true });
    expect(fake.members.get(USER_A)?.roles).toContain(PLAIN);
    expect(await decideApplication(deps, staff, sub.id, 1, 'REFUSED', 'trop tard')).toMatchObject({ ok: false, code: 'deja_decidee' });
  });

  it('un refus ne donne aucun rôle, et la candidature mise en attente reste décidable', async () => {
    await saveRecruitmentConfig(deps, staff, cfg());
    const sub = await submitApplication(deps, USER_B, { motivation: 'Bonjour' });
    if (!sub.ok) throw new Error(sub.code);
    expect(await decideApplication(deps, staff, sub.id, 0, 'HOLD', '')).toMatchObject({ ok: true });
    expect(await submitApplication(deps, USER_B, { motivation: 'bis' })).toMatchObject({ ok: false });
    expect(await decideApplication(deps, staff, sub.id, 1, 'REFUSED', 'Profil incomplet')).toMatchObject({ ok: true, roleGranted: false });
    expect(fake.members.get(USER_B)?.roles).toEqual([]);
    expect(await submitApplication(deps, USER_B, { motivation: 'nouvelle chance' })).toMatchObject({ ok: true });
  });

  it('refuse l’attribution quand le rôle d’acceptation est devenu dangereux', async () => {
    await saveRecruitmentConfig(deps, staff, cfg());
    const sub = await submitApplication(deps, USER_A, { motivation: 'x y z' });
    if (!sub.ok) throw new Error(sub.code);
    fake.roles.get(PLAIN)!.permissions = String(1n << 3n);
    expect(await decideApplication(deps, staff, sub.id, 0, 'ACCEPTED', '')).toMatchObject({ ok: false, code: 'role_interdit' });
    expect((await prisma.application.findUniqueOrThrow({ where: { id: sub.id } })).status).toBe('NEW');
  });
});

describe('salons vocaux temporaires', () => {
  const cfg = {
    enabled: true,
    triggerChannelId: VOICE_TRIGGER,
    categoryId: CAT_CH,
    nameTemplate: 'Salon de {pseudo}',
    defaultLimit: 4,
    maxLimit: 10,
    deleteWhenEmpty: true,
    emptyDelaySec: 30,
  };

  it('crée un salon unique par propriétaire, l’administre dans les limites et le supprime une fois vide', async () => {
    expect(await saveVoiceConfig(deps, staff, { ...cfg, triggerChannelId: TEXT_CH })).toMatchObject({ ok: false, code: 'salon_invalide' });
    expect(await saveVoiceConfig(deps, staff, { ...cfg, defaultLimit: 20 })).toMatchObject({ ok: false, code: 'limite_invalide' });
    expect((await saveVoiceConfig(deps, staff, cfg)).ok).toBe(true);
    const a = await onTriggerJoin(deps, { discordId: USER_A, displayName: 'Alice @everyone' });
    expect(a).toMatchObject({ ok: true, reused: false });
    if (!a.ok) return;
    const ch = fake.channels.get(a.channelId)!;
    expect(ch.name).not.toContain('@everyone');
    expect(ch.userLimit).toBe(4);
    expect(ch.overwrites).toHaveLength(0); // aucun droit de gestion donné au propriétaire
    expect(await onTriggerJoin(deps, { discordId: USER_A, displayName: 'Alice' })).toMatchObject({ ok: true, reused: true });
    const act = (actor: string, action: Parameters<typeof ownerAction>[1]['action'], inChannel = [USER_A, USER_B]) =>
      ownerAction(deps, { channelId: a.channelId, actorDiscordId: actor, inChannel, action });
    expect(await act(USER_B, { kind: 'rename', name: 'pirate' })).toMatchObject({ ok: false, code: 'pas_proprietaire' });
    expect(await act(USER_A, { kind: 'limit', limit: 99 })).toMatchObject({ ok: false, code: 'limite_invalide' });
    expect(await act(USER_A, { kind: 'limit', limit: 6 })).toMatchObject({ ok: true });
    expect(fake.channels.get(a.channelId)?.userLimit).toBe(6);
    expect(await act(USER_A, { kind: 'lock', locked: true })).toMatchObject({ ok: true });
    expect(await act(USER_A, { kind: 'kick', targetDiscordId: USER_A })).toMatchObject({ ok: false, code: 'cible_invalide' });
    expect(await act(USER_A, { kind: 'transfer', toDiscordId: OTHER_STAFF })).toMatchObject({ ok: false, code: 'cible_invalide' });
    expect(await act(USER_A, { kind: 'transfer', toDiscordId: USER_B })).toMatchObject({ ok: true });
    expect((await prisma.tempVoiceChannel.findUniqueOrThrow({ where: { channelId: a.channelId } })).ownerDiscordId).toBe(USER_B);
    // balayage : occupé → rien ; vide → compteur ; vide assez longtemps → supprimé
    const exist = new Set([a.channelId]);
    expect((await sweepTempVoice(deps, new Map([[a.channelId, 2]]), exist)).deleted).toEqual([]);
    expect((await sweepTempVoice(deps, new Map(), exist)).deleted).toEqual([]);
    await prisma.tempVoiceChannel.update({ where: { channelId: a.channelId }, data: { emptySince: new Date(Date.now() - 120_000) } });
    expect((await sweepTempVoice(deps, new Map(), exist)).deleted).toEqual([a.channelId]);
    expect(fake.channels.has(a.channelId)).toBe(false);
    expect(await prisma.tempVoiceChannel.count()).toBe(0);
  });

  it('oublie une ligne dont le salon a été supprimé hors de l’outil et désactivé = aucun salon', async () => {
    await prisma.tempVoiceChannel.create({ data: { channelId: '830000000000000099', ownerDiscordId: USER_A } });
    expect((await sweepTempVoice(deps, new Map(), new Set())).forgotten).toEqual(['830000000000000099']);
    expect(await onTriggerJoin(deps, { discordId: USER_B, displayName: 'Bob' })).toMatchObject({ ok: false, code: 'module_desactive' });
    expect(renderVoiceName('{pseudo}', '\u202e@x')).not.toMatch(/[\u202e@]/);
  });
});

describe('statistiques agrégées', () => {
  it('compte sans contenu, remplit les jours vides, respecte la rétention', async () => {
    await bump(prisma, 'messages', TEXT_CH, NOW);
    await bump(prisma, 'messages', TEXT_CH, NOW, 4);
    await bump(prisma, 'join', 'guild', NOW);
    await bump(prisma, 'messages', 'pas-un-salon', NOW); // ignoré
    await prisma.communityStatDaily.create({ data: { day: new Date('2020-01-01T00:00:00Z'), metric: 'join', scopeId: 'guild', value: 3 } });
    const d = await communityDashboard(prisma, { days: 7, now: NOW, channelNames: new Map([[TEXT_CH, 'bienvenue']]) });
    expect(d.joins).toHaveLength(7);
    expect(d.joins.at(-1)?.value).toBe(1);
    expect(d.channelActivity).toEqual([{ channelId: TEXT_CH, name: 'bienvenue', messages: 5 }]);
    expect(await prisma.communityStatDaily.count({ where: { scopeId: 'pas-un-salon' } })).toBe(0);
    expect(await purgeOldStats(prisma, NOW)).toBe(1);
    expect(await prisma.communityStatDaily.count()).toBe(2);
  });

  it('les incréments concurrents ne perdent aucun compte', async () => {
    await Promise.all(Array.from({ length: 25 }, () => bump(prisma, 'messages', TEXT_CH, NOW)));
    const row = await prisma.communityStatDaily.findFirstOrThrow({ where: { metric: 'messages', scopeId: TEXT_CH } });
    expect(row.value).toBe(25);
  });
});

describe('panneaux publiés dans un salon', () => {
  it('ticket : refuse sans catégorie, puis menu des seules catégories actives ; candidature : fermée = refus ; règlement : boutons à identifiants valides', async () => {
    expect(await buildPanel(deps, { kind: 'tickets', banner: null })).toMatchObject({ ok: false, code: 'aucune_categorie' });
    await saveTicketCategory(deps, staff, category());
    await saveTicketCategory(deps, staff, category({ key: 'ferme', label: 'Fermée', enabled: false }));
    const t = await buildPanel(deps, { kind: 'tickets', banner: null });
    if (!t.ok) throw new Error(t.code);
    const menu = JSON.stringify(t.body);
    expect(menu).toContain('"aide"');
    expect(menu).not.toContain('"ferme"');
    expect(await buildPanel(deps, { kind: 'recruitment', banner: null })).toMatchObject({ ok: false, code: 'recrutement_ferme' });
    expect(await buildPanel(deps, { kind: 'rules', banner: null })).toMatchObject({ ok: false, code: 'module_desactive' });
    await saveWelcomeConfig(deps, { userId: staff.userId, discordId: staff.discordId, username: 'rec' }, welcomeInput());
    const r = await buildPanel(deps, { kind: 'rules', banner: null });
    if (!r.ok) throw new Error(r.code);
    const ids = [...JSON.stringify(r.body).matchAll(/"custom_id":"([^"]+)"/g)].map((m) => m[1]!);
    expect(ids.length).toBeGreaterThan(1);
    for (const id of ids) expect(parseOnboardingId(id)).not.toBeNull();
  });

  it('aperçu avant/après des panneaux (écrit un fichier seulement si ZOBBOT_PREVIEW_DUMP=1)', async () => {
    if (process.env['ZOBBOT_PREVIEW_DUMP'] !== '1') return;
    await saveTicketCategory(deps, staff, category());
    await saveWelcomeConfig(deps, { userId: staff.userId, discordId: staff.discordId, username: 'rec' }, welcomeInput());
    const questions = [{ id: 'motivation', label: 'Pourquoi nous rejoindre ?', required: true, maxLength: 300 }];
    await saveRecruitmentConfig(
      deps,
      { userId: staff.userId, discordId: staff.discordId, username: 'rec' },
      {
        enabled: true,
        questions,
        notifyChannelId: null,
        acceptRoleId: null,
        acceptedTemplate: 'Bienvenue {membre}',
        refusedTemplate: 'Merci {membre}',
      },
    );
    for (const [variant, siteUrl] of [
      ['avant', 'http://exemple.invalide'],
      ['apres', 'https://exemple.invalide'],
    ] as const) {
      const messages: unknown[] = [];
      for (const [kind, label] of [
        ['tickets', 'Panneau d’ouverture de ticket'],
        ['recruitment', 'Panneau de candidature'],
        ['rules', 'Panneau du règlement'],
      ] as const) {
        const built = await buildPanel({ ...deps, siteUrl }, { kind, banner: null });
        if (built.ok) messages.push({ kind: 'manager', group: 'manager', label, body: built.body });
      }
      messages.push({ kind: 'manager', group: 'manager', label: 'Nouvelle candidature (notification)', body: applicationNotifyBody(7) });
      const dir = path.resolve(__dirname, `../../../tools/reports/zobbot-manager-${variant}`);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(
        path.join(dir, 'messages.json'),
        JSON.stringify({ site: siteUrl, generatedFor: '2027-01-15T18:30:00.000Z', messages }, null, 2),
      );
    }
  });
});
