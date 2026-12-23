import { beforeEach, describe, expect, it } from 'vitest';
import {
  BUILDERS,
  detectTechnicalIncidents,
  getActiveSession,
  initializeTreasury,
  latestOccurrence,
  listAutomationConfigs,
  nextOccurrence,
  approveWipe,
  previewWipe,
  planAutomationRuns,
  processAutomationRuns,
  purgeAutomationHistory,
  recordBootGap,
  recordContribution,
  requestWipe,
  saveAutomationConfig,
  type AutomationEnv,
} from '@robrun/core';
import {
  handleAutomationRuns,
  handleDeactivateGoal,
  handleGetAutomation,
  handlePreviewAutomation,
  handlePutAutomation,
  handlePutGoal,
  handleTestAutomation,
} from '@/server/handlers/automation';
import { botPrisma, testPrisma } from '../../../test-support/db';
import { GUILD_ID, OWNER_ID, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';
import { newKey } from './phase3-helpers';

/**
 * PHASE 9 — Centre d'automatisation. Faux Discord + PostgreSQL réel ; jamais de Wipe ailleurs que sur la base de test.
 * Le moteur (planification, envoi, incidents, purge) est exécuté avec le propriétaire de test, comme le fait le bot avec son rôle.
 */
const ADMIN2 = '900000000000000002';
const R_ALL = '720000000000000001';
const R_VIEW = '720000000000000002';
const R_FIN = '720000000000000003';
const R_STAFF = '720000000000000004';
const R_OTHER = '720000000000000005';
const R_TARGET = '720000000000000006';
const FIN_CH = '840000000000000001';
const STAFF_CH = '840000000000000002';
const TARGET_CH = '840000000000000003';
const PLAYER = '950000000000000001';
const PLAYER2 = '950000000000000002';
const CAP = { discordId: '830000000000555599', username: 'capitaine' };
const VIEW = 1n << 10n;
const BOT_BITS = String(VIEW | (1n << 11n) | (1n << 14n));
const DAY = 86_400_000;
const MIN = 60_000;

let env: Env;
let all: LoginResult;
let viewer: LoginResult;
const db = () => testPrisma();
const bot = () => botPrisma();
const prisma = () => env.deps.prisma;
const opt = (s: LoginResult, extra: Record<string, unknown> = {}) => ({ cookie: s.cookie!, csrf: s.csrf!, ...extra });
const reservedTo = (role: string) => [
  { id: GUILD_ID, type: 0 as const, allow: '0', deny: String(VIEW) },
  { id: role, type: 0 as const, allow: String(VIEW), deny: '0' },
  { id: env.fake.application.id, type: 1 as const, allow: BOT_BITS, deny: '0' },
];
const setOverwrites = (id: string, o: ReturnType<typeof reservedTo>) => {
  env.fake.channels.get(id)!.overwrites = o;
};
const put = (key: string, body: unknown, s: LoginResult = all) =>
  handlePutAutomation(env.deps, request(`/api/admin/automation/${key}`, opt(s, { method: 'PUT', body })), key);
const botEnv = (at: Date): AutomationEnv => ({ prisma: bot(), discord: env.deps.discord, guildId: GUILD_ID, now: () => at });
const plan = (at: Date) => planAutomationRuns(botEnv(at));
const process_ = (at: Date) => processAutomationRuns(botEnv(at));
const runs = () => db().automationRun.findMany({ orderBy: { createdAt: 'asc' } });
const future = (days: number) => new Date(env.deps.now().getTime() + days * DAY);

async function addRole(id: string, perms: string[]) {
  env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 20);
  await db().discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 20 } });
  if (perms.length) await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
}
async function contribute(memberId: string, amount: string, at: Date, kind: 'CONTRIBUTION' | 'EXPENSE' = 'CONTRIBUTION') {
  const r = await recordContribution(prisma(), {
    actor: CAP,
    memberDiscordId: memberId,
    kind,
    input: { amount, contributedAt: new Date(at.getTime() - 60 * MIN), comment: null },
    idempotencyKey: newKey(),
    now: at,
  });
  if (!r.ok) throw new Error(JSON.stringify(r));
}
/** Heure d'un envoi valide : 10 minutes après la dernière occurrence planifiée (dans la tolérance), loin dans le futur de l'activation. */
function slot(kind: 'daily' | 'weekly', p: { time: string; weekday?: number }, days = 9) {
  const occ = latestOccurrence(kind, p, future(days))!;
  return { occ, at: new Date(occ.getTime() + 10 * MIN) };
}

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: `${OWNER_ID}, ${ADMIN2}` });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  env.fake.addMember({ id: ADMIN2, username: 'fondateur-deux', roles: [] });
  await addRole(R_ALL, ['admin.access', 'automation.view', 'automation.manage', 'automation.goals']);
  await addRole(R_VIEW, ['admin.access', 'automation.view']);
  await addRole(R_FIN, ['contributions.history.view', 'treasury.history.view']);
  await addRole(R_STAFF, ['members.details.view', 'bot.status.view']);
  await addRole(R_OTHER, ['dashboard.view']);
  await addRole(R_TARGET, []);
  env.fake.addChannel(FIN_CH, 'finances-clan', reservedTo(R_FIN));
  env.fake.addChannel(STAFF_CH, 'etat-major', reservedTo(R_STAFF));
  env.fake.addChannel(TARGET_CH, 'rappels', reservedTo(R_TARGET));
  for (const [id, name] of [
    [PLAYER, 'joueur-un'],
    [PLAYER2, 'joueur-deux'],
  ] as const)
    await db().user.create({
      data: { discordId: id, username: name, inGuild: true, roleIds: [R_TARGET], rolesVerifiedAt: env.deps.now() },
    });
  all = (await member(env, 'gestionnaire', [R_ALL])).session;
  viewer = (await member(env, 'lecteur', [R_VIEW])).session;
});

describe('9 — planification (Europe/Paris)', () => {
  it('hebdomadaire : lundi 09:00 heure de Paris, hiver (UTC+1) et été (UTC+2)', () => {
    const p = { time: '09:00', weekday: 1 };
    expect(latestOccurrence('weekly', p, new Date('2026-12-09T12:00:00Z'))!.toISOString()).toBe('2026-12-07T08:00:00.000Z');
    expect(latestOccurrence('weekly', p, new Date('2026-07-08T12:00:00Z'))!.toISOString()).toBe('2026-07-06T07:00:00.000Z');
    expect(nextOccurrence('weekly', p, new Date('2026-12-09T12:00:00Z'))!.toISOString()).toBe('2026-12-14T08:00:00.000Z');
  });
  it('changement d’heure : une occurrence existe chaque jour et reste stable', () => {
    const p = { time: '02:30' };
    for (const day of ['2026-03-29', '2026-10-25']) {
      const a = latestOccurrence('daily', p, new Date(`${day}T23:00:00Z`))!;
      expect(a.getTime()).toBeLessThanOrEqual(new Date(`${day}T23:00:00Z`).getTime());
      expect(latestOccurrence('daily', p, new Date(a.getTime() + 1))!.getTime()).toBe(a.getTime());
    }
  });
  it('intervalle : créneaux alignés ; paramètres invalides = aucune occurrence', () => {
    const t = latestOccurrence('interval', { everyMinutes: 15 }, new Date('2026-12-09T10:07:00Z'))!;
    expect(t.toISOString()).toBe('2026-12-09T10:00:00.000Z');
    expect(latestOccurrence('interval', { everyMinutes: 0 }, new Date())).toBeNull();
    expect(latestOccurrence('daily', { time: '25:00' }, new Date())).toBeNull();
  });
});

describe('9 — désactivé par défaut, configuration', () => {
  it('rien n’est activé et rien n’est planifié ni envoyé', async () => {
    const cfgs = await listAutomationConfigs(prisma());
    expect(cfgs.length).toBeGreaterThanOrEqual(15);
    expect(cfgs.every((c) => !c.enabled && c.channelId === null)).toBe(true);
    await plan(future(9));
    await process_(future(9));
    expect(await runs()).toHaveLength(0);
    expect(env.fake.messages.size).toBe(0);
  });

  it('validation : paramètre inconnu, hors bornes, salon requis, rôles requis, identifiant invalide', async () => {
    const actor = { discordId: OWNER_ID, username: 'f' };
    const now = env.deps.now();
    expect(await saveAutomationConfig(db(), actor, 'inconnue', {}, now)).toMatchObject({ ok: false, code: 'unknown_automation' });
    expect(await saveAutomationConfig(db(), actor, 'finance_daily', { params: { time: '99:99' } }, now)).toMatchObject({
      ok: false,
      code: 'invalid_params',
    });
    expect(await saveAutomationConfig(db(), actor, 'finance_daily', { params: { evil: 1 } }, now)).toMatchObject({
      ok: false,
      code: 'invalid_params',
    });
    expect(await saveAutomationConfig(db(), actor, 'finance_alerts', { params: { largeWithdrawal: '12.5' } }, now)).toMatchObject({
      ok: false,
      code: 'invalid_params',
    });
    expect(await saveAutomationConfig(db(), actor, 'finance_daily', { enabled: true }, now)).toMatchObject({
      ok: false,
      code: 'channel_required',
    });
    expect(await saveAutomationConfig(db(), actor, 'goals_reminders', { enabled: true, channelId: TARGET_CH }, now)).toMatchObject({
      ok: false,
      code: 'roles_required',
    });
    expect(await saveAutomationConfig(db(), actor, 'finance_daily', { channelId: 'abc' }, now)).toMatchObject({
      ok: false,
      code: 'invalid_channel',
    });
    expect(await saveAutomationConfig(db(), actor, 'finance_daily', { roleIds: [R_FIN] }, now)).toMatchObject({
      ok: false,
      code: 'invalid_roles',
    });
  });
});

describe('9 — API : permissions, CSRF, salons', () => {
  it('401 sans session ; 403 sans le droit ; lecture seule ne modifie rien ; CSRF obligatoire', async () => {
    expect((await handleGetAutomation(env.deps, request('/api/admin/automation', {}))).status).toBe(401);
    const noPerm = (await member(env, 'simple', [R_OTHER])).session;
    expect((await handleGetAutomation(env.deps, request('/api/admin/automation', opt(noPerm)))).status).toBe(403);
    const get = await handleGetAutomation(env.deps, request('/api/admin/automation', opt(viewer)));
    expect(get.status).toBe(200);
    const data = (await get.json()) as { canManage: boolean; canGoals: boolean; cards: { enabled: boolean }[] };
    expect(data.canManage).toBe(false);
    expect(data.cards.every((c) => !c.enabled)).toBe(true);
    expect((await put('finance_daily', { enabled: false }, viewer)).status).toBe(403);
    const noCsrf = await handlePutAutomation(
      env.deps,
      request('/api/admin/automation/finance_daily', { cookie: all.cookie!, method: 'PUT', body: { enabled: false } }),
      'finance_daily',
    );
    expect(noCsrf.status).toBe(403);
    const test = await handleTestAutomation(
      env.deps,
      request('/api/admin/automation/finance_daily/test', opt(viewer, { method: 'POST', body: {} })),
      'finance_daily',
    );
    expect(test.status).toBe(403);
  });

  it('clé inconnue = 404 ; corps invalide = 400 ; réglage invalide = 422', async () => {
    expect((await put('nimporte_quoi', {})).status).toBe(404);
    expect((await put('finance_daily', { enabled: 'oui' })).status).toBe(400);
    expect((await put('finance_daily', { inconnu: 1 })).status).toBe(400);
    expect((await put('finance_daily', { params: { time: 'bientôt' } })).status).toBe(422);
  });

  it('salon : visible de tous, d’un rôle non autorisé ou diffusable = refusé (409) ; réservé = accepté ; Discord injoignable = 503', async () => {
    env.fake.addChannel('840000000000000010', 'general');
    env.fake.addChannel('840000000000000011', 'autre', [...reservedTo(R_FIN), { id: R_OTHER, type: 0, allow: String(VIEW), deny: '0' }]);
    env.fake.addChannel('840000000000000012', 'annonces', reservedTo(R_FIN), 5);
    for (const id of ['840000000000000010', '840000000000000011', '840000000000000012'])
      expect((await put('finance_daily', { enabled: true, channelId: id })).status, id).toBe(409);
    expect((await put('finance_daily', { enabled: true, channelId: FIN_CH })).status).toBe(200);
    env.fake.down = true;
    expect((await put('finance_daily', { enabled: false })).status).toBe(503); // mutation sensible : vérification en direct des droits impossible = refus
    expect((await put('finance_weekly', { enabled: true, channelId: FIN_CH })).status).toBe(503);
    env.fake.down = false;
  });

  it('rappels nominatifs : le salon doit être réservé aux rôles rappelés ET visible d’eux', async () => {
    // Visible des seuls détenteurs de R_FIN, pas de R_TARGET : les rappelés ne le voient pas.
    expect((await put('goals_reminders', { enabled: true, channelId: FIN_CH, roleIds: [R_TARGET] })).status).toBe(409);
    expect((await put('goals_reminders', { enabled: true, channelId: TARGET_CH, roleIds: [R_TARGET] })).status).toBe(200);
  });

  it('aperçu = exemple fictif ; test = message d’exemple, après les mêmes contrôles ; limité en fréquence', async () => {
    const p = await handlePreviewAutomation(env.deps, request('/api/admin/automation/finance_daily/preview', opt(viewer)), 'finance_daily');
    const preview = (await p.json()) as { title: string; description: string };
    expect(preview.title).toContain('Exemple');
    expect(preview.description).toContain('fictives');
    const t = () =>
      handleTestAutomation(
        env.deps,
        request('/api/admin/automation/finance_daily/test', opt(all, { method: 'POST', body: { channelId: FIN_CH } })),
        'finance_daily',
      );
    expect((await t()).status).toBe(200);
    expect(env.fake.messagesIn(FIN_CH)).toHaveLength(1);
    // Salon public (10.5) : le test reste permis, il ne publie que des valeurs fictives ; un vrai envoi y reste refusé sans confirmation.
    setOverwrites(FIN_CH, []);
    expect((await t()).status).toBe(200);
    expect(JSON.stringify(env.fake.messagesIn(FIN_CH)[1])).toContain('fictives');
    setOverwrites(FIN_CH, reservedTo(R_FIN));
    expect((await t()).status).toBe(200);
    expect((await t()).status).toBe(429);
    expect((await db().automationRun.findMany({ where: { kind: 'TEST' } })).length).toBeGreaterThanOrEqual(3);
  });

  it('historique : filtres validés, jamais de donnée du clan', async () => {
    expect((await handleAutomationRuns(env.deps, request('/api/admin/automation/runs?status=NOPE', opt(viewer)))).status).toBe(400);
    expect((await handleAutomationRuns(env.deps, request('/api/admin/automation/runs?key=../x', opt(viewer)))).status).toBe(400);
    expect((await handleAutomationRuns(env.deps, request('/api/admin/automation/runs', opt(viewer)))).status).toBe(200);
  });

  it('objectifs : droit dédié, montant exact en chaîne, un seul actif par rôle et période, désactivation sans suppression', async () => {
    const putGoal = (body: unknown, s: LoginResult = all) =>
      handlePutGoal(env.deps, request('/api/admin/automation/goals', opt(s, { method: 'PUT', body })));
    expect((await putGoal({ scope: 'ROLE', roleId: R_TARGET, period: 'WEEK', targetAmount: '500' }, viewer)).status).toBe(403);
    expect((await putGoal({ scope: 'ROLE', roleId: R_TARGET, period: 'WEEK', targetAmount: '5.5' })).status).toBe(400);
    expect((await putGoal({ scope: 'ROLE', roleId: R_TARGET, period: 'WEEK', targetAmount: '0' })).status).toBe(422);
    expect((await putGoal({ scope: 'ROLE', roleId: '999999999999999999', period: 'WEEK', targetAmount: '5' })).status).toBe(422);
    expect((await putGoal({ scope: 'COLLECTIVE', roleId: R_TARGET, period: 'WEEK', targetAmount: '5' })).status).toBe(422);
    expect((await putGoal({ scope: 'ROLE', roleId: R_TARGET, period: 'WEEK', targetAmount: '500' })).status).toBe(200);
    expect((await putGoal({ scope: 'ROLE', roleId: R_TARGET, period: 'WEEK', targetAmount: '800' })).status).toBe(200);
    const goals = await db().contributionGoal.findMany();
    expect(goals).toHaveLength(1);
    expect(goals[0]!.targetAmount.toFixed(0)).toBe('800');
    await expect(db().$executeRawUnsafe(`UPDATE "ContributionGoal" SET "period" = 'MONTH'`)).rejects.toThrow();
    await expect(db().$executeRawUnsafe(`DELETE FROM "ContributionGoal"`)).rejects.toThrow();
    const off = await handleDeactivateGoal(
      env.deps,
      request(`/api/admin/automation/goals/${goals[0]!.id}/deactivate`, opt(all, { method: 'POST', body: {} })),
      goals[0]!.id,
    );
    expect(off.status).toBe(200);
    expect((await db().contributionGoal.findMany({ where: { active: true } })).length).toBe(0);
  });
});

describe('9 — exécution : idempotence, reprise, garde-fous', () => {
  beforeEach(async () => {
    expect((await put('finance_daily', { enabled: true, channelId: FIN_CH })).status).toBe(200);
    await initializeTreasury(prisma(), {
      actor: CAP,
      amount: '5000',
      effectiveAt: new Date(env.deps.now().getTime() - 5 * DAY),
      note: 'Montant lu dans le jeu',
      idempotencyKey: newKey(),
      now: env.deps.now(),
    });
  });

  it('une occurrence antérieure à l’activation n’est jamais rattrapée', async () => {
    await plan(new Date(env.deps.now().getTime() + 60_000));
    expect((await runs()).filter((r) => r.status === 'PENDING')).toHaveLength(0);
  });

  it('planifier puis traiter deux fois, ou en parallèle : un seul message', async () => {
    const { at } = slot('daily', { time: '21:00' });
    await contribute(PLAYER, '1000', at);
    await plan(at);
    await plan(at);
    expect(await runs()).toHaveLength(1);
    await Promise.all([process_(at), process_(at)]);
    await process_(at);
    const msgs = env.fake.messagesIn(FIN_CH);
    expect(msgs).toHaveLength(1);
    const row = (await runs())[0]!;
    expect(row.status).toBe('SENT');
    expect(row.messageId).toMatch(/^\d{17,20}$/);
    const embed = msgs[0]!.embeds[0] as { footer?: { text: string }; fields?: { name: string; value: string }[] };
    expect(embed.footer?.text).toContain('Automatisation n° ');
    expect(JSON.stringify(embed.fields)).toContain('Rapporté');
    await plan(at);
    expect(await runs()).toHaveLength(1);
  });

  it('reprise après coupure : message déjà publié mais non enregistré = adopté, pas republié', async () => {
    const { at } = slot('daily', { time: '21:00' });
    await contribute(PLAYER, '10', at);
    await plan(at);
    await process_(at);
    expect(env.fake.messagesIn(FIN_CH)).toHaveLength(1);
    const sent = (await runs())[0]!;
    // Simulation d'un plantage entre l'envoi et l'écriture : la ligne redevient « en attente » (jamais possible côté application).
    await db().$executeRawUnsafe(`ALTER TABLE "AutomationRun" DISABLE TRIGGER "AutomationRun_guard"`);
    try {
      await db().$executeRawUnsafe(
        `UPDATE "AutomationRun" SET status='PENDING', "messageId"=NULL, "sentAt"=NULL, "lockedUntil"=NULL, "nextAttemptAt"=now() WHERE id='${sent.id}'`,
      );
    } finally {
      await db().$executeRawUnsafe(`ALTER TABLE "AutomationRun" ENABLE TRIGGER "AutomationRun_guard"`);
    }
    await process_(at);
    expect(env.fake.messagesIn(FIN_CH)).toHaveLength(1);
    expect((await runs())[0]!.status).toBe('SENT');
  });

  it('occurrence trop ancienne : « manquée », rien n’est envoyé', async () => {
    const { occ } = slot('daily', { time: '21:00' });
    await plan(new Date(occ.getTime() + 6 * 3_600_000));
    const rows = await runs();
    expect(rows[0]).toMatchObject({ status: 'SKIPPED', lastError: 'missed' });
    await process_(new Date(occ.getTime() + 6 * 3_600_000));
    expect(env.fake.messages.size).toBe(0);
  });

  it('désactivée entre la planification et l’envoi : rien n’est envoyé', async () => {
    const { at } = slot('daily', { time: '21:00' });
    await plan(at);
    expect((await put('finance_daily', { enabled: false })).status).toBe(200);
    await process_(at);
    expect((await runs())[0]).toMatchObject({ status: 'SKIPPED', lastError: 'disabled' });
    expect(env.fake.messages.size).toBe(0);
  });

  it('salon devenu visible après la planification : refus à l’envoi, puis relance une fois réparé', async () => {
    const { at } = slot('daily', { time: '21:00' });
    await contribute(PLAYER, '10', at);
    await plan(at);
    setOverwrites(FIN_CH, []);
    await process_(at);
    expect((await runs())[0]).toMatchObject({ status: 'FAILED', lastError: 'audience_not_allowed' });
    expect(env.fake.messages.size).toBe(0);
    setOverwrites(FIN_CH, reservedTo(R_FIN));
    const { handleRetryAutomation } = await import('@/server/handlers/automation');
    const r = await handleRetryAutomation(
      env.deps,
      request('/api/admin/automation/finance_daily/retry', opt(all, { method: 'POST', body: {} })),
      'finance_daily',
    );
    expect(((await r.json()) as { retried: number }).retried).toBe(1);
    await process_(at);
    expect(env.fake.messagesIn(FIN_CH)).toHaveLength(1);
    expect((await runs())[0]!.status).toBe('SENT');
  });

  it('droit retiré au rôle autorisé : aucun salon n’est plus « réservé » (fermé par défaut)', async () => {
    const { at } = slot('daily', { time: '21:00' });
    await plan(at);
    await db().rolePermission.deleteMany({ where: { roleId: R_FIN } });
    await process_(at);
    expect((await runs())[0]).toMatchObject({ status: 'FAILED', lastError: 'audience_not_allowed' });
  });

  it('Discord injoignable : réessayé avec délai, aucune erreur brute, puis envoi unique', async () => {
    const { at } = slot('daily', { time: '21:00' });
    await plan(at);
    env.fake.down = true;
    await process_(at);
    let row = (await runs())[0]!;
    expect(row.status).toBe('PENDING');
    expect(row.lastError).toBe('discord_unavailable');
    expect(row.attempts).toBe(1);
    env.fake.down = false;
    await process_(new Date(at.getTime() + 20 * MIN));
    row = (await runs())[0]!;
    expect(row.status).toBe('SENT');
    expect(env.fake.messagesIn(FIN_CH)).toHaveLength(1);
  });

  it('anti-spam : au-delà de 10 messages par heure dans un salon, l’envoi est différé', async () => {
    const { at } = slot('daily', { time: '21:00' });
    for (let i = 0; i < 10; i++) {
      const r = await db().automationRun.create({
        data: { automationKey: 'finance_weekly', runKey: `x:${i}`, scheduledFor: at, nonce: `nonce-spam-${i}-abcdef` },
      });
      await db().automationRun.update({
        where: { id: r.id },
        data: { status: 'SENT', sentAt: at, messageId: `85000000000000000${i}`, summary: { channelId: FIN_CH } },
      });
    }
    await plan(at);
    await process_(at);
    const row = (await runs()).find((r) => r.automationKey === 'finance_daily')!;
    expect(row.status).toBe('PENDING');
    expect(row.lastError).toBe('rate_limited');
    expect(row.nextAttemptAt.getTime()).toBeGreaterThan(at.getTime());
    expect(env.fake.messages.size).toBe(0);
  });

  it('session active et Wipe : les chiffres suivent la session courante, l’ancienne n’est jamais mélangée', async () => {
    const { occ, at } = slot('daily', { time: '21:00' });
    await contribute(PLAYER, '1000', at);
    const build = async () => {
      const cfg = (await listAutomationConfigs(db())).find((c) => c.key === 'finance_daily')!;
      const r = await BUILDERS.finance_daily!({ db: bot(), now: at, occurrence: occ, cfg, siteName: 'ROB RUN' });
      if (r.kind !== 'send') throw new Error(r.code);
      return JSON.stringify(r.body.embeds[0]);
    };
    const before = await build();
    expect(before).toContain('Session 1');
    expect(before).toMatch(/1\s000/);
    const preview = (await previewWipe(db()))!;
    const terms = { reason: 'Le clan change de serveur', newName: 'Session 2', newServerName: 'EU-12', newServerId: 'srv-12' };
    const a1 = { discordId: OWNER_ID, username: 'fondateur', isPrincipalAdmin: true };
    const a2 = { discordId: ADMIN2, username: 'fondateur-deux', isPrincipalAdmin: true };
    const req = await requestWipe(db(), { actor: a1, terms, confirmation: 'WIPE', fingerprint: preview.fingerprint, now: at });
    if (!req.ok) throw new Error(JSON.stringify(req));
    const p2 = (await previewWipe(db()))!;
    const done = await approveWipe(db(), {
      actor: a2,
      requestId: req.request.id,
      confirmation: 'WIPE',
      fingerprint: p2.fingerprint,
      now: at,
    });
    expect(done.ok).toBe(true);
    expect((await getActiveSession(db()))!.name).toBe('Session 2');
    const after = await build();
    expect(after).toContain('Session 2');
    expect(after).not.toMatch(/1\s000/);
  });
});

describe('9 — rappels d’objectif : confidentialité, mentions, un rappel par période', () => {
  it('mentionne seulement les membres sous l’objectif, sans montant, sans @everyone ; pas de second rappel', async () => {
    expect((await put('goals_reminders', { enabled: true, channelId: TARGET_CH, roleIds: [R_TARGET] })).status).toBe(200);
    await db().contributionGoal.create({ data: { scope: 'ROLE', roleId: R_TARGET, period: 'WEEK', targetAmount: '500' } });
    const { at, occ } = slot('weekly', { time: '18:00', weekday: 5 });
    await contribute(PLAYER, '100', at);
    await contribute(PLAYER2, '900', at);
    await plan(at);
    await process_(at);
    const msgs = env.fake.messagesIn(TARGET_CH);
    expect(msgs).toHaveLength(1);
    const m = msgs[0] as unknown as {
      content?: string;
      embeds?: unknown;
      allowed_mentions?: { parse: string[]; roles: string[]; users?: string[] };
    };
    expect(m.content).toContain(`<@${PLAYER}>`);
    expect(m.content).not.toContain(PLAYER2);
    expect(m.allowed_mentions).toMatchObject({ parse: [], roles: [], users: [PLAYER] });
    // Contenu visible seulement : le nonce hexadécimal peut contenir « 100 » par hasard.
    expect(JSON.stringify({ c: m.content, e: m.embeds, a: m.allowed_mentions })).not.toContain('100');
    const cfg = (await listAutomationConfigs(db())).find((c) => c.key === 'goals_reminders')!;
    const again = await BUILDERS.goals_reminders!({ db: bot(), now: at, occurrence: occ, cfg, siteName: 'x' });
    expect(again).toEqual({ kind: 'skip', code: 'nothing_to_report' });
  });

  it('salon rendu visible d’un autre rôle : aucun rappel nominatif n’est publié', async () => {
    expect((await put('goals_reminders', { enabled: true, channelId: TARGET_CH, roleIds: [R_TARGET] })).status).toBe(200);
    await db().contributionGoal.create({ data: { scope: 'ROLE', roleId: R_TARGET, period: 'WEEK', targetAmount: '500' } });
    const { at } = slot('weekly', { time: '18:00', weekday: 5 });
    await plan(at);
    setOverwrites(TARGET_CH, [...reservedTo(R_TARGET), { id: R_OTHER, type: 0, allow: String(VIEW), deny: '0' }]);
    await process_(at);
    expect((await runs())[0]).toMatchObject({ status: 'FAILED', lastError: 'audience_not_allowed' });
    expect(env.fake.messages.size).toBe(0);
  });
});

describe('9 — surveillance technique : incidents', () => {
  const beat = (connected: boolean) =>
    db().$executeRawUnsafe(
      `INSERT INTO "BotHeartbeat" ("id","beatAt","startedAt","gatewayConnected","version") VALUES ('bot', now(), now(), ${connected}, 't')
       ON CONFLICT ("id") DO UPDATE SET "beatAt" = now(), "gatewayConnected" = ${connected}`,
    );

  it('un seul incident ouvert par nature, rétabli à la reconnexion, annoncé une seule fois', async () => {
    expect((await put('tech_bot', { enabled: true, channelId: STAFF_CH })).status).toBe(200);
    await beat(false);
    const now = new Date();
    await detectTechnicalIncidents(bot(), now);
    await detectTechnicalIncidents(bot(), now);
    expect(await db().technicalIncident.count({ where: { kind: 'bot_gateway', status: 'OPEN' } })).toBe(1);
    await expect(
      db().technicalIncident.create({ data: { kind: 'bot_gateway', status: 'OPEN', openedAt: now, lastSeenAt: now } }),
    ).rejects.toThrow();
    await beat(true);
    await detectTechnicalIncidents(bot(), now);
    const inc = await db().technicalIncident.findFirstOrThrow({ where: { kind: 'bot_gateway' } });
    expect(inc.status).toBe('RESOLVED');
    await expect(db().$executeRawUnsafe(`UPDATE "TechnicalIncident" SET status = 'OPEN' WHERE id = '${inc.id}'`)).rejects.toThrow();
    // Annonce : une seule fois, seulement si l'automatisation est activée.
    const later = future(9);
    const occ = latestOccurrence('interval', { everyMinutes: 5 }, later)!;
    await plan(new Date(occ.getTime() + MIN));
    await process_(new Date(occ.getTime() + MIN));
    expect(env.fake.messagesIn(STAFF_CH)).toHaveLength(1);
    expect((await db().technicalIncident.findUniqueOrThrow({ where: { id: inc.id } })).announcedAt).not.toBeNull();
    const occ2 = new Date(occ.getTime() + 5 * MIN);
    await plan(new Date(occ2.getTime() + MIN));
    await process_(new Date(occ2.getTime() + MIN));
    expect(env.fake.messagesIn(STAFF_CH)).toHaveLength(1);
  });

  it('redémarrage après une interruption : constaté a posteriori ; un battement récent ne crée rien', async () => {
    const now = new Date();
    expect(await recordBootGap(bot(), null, now)).toBe(false);
    expect(await recordBootGap(bot(), new Date(now.getTime() - MIN), now)).toBe(false);
    expect(await recordBootGap(bot(), new Date(now.getTime() - 30 * MIN), now)).toBe(true);
    expect(await db().technicalIncident.findMany({ where: { kind: 'bot_gap' } })).toHaveLength(1);
  });
});

describe('9 — membres et opérations (lecture seule, une fois par élément)', () => {
  it('recrues à évaluer : une seule fois par recrue, aucun changement de rôle', async () => {
    const RECRUIT = '1571926243769581578';
    await db().user.update({
      where: { discordId: PLAYER },
      data: { roleIds: [RECRUIT], joinedGuildAt: new Date(env.deps.now().getTime() - 30 * DAY) },
    });
    expect((await put('recruits_followup', { enabled: true, channelId: STAFF_CH })).status).toBe(200);
    const { at } = slot('daily', { time: '10:00' });
    await plan(at);
    await process_(at);
    expect(env.fake.messagesIn(STAFF_CH)).toHaveLength(1);
    expect(JSON.stringify(env.fake.messagesIn(STAFF_CH)[0])).toContain('joueur-un');
    const next = new Date(at.getTime() + DAY);
    await plan(next);
    await process_(next);
    expect(env.fake.messagesIn(STAFF_CH)).toHaveLength(1);
    expect((await db().user.findUniqueOrThrow({ where: { discordId: PLAYER } })).roleIds).toEqual([RECRUIT]);
  });

  it('inactivité : seulement les connexions au SITE ; jamais-connectés listés à part', async () => {
    await db().user.update({
      where: { discordId: PLAYER },
      data: { lastLoginAt: new Date(env.deps.now().getTime() - 60 * DAY), firstLoginAt: new Date(env.deps.now().getTime() - 90 * DAY) },
    });
    const cfg = (await listAutomationConfigs(db())).find((c) => c.key === 'members_inactivity')!;
    const r = await BUILDERS.members_inactivity!({ db: bot(), now: future(0), occurrence: future(0), cfg, siteName: 'x' });
    if (r.kind !== 'send') throw new Error(r.code);
    const text = JSON.stringify(r.body.embeds[0]);
    expect(text).toContain('joueur-un');
    expect(text).toContain('activité en jeu');
    expect(text).not.toContain('joueur-deux');
  });

  it('opérations : récapitulatif sans les opérations réservées ; peu de participants signalé une seule fois', async () => {
    const start = new Date(env.deps.now().getTime() + 6 * 3_600_000);
    const ev = await db().clanEvent.create({
      data: {
        title: 'Raid ouvert',
        startsAt: start,
        endsAt: new Date(start.getTime() + 3_600_000),
        organizerId: PLAYER,
        organizerName: 'joueur-un',
        createdById: PLAYER,
        createdBy: 'joueur-un',
      },
    });
    const hidden = await db().clanEvent.create({
      data: {
        title: 'Opération secrète',
        startsAt: start,
        endsAt: new Date(start.getTime() + 3_600_000),
        organizerId: PLAYER,
        organizerName: 'joueur-un',
        createdById: PLAYER,
        createdBy: 'joueur-un',
        roles: { create: [{ roleId: R_FIN }] },
      },
    });
    const cfgs = await listAutomationConfigs(db());
    const get = (k: string) => cfgs.find((c) => c.key === k)!;
    const digest = await BUILDERS.events_digest!({
      db: bot(),
      now: env.deps.now(),
      occurrence: env.deps.now(),
      cfg: get('events_digest'),
      siteName: 'x',
    });
    if (digest.kind !== 'send') throw new Error(digest.code);
    const text = JSON.stringify(digest.body.embeds[0]);
    expect(text).toContain('Raid ouvert');
    expect(text).not.toContain('Opération secrète');
    expect(hidden.id).not.toBe(ev.id);
    expect((await put('events_low_participation', { enabled: true, channelId: STAFF_CH })).status).toBe(409); // salon d'état-major : pas events.update
  });
});

describe('9 — RGPD, garde-fous de base, conservation', () => {
  it('effacement : marques nominatives supprimées, updatedBy pseudonymisé, objectifs conservés', async () => {
    expect((await put('finance_daily', { enabled: true, channelId: FIN_CH })).status).toBe(200);
    await db().automationItemMark.create({ data: { automationKey: 'goals_reminders', itemKey: `goal:g1:2026-12-07:${PLAYER}` } });
    await db().automationItemMark.create({ data: { automationKey: 'goals_reminders', itemKey: `goal:g1:2026-12-07:${PLAYER2}` } });
    const admin = (await db().automationConfig.findUniqueOrThrow({ where: { key: 'finance_daily' } })).updatedBy!;
    await db().$queryRawUnsafe(`SELECT public.robrun_privacy_anonymize('${PLAYER}', false)`);
    const marks = await db().automationItemMark.findMany();
    expect(marks.map((m) => m.itemKey).join()).not.toContain(PLAYER);
    expect(marks).toHaveLength(1);
    await db().$queryRawUnsafe(`SELECT public.robrun_privacy_anonymize('${admin}', false)`);
    const after = await db().automationConfig.findUniqueOrThrow({ where: { key: 'finance_daily' } });
    expect(after.updatedBy).not.toBe(admin);
    expect(after.channelId).toBe(FIN_CH);
  });

  it('une exécution est immuable ; message et date d’envoi écrits une seule fois ; pas de suppression récente', async () => {
    const r = await db().automationRun.create({
      data: { automationKey: 'finance_daily', runKey: 'k1', scheduledFor: new Date(), nonce: 'nonce-guard-1-abcdef' },
    });
    await expect(db().$executeRawUnsafe(`UPDATE "AutomationRun" SET "runKey" = 'autre' WHERE id = '${r.id}'`)).rejects.toThrow();
    await expect(
      db().$executeRawUnsafe(`UPDATE "AutomationRun" SET "messageId" = '850000000000000001' WHERE id = '${r.id}'`),
    ).rejects.toThrow();
    await expect(db().$executeRawUnsafe(`DELETE FROM "AutomationRun" WHERE id = '${r.id}'`)).rejects.toThrow();
    await db().automationRun.update({ where: { id: r.id }, data: { status: 'SENT', messageId: '850000000000000001', sentAt: new Date() } });
    await expect(
      db().$executeRawUnsafe(`UPDATE "AutomationRun" SET "messageId" = '850000000000000002' WHERE id = '${r.id}'`),
    ).rejects.toThrow();
    await expect(
      db().$executeRawUnsafe(
        `INSERT INTO "AutomationRun" (id,"automationKey","runKey","scheduledFor",status,nonce,"updatedAt") VALUES ('z','finance_daily','k2',now(),'SENT','nonce-guard-2-abcdef',now())`,
      ),
    ).rejects.toThrow();
    await expect(
      db().$executeRawUnsafe(`INSERT INTO "AutomationConfig" ("key","enabled","updatedAt") VALUES ('finance_x',true,now())`),
    ).rejects.toThrow();
  });

  it('conservation : les anciennes exécutions, marques et incidents résolus sont purgés, les récents restent', async () => {
    const old = new Date(Date.now() - 200 * DAY);
    await db().automationRun.create({
      data: {
        automationKey: 'finance_daily',
        runKey: 'old',
        scheduledFor: old,
        createdAt: old,
        status: 'SKIPPED',
        nonce: 'nonce-old-abcdef-123',
      },
    });
    await db().automationRun.create({
      data: { automationKey: 'finance_daily', runKey: 'new', scheduledFor: new Date(), status: 'SKIPPED', nonce: 'nonce-new-abcdef-123' },
    });
    await db().automationItemMark.create({ data: { automationKey: 'x_mark', itemKey: 'old', createdAt: old } });
    await db().technicalIncident.create({ data: { kind: 'bot_gap', status: 'RESOLVED', openedAt: old, lastSeenAt: old, resolvedAt: old } });
    const r = await purgeAutomationHistory(bot(), new Date());
    expect(r).toEqual({ runs: 1, marks: 1, incidents: 1 });
    expect((await runs()).map((x) => x.runKey)).toEqual(['new']);
  });
});
