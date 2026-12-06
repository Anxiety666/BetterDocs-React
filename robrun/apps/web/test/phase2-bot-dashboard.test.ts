import { beforeEach, describe, expect, it, vi } from 'vitest';
import { recordBotStopped, recordHeartbeat, recordSyncResult } from '@robrun/core';
import { handleBotStatus } from '@/server/handlers/bot';
import { handleDashboard } from '@/server/handlers/dashboard';
import { OWNER_ID, ROLE_MEMBER } from './helpers';
import { R, json, login, member, request, seedKnownMember, setupPhase2, type Env, type LoginResult } from './phase2-helpers';

let env: Env;
beforeEach(async () => {
  env = await setupPhase2();
});

interface BotJson {
  status: {
    state: string;
    reason: string;
    lastHeartbeatAt: string | null;
    uptimeSeconds: number | null;
    version: string | null;
    syncState: string;
    lastSyncError: string | null;
    lastSyncOkAt: string | null;
  };
}
const bot = (s: LoginResult | null) => handleBotStatus(env.deps, request('/api/bot/status', { cookie: s?.cookie ?? undefined }));
const beat = (gatewayConnected = true, startedAt = new Date(Date.now() - 3_600_000)) =>
  recordHeartbeat(env.deps.prisma, { version: '0.2.0', startedAt, gatewayConnected });
const ageHeartbeat = (seconds: number) =>
  env.deps.prisma.$executeRaw`UPDATE "BotHeartbeat" SET "beatAt" = now() - make_interval(secs => ${seconds}) WHERE "id" = 'bot'`;

describe('état du bot', () => {
  it('exige bot.status.view', async () => {
    const ok = await member(env, 'surveillant', [R.BOT]);
    const no = await member(env, 'curieux', [ROLE_MEMBER, R.SETTINGS_MANAGE]);
    expect((await bot(null)).status).toBe(401);
    expect((await bot(no.session)).status).toBe(403);
    expect((await bot(ok.session)).status).toBe(200);
  });

  it('aucun signal enregistré : état INCONNU (jamais connecté)', async () => {
    const s = await member(env, 'surveillant', [R.BOT]);
    expect((await json<BotJson>(await bot(s.session))).status).toMatchObject({
      state: 'unknown',
      reason: 'never_seen',
      lastHeartbeatAt: null,
      uptimeSeconds: null,
      syncState: 'unknown',
    });
  });

  it('signal récent + passerelle active : connecté, avec durée de fonctionnement et version', async () => {
    const s = await member(env, 'surveillant', [R.BOT]);
    await beat();
    const { status } = await json<BotJson>(await bot(s.session));
    expect(status).toMatchObject({ state: 'connected', reason: 'ok', version: '0.2.0' });
    expect(status.uptimeSeconds).toBeGreaterThanOrEqual(3590);
  });

  it('signal PÉRIMÉ : jamais « connecté », même si le dernier signal disait « connecté » ; plus de durée de fonctionnement', async () => {
    const s = await member(env, 'surveillant', [R.BOT]);
    await beat(true);
    await ageHeartbeat(89);
    expect((await json<BotJson>(await bot(s.session))).status.state).toBe('connected'); // dans le seuil de 90 s
    await ageHeartbeat(95);
    const { status } = await json<BotJson>(await bot(s.session));
    expect(status).toMatchObject({ state: 'unknown', reason: 'signal_expired', uptimeSeconds: null });
    expect(status.lastHeartbeatAt).toBeTruthy(); // la date du dernier signal reste affichée
    await ageHeartbeat(86_400);
    expect((await json<BotJson>(await bot(s.session))).status.state).toBe('unknown');
  });

  it('passerelle Discord coupée ou arrêt volontaire : déconnecté', async () => {
    const s = await member(env, 'surveillant', [R.BOT]);
    await beat(false);
    expect((await json<BotJson>(await bot(s.session))).status).toMatchObject({
      state: 'disconnected',
      reason: 'gateway_down',
      uptimeSeconds: null,
    });
    await beat(true);
    await recordBotStopped(env.deps.prisma);
    expect((await json<BotJson>(await bot(s.session))).status.state).toBe('disconnected');
  });

  it('dernière synchronisation : réussite, puis échec avec message NETTOYÉ (aucun jeton, URL, mot de passe ni chemin)', async () => {
    const s = await member(env, 'surveillant', [R.BOT]);
    await beat();
    await recordSyncResult(env.deps.prisma, { ok: true });
    const { status } = await json<BotJson>(await bot(s.session));
    expect(status).toMatchObject({ syncState: 'ok', lastSyncError: null });
    expect(status.lastSyncOkAt).toBeTruthy();
    // Message DÉJÀ présent en base avec des secrets (écrit par un autre processus) : nettoyé aussi à la lecture.
    const leaked = `Échec https://user:hunter2@db.internal/x?token=abc ${env.config.botToken} password=hunter2 /home/robrun/app/.env`;
    await env.deps.prisma.$executeRaw`UPDATE "BotHeartbeat" SET "lastSyncError" = ${leaked}, "lastSyncAt" = now() WHERE "id" = 'bot'`;
    const res = await bot(s.session);
    const text = await res.text();
    for (const secret of ['hunter2', env.config.botToken, 'db.internal', '/home/robrun', 'token=abc']) expect(text).not.toContain(secret);
    expect((JSON.parse(text) as BotJson).status).toMatchObject({ syncState: 'error' });
    expect((JSON.parse(text) as BotJson).status.lastSyncError).toContain('Échec');
  });
});

describe('tableau de bord — données réelles, par permission', () => {
  interface Dash {
    members: { status: string; data?: Record<string, number | string | null> } | null;
    roles: { status: string; data?: { roleId: string; members: number }[] } | null;
    events: { status: string; data?: unknown[] } | null;
    bot: { status: string; data?: { state: string } } | null;
    announcements: { status: string; data?: { title: string }[] } | null;
    welcome: { message: string | null; description: string | null } | null;
  }
  const dash = async (s: LoginResult) => {
    const res = await handleDashboard(env.deps, request('/api/dashboard', { cookie: s.cookie! }));
    expect(res.status).toBe(200);
    return json<Dash>(res);
  };

  it('sans aucune autre permission que dashboard.view : AUCUN bloc de données n’est calculé ni renvoyé', async () => {
    const s = await member(env, 'simple', [R.PROFILE]);
    await seedKnownMember(env, { id: '830000000000000020', username: 'autre', roleIds: [R.TARGET] });
    const d = await dash(s.session);
    expect(d).toMatchObject({ members: null, roles: null, events: null, bot: null, announcements: null });
    const raw = JSON.stringify(d);
    expect(raw).not.toContain('autre');
    expect(raw).not.toContain(R.TARGET);
    const none = await member(env, 'sansdroit', [R.VIEW]);
    expect((await handleDashboard(env.deps, request('/api/dashboard', { cookie: none.session.cookie! }))).status).toBe(403);
    expect((await handleDashboard(env.deps, request('/api/dashboard'))).status).toBe(401);
  });

  it('membres : comptages réels (présents, avec profil, jamais connectés, nouveaux), répartition par rôle, date de synchronisation', async () => {
    const s = await member(env, 'chef', [R.PROFILE, R.VIEW]);
    const now = Date.now();
    await seedKnownMember(env, {
      id: '830000000000000021',
      username: 'recent',
      roleIds: [R.TARGET],
      joinedGuildAt: new Date(now - 2 * 86_400_000),
    });
    await seedKnownMember(env, {
      id: '830000000000000022',
      username: 'moisdernier',
      roleIds: [R.TARGET, R.VIEW],
      joinedGuildAt: new Date(now - 20 * 86_400_000),
    });
    await seedKnownMember(env, { id: '830000000000000023', username: 'ancien', joinedGuildAt: new Date(now - 400 * 86_400_000) });
    await seedKnownMember(env, { id: '830000000000000024', username: 'parti', inGuild: false, joinedGuildAt: new Date(now - 86_400_000) });
    await beat();
    await recordSyncResult(env.deps.prisma, { ok: true });
    const d = await dash(s.session);
    expect(d.members?.status).toBe('ok');
    expect(d.members?.data).toMatchObject({
      guildMembers: 4,
      withProfile: 1,
      neverConnected: 3,
      newLast7Days: 1,
      newLast30Days: 2,
      joinDateUnknown: 1,
    });
    expect(d.members?.data?.lastSyncAt).toBeTruthy();
    const byRole = Object.fromEntries((d.roles?.data ?? []).map((r) => [r.roleId, r.members]));
    expect(byRole).toEqual({ [R.PROFILE]: 1, [R.VIEW]: 2, [R.TARGET]: 2 });
    expect(d.bot).toBeNull(); // pas bot.status.view
  });

  it('base quasi vide : comptages réels (jamais inventés), répartition « empty » ; bot jamais vu : « inconnu »', async () => {
    // L'administrateur principal détient toutes les permissions SANS aucun rôle : cas limite d'un serveur sans rôle attribué.
    env.fake.addMember({ id: OWNER_ID, username: 'proprietaire', roles: [] });
    const owner = await login(env, OWNER_ID);
    const d = await dash(owner);
    expect(d.members?.data).toMatchObject({ guildMembers: 1, withProfile: 1, neverConnected: 0, newLast7Days: 0, joinDateUnknown: 1 });
    expect(d.members?.data?.lastSyncAt).toBeNull(); // jamais synchronisé : pas de date inventée
    expect(d.roles).toEqual({ status: 'empty' });
    expect(d.bot?.data?.state).toBe('unknown');
    expect(d.announcements).toEqual({ status: 'empty' });
  });

  it('une source en erreur donne « unavailable » pour CE bloc seulement (pas un zéro), les autres restent fiables', async () => {
    const s = await member(env, 'chef', [R.PROFILE, R.VIEW, R.BOT]);
    await beat();
    const spy = vi.spyOn(env.deps.prisma.user, 'count').mockRejectedValue(new Error('panne simulée'));
    try {
      const d = await dash(s.session);
      expect(d.members).toEqual({ status: 'unavailable' });
      expect(d.bot?.status).toBe('ok');
    } finally {
      spy.mockRestore();
    }
  });

  it('annonces du tableau de bord : seulement celles visibles pour les rôles du lecteur ; message d’accueil renseigné par l’administration', async () => {
    const s = await member(env, 'lecteur', [R.PROFILE, R.ANN_VIEW]);
    await env.deps.prisma.announcement.createMany({
      data: [
        { id: 'a1', title: 'Pour tous', content: 'c', publishAt: new Date(Date.now() - 1000), createdById: '1', createdBy: 'x' },
        { id: 'a2', title: 'Réservée', content: 'c', publishAt: new Date(Date.now() - 1000), createdById: '1', createdBy: 'x' },
      ],
    });
    await env.deps.prisma.announcementRole.create({ data: { announcementId: 'a2', roleId: R.TARGET } });
    await env.deps.prisma.siteSettings.create({ data: { id: 'site', welcomeMessage: 'Bienvenue', serverDescription: '' } });
    const d = await dash(s.session);
    expect(d.announcements?.data?.map((a) => a.title)).toEqual(['Pour tous']);
    expect(d.welcome).toEqual({ message: 'Bienvenue', description: null });
  });

  it('événements récents : réservés à audit.view', async () => {
    const withAudit = await member(env, 'auditeur', [R.PROFILE, ROLE_MEMBER]);
    expect((await dash(withAudit.session)).events).toBeNull();
    const aud = await member(env, 'auditeur2', [R.PROFILE, '700000000000000003']);
    const d = await dash(aud.session);
    expect(d.events?.status).toBe('ok');
    expect(d.events?.data?.length).toBeGreaterThan(0); // connexions déjà journalisées
  });
});
