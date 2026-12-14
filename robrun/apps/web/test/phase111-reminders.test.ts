import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildReminderMessage,
  MAX_MANUAL_PER_DAY,
  optOutOfReminders,
  planAutoReminders,
  processReminderQueue,
  validateReminderText,
  type ReminderEnv,
  type ReminderHistoryItem,
  type ReminderOverview,
} from '@robrun/core';
import { handleGetReminders, handlePreviewReminder, handlePutReminderSettings, handleSendReminders } from '@/server/handlers/reminders';
import { testPrisma } from '../../../test-support/db';
import { GUILD_ID, OWNER_ID, ROLE_ADMIN, ROLE_MEMBER, login, request, setup, type Env, type LoginResult } from './helpers';

/**
 * PHASE 11 — rappels privés aux membres qui n'ont jamais utilisé le site (faux Discord : AUCUN vrai message privé n'est envoyé).
 */
const db = () => testPrisma();
const ROLE_REM = '710000000000000111';
const DAY = 86_400_000;
let env: Env;
let owner: LoginResult;
const opt = (s: LoginResult, extra: Record<string, unknown> = {}) => ({ cookie: s.cookie!, csrf: s.csrf!, ...extra });
const post = (path: string, s: LoginResult | null, body: unknown) =>
  request(path, s ? opt(s, { method: 'POST', body }) : { method: 'POST', body });
const put = (path: string, s: LoginResult | null, body: unknown) =>
  request(path, s ? opt(s, { method: 'PUT', body }) : { method: 'PUT', body });
const get = (path: string, s: LoginResult | null) => request(path, s ? { cookie: s.cookie! } : {});
const remindEnv = (): ReminderEnv => ({
  prisma: env.deps.prisma,
  discord: env.deps.discord,
  guildId: GUILD_ID,
  ownerDiscordIds: [OWNER_ID],
  access: { permissionsMaxAgeSeconds: 60, sensitiveMaxAgeSeconds: 10 },
  siteUrl: env.config.appOrigin,
  now: () => new Date(),
  sleep: () => Promise.resolve(),
});

let seq = 0;
async function newcomer(extra: Record<string, unknown> = {}) {
  const n = ++seq;
  const discordId = String(830000000000000000n + BigInt(n));
  const u = await db().user.create({
    data: {
      discordId,
      username: `recrue${n}`,
      globalName: `Recrue ${n}`,
      inGuild: true,
      roleIds: [ROLE_MEMBER],
      rolesVerifiedAt: new Date(),
      joinedGuildAt: new Date(Date.now() - 20 * DAY),
      ...extra,
    },
  });
  env.fake.addMember({ id: discordId, username: u.username, roles: [ROLE_MEMBER] });
  return u;
}
type Overview = ReminderOverview & { history: ReminderHistoryItem[] };
const overview = async (s = owner) => (await handleGetReminders(env.deps, get('/api/admin/reminders', s))).json() as Promise<Overview>;
const send = (s: LoginResult | null, ids: string[], confirmCount = ids.length) =>
  handleSendReminders(env.deps, post('/api/admin/reminders/send', s, { userIds: ids, confirmCount }));

beforeEach(async () => {
  seq = 0;
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  owner = await login(env, OWNER_ID);
  await db().siteSettings.upsert({
    where: { id: 'site' },
    create: { id: 'site', displayName: 'EL ZOBIUM' },
    update: { displayName: 'EL ZOBIUM' },
  });
});

describe('11.1 — liste des membres concernés', () => {
  it('liste uniquement les membres jamais connectés, hors robots, hors accueil récent, hors refus ; aucun identifiant Discord', async () => {
    const a = await newcomer();
    await newcomer({ isBot: true });
    await newcomer({ firstLoginAt: new Date() });
    await newcomer({ joinedGuildAt: new Date(Date.now() - 2 * DAY) });
    await newcomer({ inGuild: false });
    const gone = await newcomer();
    await db().reminderOptOut.create({ data: { userId: gone.id } });
    const o = await overview();
    expect(o.members.map((m) => m.id)).toEqual([a.id]);
    expect(o.total).toBe(1);
    expect(o.eligible).toBe(1);
    expect(o.optedOut).toBe(1);
    expect(o.members[0]).toMatchObject({ name: 'Recrue 1', state: 'eligible', sentCount: 0 });
    expect(o.members[0]!.seniorityDays).toBeGreaterThanOrEqual(19);
    expect(JSON.stringify(o)).not.toContain(a.discordId);
  });

  it('401 sans session, 403 sans la permission dédiée (même avec l’accès à l’administration), 403 sans jeton CSRF', async () => {
    expect((await handleGetReminders(env.deps, get('/api/admin/reminders', null))).status).toBe(401);
    env.fake.addMember({ id: '840000000000000001', username: 'gestionnaire', roles: [ROLE_ADMIN] });
    const admin = await login(env, '840000000000000001');
    expect((await handleGetReminders(env.deps, get('/api/admin/reminders', admin))).status).toBe(403);
    expect((await send(admin, ['x'])).status).toBe(403);
    expect((await handlePutReminderSettings(env.deps, put('/api/admin/reminders/settings', admin, { autoEnabled: true }))).status).toBe(
      403,
    );
    const noCsrf = await handleSendReminders(
      env.deps,
      request('/api/admin/reminders/send', { cookie: owner.cookie!, method: 'POST', body: { userIds: ['x'], confirmCount: 1 } }),
    );
    expect(noCsrf.status).toBe(403);
  });
});

describe('11.1 — envoi manuel', () => {
  it('confirmation du nombre exigée, puis un message privé individuel avec boutons vers le site et les pages légales', async () => {
    const a = await newcomer();
    const b = await newcomer();
    expect((await send(owner, [a.id, b.id], 1)).status).toBe(409);
    expect(await db().reminderDelivery.count()).toBe(0);
    const res = await send(owner, [a.id, b.id]);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ queued: 2, skipped: 0 });
    // Le site n'envoie rien : seul le bot, via la file.
    expect(env.fake.dmMessagesTo(a.discordId)).toHaveLength(0);
    expect(await processReminderQueue(remindEnv())).toBe(2);
    for (const u of [a, b]) {
      const dms = env.fake.dmMessagesTo(u.discordId);
      expect(dms).toHaveLength(1);
      const embed = dms[0]!.embeds[0] as { title: string; description: string };
      expect(embed.title).toBe('EL ZOBIUM — Connexion à l’espace membre');
      expect(embed.description).toContain(`Salut Recrue ${u === a ? 1 : 2},`);
      const buttons = (dms[0]!.components as { components: { label: string; url?: string; custom_id?: string }[] }[])[0]!.components;
      expect(buttons.map((x) => x.label)).toEqual([
        'Se connecter',
        'Conditions d’utilisation',
        'Politique de confidentialité',
        'Ne plus recevoir de rappels',
      ]);
      expect(buttons.slice(0, 3).map((x) => x.url)).toEqual([
        `${env.config.appOrigin}/connexion`,
        `${env.config.appOrigin}/conditions-utilisation`,
        `${env.config.appOrigin}/confidentialite`,
      ]);
      expect(dms[0]!.allowed_mentions).toMatchObject({ parse: [] });
    }
    const rows = await db().reminderDelivery.findMany();
    expect(rows.every((r) => r.status === 'SENT' && r.kind === 'MANUAL' && r.nonce.length <= 25)).toBe(true);
    // Historique et audit nominatif (sans le texte du message).
    const o = await overview();
    expect(o.history).toHaveLength(2);
    expect(o.history[0]!).toMatchObject({ status: 'SENT', kind: 'MANUAL' });
    const audit = await db().auditLog.findMany({ where: { action: 'reminders.queued' } });
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit[0]!.details)).not.toContain('Salut');
  });

  it('doublons : pas de second rappel avant le délai, pas de file double, pas de rejeu après un envoi', async () => {
    const a = await newcomer();
    await send(owner, [a.id]);
    // Déjà en attente : ignoré.
    expect(await (await send(owner, [a.id])).json()).toMatchObject({ queued: 0, skipped: 1 });
    expect(await processReminderQueue(remindEnv())).toBe(1);
    // Envoyé il y a moins de 7 jours : ignoré.
    expect(await (await send(owner, [a.id])).json()).toMatchObject({ queued: 0, skipped: 1 });
    expect(await processReminderQueue(remindEnv())).toBe(0);
    expect(env.fake.dmMessagesTo(a.discordId)).toHaveLength(1);
    expect((await overview()).members[0]!.state).toBe('too_soon');
    // Après le délai : un nouveau rappel est possible, jusqu'au maximum fixé.
    await db().reminderDelivery.updateMany({ data: { sentAt: new Date(Date.now() - 8 * DAY) } });
    expect(await (await send(owner, [a.id])).json()).toMatchObject({ queued: 1 });
    await processReminderQueue(remindEnv());
    await db().reminderDelivery.updateMany({ data: { sentAt: new Date(Date.now() - 8 * DAY) } });
    await send(owner, [a.id]);
    await processReminderQueue(remindEnv());
    await db().reminderDelivery.updateMany({ data: { sentAt: new Date(Date.now() - 8 * DAY) } });
    expect(await (await send(owner, [a.id])).json()).toMatchObject({ queued: 0 });
    expect((await overview()).members[0]!.state).toBe('max_reached');
  });

  it('anti-spam : plafond par envoi et par jour, aucune sélection vide', async () => {
    const ids = Array.from({ length: 26 }, (_, i) => `u${i}`);
    expect((await send(owner, ids)).status).toBe(422);
    expect((await handleSendReminders(env.deps, post('/api/admin/reminders/send', owner, { userIds: [], confirmCount: 0 }))).status).toBe(
      400,
    );
    const a = await newcomer();
    const b = await newcomer();
    await db().reminderDelivery.createMany({
      data: Array.from({ length: MAX_MANUAL_PER_DAY - 1 }, (_, i) => ({
        userId: `ghost${i}`,
        kind: 'MANUAL',
        status: 'SENT',
        batchId: 'seed',
        nonce: `seed${String(i).padStart(4, '0')}`,
        sentAt: new Date(),
      })),
    });
    const res = await send(owner, [a.id, b.id]);
    expect(res.status).toBe(429);
    expect(await db().reminderDelivery.count({ where: { userId: { in: [a.id, b.id] } } })).toBe(0);
  });

  it('membre devenu inéligible entre la mise en file et l’envoi : annulé, aucun message', async () => {
    const a = await newcomer();
    const b = await newcomer();
    const c = await newcomer();
    await send(owner, [a.id, b.id, c.id]);
    await db().user.update({ where: { id: a.id }, data: { firstLoginAt: new Date() } }); // s'est connecté
    await db().user.update({ where: { id: b.id }, data: { inGuild: false } }); // a quitté le serveur
    await optOutOfReminders(env.deps.prisma, c.discordId); // refus
    expect(await processReminderQueue(remindEnv())).toBe(0);
    for (const u of [a, b, c]) expect(env.fake.dmMessagesTo(u.discordId)).toHaveLength(0);
    const rows = await db().reminderDelivery.findMany({ orderBy: { createdAt: 'asc' } });
    expect(rows.map((r) => r.status)).toEqual(['CANCELLED', 'CANCELLED', 'CANCELLED']);
    expect(rows.map((r) => r.errorCode).sort()).toEqual(['not_eligible', 'not_eligible', 'opted_out']);
  });
});

describe('11.1 — messages privés fermés, refus et droits', () => {
  it('messages privés fermés : échec enregistré (dm_closed), jamais relancé, ni manuellement ni automatiquement', async () => {
    const a = await newcomer();
    env.fake.dmClosed.add(a.discordId);
    await send(owner, [a.id]);
    expect(await processReminderQueue(remindEnv())).toBe(0);
    const row = await db().reminderDelivery.findFirstOrThrow();
    expect(row).toMatchObject({ status: 'FAILED', errorCode: 'dm_closed' });
    expect((await overview()).members[0]!.state).toBe('dm_closed');
    expect(await (await send(owner, [a.id])).json()).toMatchObject({ queued: 0, skipped: 1 });
    await handlePutReminderSettings(env.deps, put('/api/admin/reminders/settings', owner, { autoEnabled: true }));
    expect(await planAutoReminders(remindEnv())).toBe(0);
  });

  it('Discord indisponible : nouvel essai puis échec après 3 tentatives, sans doublon', async () => {
    const a = await newcomer();
    await send(owner, [a.id]);
    env.fake.dmOpenError = { status: 503 };
    for (let i = 0; i < 2; i++) {
      await processReminderQueue(remindEnv());
      expect((await db().reminderDelivery.findFirstOrThrow()).status).toBe('PENDING');
    }
    await processReminderQueue(remindEnv());
    expect(await db().reminderDelivery.findFirstOrThrow()).toMatchObject({
      status: 'FAILED',
      errorCode: 'discord_unavailable',
      attempts: 3,
    });
    expect(env.fake.dmMessagesTo(a.discordId)).toHaveLength(0);
  });

  it('bouton « Ne plus recevoir de rappels » : le membre disparaît de la liste et ses rappels en attente sont annulés', async () => {
    const a = await newcomer();
    await send(owner, [a.id]);
    expect(await optOutOfReminders(env.deps.prisma, a.discordId)).toBe(true);
    expect(await processReminderQueue(remindEnv())).toBe(0);
    expect((await overview()).members).toHaveLength(0);
    expect(await (await send(owner, [a.id])).json()).toMatchObject({ queued: 0 });
    expect(await optOutOfReminders(env.deps.prisma, '850000000000000999')).toBe(false);
  });

  it('droit de l’acteur revérifié en direct à CHAQUE envoi : permission retirée après la mise en file = aucun message', async () => {
    await db().discordRole.create({ data: { id: ROLE_REM, name: 'Recruteur', position: 5 } });
    env.fake.addRole(ROLE_REM, 'Recruteur', 5);
    await db().rolePermission.createMany({
      data: ['admin.access', 'reminders.manage', 'members.view', 'dashboard.view'].map((permission) => ({ roleId: ROLE_REM, permission })),
    });
    env.fake.addMember({ id: '840000000000000002', username: 'recruteur', roles: [ROLE_REM] });
    const rec = await login(env, '840000000000000002');
    const a = await newcomer();
    expect((await send(rec, [a.id])).status).toBe(200);
    await db().rolePermission.deleteMany({ where: { roleId: ROLE_REM, permission: 'reminders.manage' } });
    expect(await processReminderQueue(remindEnv())).toBe(0);
    expect(env.fake.dmMessagesTo(a.discordId)).toHaveLength(0);
    expect(await db().reminderDelivery.findFirstOrThrow()).toMatchObject({ status: 'CANCELLED', errorCode: 'actor_not_authorized' });
  });
});

describe('11.1 — envoi automatique, réglages, aperçu', () => {
  it('désactivé par défaut ; activé, quelques rappels par cycle et jamais deux fois le même membre ; désactivé en cours = annulé', async () => {
    for (let i = 0; i < 7; i++) await newcomer();
    expect(await planAutoReminders(remindEnv())).toBe(0);
    const r = await handlePutReminderSettings(
      env.deps,
      put('/api/admin/reminders/settings', owner, { autoEnabled: true, minIntervalDays: 14 }),
    );
    expect(r.status).toBe(200);
    expect(await planAutoReminders(remindEnv())).toBe(5);
    expect(await planAutoReminders(remindEnv())).toBe(2); // les 5 premiers sont en attente
    expect(await planAutoReminders(remindEnv())).toBe(0);
    await handlePutReminderSettings(env.deps, put('/api/admin/reminders/settings', owner, { autoEnabled: false }));
    expect(await processReminderQueue(remindEnv())).toBe(0);
    expect((await db().reminderDelivery.findMany()).every((d) => d.status === 'CANCELLED' || d.status === 'PENDING')).toBe(true);
    expect(await db().reminderDelivery.count({ where: { status: 'SENT' } })).toBe(0);
  });

  it('plafond quotidien automatique : deux instances simultanées ne le dépassent jamais (relu sous verrou)', async () => {
    for (let i = 0; i < 30; i++) await newcomer();
    await handlePutReminderSettings(env.deps, put('/api/admin/reminders/settings', owner, { autoEnabled: true, minIntervalDays: 14 }));
    // 12 cycles lancés par paires en parallèle : sans verrou, la lecture du plafond serait périmée.
    for (let i = 0; i < 6; i++) await Promise.all([planAutoReminders(remindEnv()), planAutoReminders(remindEnv())]);
    const n = await db().reminderDelivery.count({ where: { kind: 'AUTO', status: { not: 'CANCELLED' } } });
    expect(n).toBeLessThanOrEqual(20);
    expect(n).toBeGreaterThan(0);
  });

  it('réglages : valeurs bornées, message sans lien ni mention, journal sans le texte', async () => {
    const bad = async (patch: Record<string, unknown>) =>
      (await handlePutReminderSettings(env.deps, put('/api/admin/reminders/settings', owner, patch))).status;
    expect(await bad({ minIntervalDays: 0 })).toBe(422);
    expect(await bad({ maxReminders: 11 })).toBe(422);
    expect(await bad({ customMessage: 'Va sur https://exemple.test' })).toBe(422);
    expect(await bad({ customMessage: 'Salut @everyone' })).toBe(422);
    expect(await bad({ customMessage: 'x'.repeat(1300) })).toBe(422);
    expect(await bad({ inconnu: true })).toBe(400);
    expect(await bad({ customMessage: 'Bienvenue {pseudo}, rejoins-nous !', maxReminders: 2 })).toBe(200);
    const a = await newcomer();
    await send(owner, [a.id]);
    await processReminderQueue(remindEnv());
    const embed = env.fake.dmMessagesTo(a.discordId)[0]!.embeds[0] as { description: string };
    expect(embed.description).toBe('Bienvenue Recrue 1, rejoins-nous !');
    const log = await db().auditLog.findMany({ where: { action: 'reminders.settings_updated' } });
    expect(JSON.stringify(log.map((l) => l.details))).not.toContain('Bienvenue');
  });

  it('aperçu : message rendu avec les boutons, sans aucun envoi ; texte invalide refusé', async () => {
    const res = await handlePreviewReminder(env.deps, post('/api/admin/reminders/preview', owner, { message: 'Coucou {pseudo}' }));
    expect(res.status).toBe(200);
    const { message } = (await res.json()) as { message: { embeds: { description: string; title: string }[]; components: unknown[] } };
    expect(message.embeds[0]!.description).toBe('Coucou fondateur');
    expect(message.components).toHaveLength(1);
    expect(env.fake.dmChannels.size).toBe(0);
    expect(
      (await handlePreviewReminder(env.deps, post('/api/admin/reminders/preview', owner, { message: '<@123456789012345678>' }))).status,
    ).toBe(422);
  });

  it('pseudo hostile neutralisé (aucune mention ni mise en forme) ; texte par défaut conforme à la demande', () => {
    const m = buildReminderMessage({ name: '@everyone **gras** <@123>', siteName: 'EL ZOBIUM', siteUrl: null, custom: null });
    const d = (m.embeds[0] as { description: string }).description;
    expect(d).not.toContain('@everyone');
    expect(d).not.toContain('<@');
    expect(d).toContain('Ton accès à l’espace membre du clan n’est pas encore activé.');
    expect(d).toContain('C’est gratuit, sécurisé, sans mot de passe');
    expect(validateReminderText('ok')).toBeNull();
  });
});

describe('11.1 — correctifs de la revue de sécurité', () => {
  it('la mise en file manuelle est auditée avec son acteur (jamais anonyme), sans texte de message', async () => {
    const a = await newcomer();
    expect((await send(owner, [a.id])).status).toBe(200);
    const row = await db().auditLog.findFirstOrThrow({ where: { action: 'reminders.queued' } });
    expect(row.actorDiscordId).toBe(OWNER_ID);
    expect(JSON.stringify(row.details)).not.toMatch(/Salut|connecte/i);
  });

  it('refus du bouton : audité avec le membre comme acteur', async () => {
    const a = await newcomer();
    expect(await optOutOfReminders(env.deps.prisma, a.discordId)).toBe(true);
    expect((await db().auditLog.findFirstOrThrow({ where: { action: 'reminders.opt_out' } })).actorDiscordId).toBe(a.discordId);
  });

  it('membre introuvable côté Discord (404) : échec définitif, jamais relancé', async () => {
    const a = await newcomer();
    await send(owner, [a.id]);
    await env.deps.prisma.reminderDelivery.updateMany({ data: { status: 'FAILED', errorCode: 'user_not_found' } });
    const o = await overview();
    expect(o.members.find((m) => m.id === a.id)?.state).toBe('dm_closed');
  });

  it('envoi automatique : si l’administrateur qui l’a activé perd son droit, plus aucune ligne n’est recréée à chaque cycle', async () => {
    await db().discordRole.create({ data: { id: ROLE_REM, name: 'Recruteur', position: 5 } });
    env.fake.addRole(ROLE_REM, 'Recruteur', 5);
    await db().rolePermission.createMany({
      data: ['admin.access', 'reminders.manage', 'members.view', 'dashboard.view'].map((permission) => ({ roleId: ROLE_REM, permission })),
    });
    env.fake.addMember({ id: '840000000000000003', username: 'recruteur2', roles: [ROLE_REM] });
    const rec = await login(env, '840000000000000003');
    for (let i = 0; i < 3; i++) await newcomer();
    expect((await handlePutReminderSettings(env.deps, put('/api/admin/reminders/settings', rec, { autoEnabled: true }))).status).toBe(200);
    expect(await planAutoReminders(remindEnv())).toBe(3);
    await db().rolePermission.deleteMany({ where: { roleId: ROLE_REM, permission: 'reminders.manage' } });
    expect(await processReminderQueue(remindEnv())).toBe(0);
    const before = await db().reminderDelivery.count();
    expect(await planAutoReminders(remindEnv())).toBe(0);
    expect(await planAutoReminders(remindEnv())).toBe(0);
    expect(await db().reminderDelivery.count()).toBe(before);
    expect(env.fake.dmMessagesTo((await db().user.findFirstOrThrow({ where: { username: 'recrue1' } })).discordId)).toHaveLength(0);
  });

  it('plafond quotidien vérifié dans la transaction (sous verrou) : deux envois simultanés ne le dépassent pas', async () => {
    const users: Awaited<ReturnType<typeof newcomer>>[] = [];
    for (let i = 0; i < 20; i++) users.push(await newcomer());
    const ids = users.map((u) => u.id);
    // 57 déjà utilisés aujourd'hui : il ne reste de la place que pour un seul des deux envois de 2.
    await db().reminderDelivery.createMany({
      data: Array.from({ length: MAX_MANUAL_PER_DAY - 3 }, (_, i) => ({
        userId: `ghost${i}`,
        kind: 'MANUAL' as const,
        status: 'SENT' as const,
        batchId: 'seed',
        nonce: `n${String(i).padStart(10, '0')}`,
        sentAt: new Date(),
      })),
    });
    const [r1, r2] = await Promise.all([send(owner, ids.slice(0, 2)), send(owner, ids.slice(2, 4))]);
    expect([r1.status, r2.status].sort()).toEqual([200, 429]);
  });
});

describe('11.1 — stabilisation : RGPD, doublons après plantage, droits', () => {
  it('RGPD : la simulation, l’export et l’effacement couvrent les rappels reçus, le refus et l’auteur d’une mise en file', async () => {
    const a = await newcomer();
    const b = await newcomer();
    expect((await send(owner, [a.id, b.id])).status).toBe(200);
    expect(await processReminderQueue(remindEnv())).toBe(2);
    await optOutOfReminders(env.deps.prisma, b.discordId);
    const { simulateErasure, exportMemberData } = await import('@robrun/core');
    const sim = await simulateErasure(db(), a.discordId);
    expect(sim.deleted['Rappels privés reçus et refus de rappels']).toBe(1);
    const exp = await exportMemberData(db(), a.discordId, new Date());
    expect(exp.privateReminders.received).toHaveLength(1);
    expect(exp.privateReminders.received[0]).toMatchObject({ kind: 'MANUAL', status: 'SENT' });
    expect(JSON.stringify(exp.privateReminders)).not.toMatch(/Salut|connecte/i);
    expect((await exportMemberData(db(), b.discordId, new Date())).privateReminders.optedOutAt).not.toBeNull();
    // Effacement (fonction interne de la base, exécutée ici par le propriétaire de test) : lignes supprimées, auteur retiré.
    await db().$queryRaw`SELECT public."robrun_privacy_anonymize"(${b.discordId}, false)`;
    expect(await db().reminderDelivery.count({ where: { userId: b.id } })).toBe(0);
    expect(await db().reminderOptOut.count({ where: { userId: b.id } })).toBe(0);
    expect(await db().reminderDelivery.count({ where: { userId: a.id } })).toBe(1);
    const ownerRow = await db().user.findUniqueOrThrow({ where: { discordId: OWNER_ID } });
    await db().$queryRaw`SELECT public."robrun_privacy_anonymize"(${OWNER_ID}, false)`;
    expect(await db().reminderDelivery.count({ where: { actorUserId: ownerRow.id } })).toBe(0);
  });

  it('RGPD : l’effacement de l’administrateur qui avait activé l’envoi automatique le coupe', async () => {
    await handlePutReminderSettings(env.deps, put('/api/admin/reminders/settings', owner, { autoEnabled: true }));
    expect((await db().reminderSettings.findUniqueOrThrow({ where: { id: 'default' } })).autoEnabled).toBe(true);
    await db().$queryRaw`SELECT public."robrun_privacy_anonymize"(${OWNER_ID}, false)`;
    expect(await db().reminderSettings.findUniqueOrThrow({ where: { id: 'default' } })).toMatchObject({
      autoEnabled: false,
      autoEnabledById: null,
    });
  });

  it('plantage après l’envoi, avant son enregistrement : le message déjà dans la conversation n’est pas renvoyé', async () => {
    const a = await newcomer();
    expect((await send(owner, [a.id])).status).toBe(200);
    // Le premier passage envoie ; on simule la perte de l'accusé : la ligne repasse en attente (verrou expiré).
    expect(await processReminderQueue(remindEnv())).toBe(1);
    expect(env.fake.dmMessagesTo(a.discordId)).toHaveLength(1);
    await db().reminderDelivery.updateMany({ data: { status: 'PENDING', sentAt: null, lockedUntil: null } });
    expect(await processReminderQueue(remindEnv())).toBe(0);
    expect(env.fake.dmMessagesTo(a.discordId)).toHaveLength(1); // toujours un seul message
    expect(await db().reminderDelivery.findFirstOrThrow()).toMatchObject({ status: 'SENT' });
  });

  it('plantage avant l’envoi : la reprise envoie bien le message (un seul)', async () => {
    const a = await newcomer();
    await send(owner, [a.id]);
    await db().reminderDelivery.updateMany({ data: { status: 'SENDING', attempts: 1, lockedUntil: new Date(Date.now() - 1000) } });
    expect(await processReminderQueue(remindEnv())).toBe(1);
    expect(env.fake.dmMessagesTo(a.discordId)).toHaveLength(1);
  });

  it('la liste nominative exige aussi « members.view » : sans lui, 403 sur la liste, l’envoi, l’aperçu et les réglages', async () => {
    await db().discordRole.create({ data: { id: ROLE_REM, name: 'Recruteur', position: 5 } });
    env.fake.addRole(ROLE_REM, 'Recruteur', 5);
    await db().rolePermission.createMany({
      data: ['admin.access', 'reminders.manage', 'dashboard.view'].map((permission) => ({ roleId: ROLE_REM, permission })),
    });
    env.fake.addMember({ id: '840000000000000004', username: 'sansannuaire', roles: [ROLE_REM] });
    const s = await login(env, '840000000000000004');
    const a = await newcomer();
    expect((await handleGetReminders(env.deps, get('/api/admin/reminders', s))).status).toBe(403);
    expect((await send(s, [a.id])).status).toBe(403);
    expect((await handlePutReminderSettings(env.deps, put('/api/admin/reminders/settings', s, { maxReminders: 2 }))).status).toBe(403);
    expect(await db().reminderDelivery.count()).toBe(0);
  });

  it('un administrateur principal gère directement l’envoi manuel et automatique, sans double validation', async () => {
    const a = await newcomer();
    expect((await send(owner, [a.id])).status).toBe(200);
    expect((await handlePutReminderSettings(env.deps, put('/api/admin/reminders/settings', owner, { autoEnabled: true }))).status).toBe(
      200,
    );
    expect(await processReminderQueue(remindEnv())).toBe(1);
    expect(await db().privacyRequestApproval.count()).toBe(0);
  });
});
