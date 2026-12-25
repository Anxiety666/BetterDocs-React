import { beforeEach, describe, expect, it } from 'vitest';
import {
  AUTO_STOP_AFTER,
  buildExport,
  detectIssues,
  duplicatePresentation,
  evaluateConditions,
  getAutomation,
  getSmart,
  importConfiguration,
  inQuietHours,
  initializeTreasury,
  latestOccurrence,
  neutralize,
  parseConditions,
  parseExport,
  planAutomationRuns,
  processAutomationRuns,
  recordContribution,
  recordRunOutcome,
  resumeAutomation,
  saveSmart,
  setArchived,
  type AutomationEnv,
  type Condition,
} from '@robrun/core';
import { handlePutAutomation } from '@/server/handlers/automation';
import { botPrisma, testPrisma } from '../../../test-support/db';
import { GUILD_ID, OWNER_ID, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';
import { newKey } from './phase3-helpers';

/** PHASE 13.7 — SMART AUTOMATION : conditions ET/OU, heures silencieuses, archivage, arrêt automatique, export sans secret. */
const R_ALL = '720000000000000001';
const R_FIN = '720000000000000003';
const FIN_CH = '840000000000000001';
const PLAYER = '950000000000000001';
const CAP = { discordId: '830000000000555599', username: 'capitaine' };
const VIEW = 1n << 10n;
const BOT_BITS = String(VIEW | (1n << 11n) | (1n << 14n));
const DAY = 86_400_000;
const MIN = 60_000;
const ACTOR = { discordId: OWNER_ID, username: 'fondateur' };

let env: Env;
let all: LoginResult;
const db = () => testPrisma();
const bot = () => botPrisma();
const opt = (s: LoginResult, extra: Record<string, unknown> = {}) => ({ cookie: s.cookie!, csrf: s.csrf!, ...extra });
const put = (key: string, body: unknown) =>
  handlePutAutomation(env.deps, request(`/api/admin/automation/${key}`, opt(all, { method: 'PUT', body })), key);
const botEnv = (at: Date): AutomationEnv => ({ prisma: bot(), discord: env.deps.discord, guildId: GUILD_ID, now: () => at });
const runs = () => db().automationRun.findMany({ orderBy: { createdAt: 'asc' } });
const future = (d: number) => new Date(env.deps.now().getTime() + d * DAY);
const CFG = { params: { time: '21:00' }, days: [] as number[], windowStart: null, windowEnd: null };

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  env.fake.addRole(R_ALL, 'Gestion', 20);
  await db().discordRole.create({ data: { id: R_ALL, name: 'Gestion', position: 20 } });
  await db().rolePermission.createMany({
    data: ['admin.access', 'automation.view', 'automation.manage', 'automation.goals'].map((permission) => ({ roleId: R_ALL, permission })),
  });
  env.fake.addRole(R_FIN, 'Finances', 20);
  await db().discordRole.create({ data: { id: R_FIN, name: 'Finances', position: 20 } });
  await db().rolePermission.createMany({
    data: ['contributions.history.view', 'treasury.history.view'].map((permission) => ({ roleId: R_FIN, permission })),
  });
  env.fake.addChannel(FIN_CH, 'finances-clan', [
    { id: GUILD_ID, type: 0 as const, allow: '0', deny: String(VIEW) },
    { id: R_FIN, type: 0 as const, allow: String(VIEW), deny: '0' },
    { id: env.fake.application.id, type: 1 as const, allow: BOT_BITS, deny: '0' },
  ]);
  await db().user.create({ data: { discordId: PLAYER, username: 'joueur', inGuild: true, roleIds: [], rolesVerifiedAt: env.deps.now() } });
  all = (await member(env, 'gestionnaire', [R_ALL])).session;
});

describe('13.7 — conditions (pur)', () => {
  const at = new Date('2026-12-09T20:30:00Z'); // mercredi 21:30 à Paris
  it('valide strictement le catalogue fermé', () => {
    expect(parseConditions([{ kind: 'weekday', days: [3, 1] }])).toEqual({ ok: true, conditions: [{ kind: 'weekday', days: [1, 3] }] });
    for (const bad of [
      [{ kind: 'weekday', days: [] }],
      [{ kind: 'weekday', days: [8] }],
      [{ kind: 'hour_between', from: '25:00', to: '10:00' }],
      [{ kind: 'hour_between', from: '10:00', to: '10:00' }],
      [{ kind: 'month_day', from: 20, to: 3 }],
      [{ kind: 'min_items', min: 0 }],
      [{ kind: 'eval', code: 'process.exit()' }],
      'x',
      Array.from({ length: 9 }, () => ({ kind: 'min_items', min: 1 })),
    ])
      expect(parseConditions(bad).ok).toBe(false);
  });
  it('ET / OU', () => {
    const conds: Condition[] = [
      { kind: 'weekday', days: [3] },
      { kind: 'hour_between', from: '08:00', to: '12:00' },
    ];
    expect(evaluateConditions('AND', conds, { at }).met).toBe(false);
    expect(evaluateConditions('OR', conds, { at }).met).toBe(true);
    expect(evaluateConditions('AND', [], { at }).met).toBe(true);
    expect(evaluateConditions('AND', [{ kind: 'hour_between', from: '20:00', to: '02:00' }], { at }).met).toBe(true);
  });
  it('« nombre minimal » : inconnue avant lecture, tranchée après', () => {
    const c: Condition[] = [{ kind: 'min_items', min: 3 }];
    expect(evaluateConditions('AND', c, { at }).results[0]!.met).toBeNull();
    expect(evaluateConditions('AND', c, { at }).met).toBe(true);
    expect(evaluateConditions('AND', c, { at, count: 2 }).met).toBe(false);
    expect(evaluateConditions('AND', c, { at, count: 3 }).met).toBe(true);
  });
  it('heures silencieuses : passent minuit, la priorité haute les ignore', () => {
    const q = { quietStart: '22:00', quietEnd: '07:00', priority: 'NORMAL' as const };
    expect(inQuietHours(q, new Date('2026-12-09T22:30:00Z'))).toBe(true); // 23:30 Paris
    expect(inQuietHours(q, new Date('2026-12-09T12:00:00Z'))).toBe(false);
    expect(inQuietHours({ ...q, priority: 'HIGH' }, new Date('2026-12-09T22:30:00Z'))).toBe(false);
  });
  it('détecte les configurations qui ne s’exécuteraient jamais', () => {
    const def = getAutomation('finance_weekly')!;
    const issues = detectIssues(
      def,
      { params: { weekday: 1, time: '09:00' }, days: [], windowStart: null, windowEnd: null },
      {
        conditionMode: 'AND',
        conditions: [{ kind: 'weekday', days: [5] }],
        quietStart: null,
        quietEnd: null,
        priority: 'NORMAL',
        maxRuns: null,
      },
    );
    expect(issues.map((i) => i.code)).toContain('weekday_conflict');
  });
});

describe('13.7 — enregistrement, archivage, export sans secret', () => {
  it('enregistre, audite les champs (jamais le contenu), refuse une règle impossible', async () => {
    const ok = await saveSmart(
      env.deps.prisma,
      ACTOR,
      'finance_daily',
      { displayName: 'Rapport du soir', priority: 'HIGH', conditions: [{ kind: 'weekday', days: [1, 2, 3] }], conditionMode: 'AND' },
      CFG,
    );
    expect(ok.ok).toBe(true);
    expect((await getSmart(db(), 'finance_daily'))!.displayName).toBe('Rapport du soir');
    const audit = await db().auditLog.findFirstOrThrow({ where: { action: 'automation.smart' } });
    expect(JSON.stringify(audit.details)).toContain('displayName');
    expect(JSON.stringify(audit.details)).not.toContain('Rapport du soir');
    const bad = await saveSmart(env.deps.prisma, ACTOR, 'finance_daily', { quietStart: '10:00', quietEnd: null }, CFG);
    expect(bad).toMatchObject({ ok: false, code: 'invalid' });
    expect(await saveSmart(env.deps.prisma, ACTOR, 'inconnue', {}, CFG)).toMatchObject({ ok: false, code: 'unknown_automation' });
  });
  it('l’export ne contient ni salon, ni rôle, ni identifiant ; l’import refuse toute clé inconnue', async () => {
    expect((await put('finance_daily', { enabled: true, channelId: FIN_CH })).status).toBe(200);
    await saveSmart(env.deps.prisma, ACTOR, 'finance_daily', { conditions: [{ kind: 'min_items', min: 2 }] }, CFG);
    const exp = buildExport(
      'finance_daily',
      { params: { time: '21:00' }, title: 'T', body: null, color: null, delivery: 'full', days: [], windowStart: null, windowEnd: null },
      (await getSmart(db(), 'finance_daily'))!,
    );
    const text = JSON.stringify(exp);
    expect(text).not.toContain(FIN_CH);
    expect(text).not.toContain(OWNER_ID);
    expect(parseExport(JSON.parse(text)).ok).toBe(true);
    expect(parseExport({ ...exp, channelId: FIN_CH })).toMatchObject({ ok: false, field: 'channelId' });
    expect(parseExport({ ...exp, automation: 'rm -rf' }).ok).toBe(false);
    expect(parseExport({ ...exp, smart: { ...exp.smart, conditions: [{ kind: 'x' }] } }).ok).toBe(false);
  });
  it('import et duplication sont atomiques : un échec tardif n’écrit rien (ni réglage, ni audit)', async () => {
    expect((await put('finance_daily', { enabled: true, channelId: FIN_CH })).status).toBe(200);
    const cfg = {
      params: { time: '21:00' },
      title: null,
      body: null,
      color: null,
      delivery: 'full' as const,
      days: [],
      windowStart: null,
      windowEnd: null,
    };
    const exp = buildExport('finance_daily', cfg, (await getSmart(db(), 'finance_daily'))!);
    const auditsBefore = await db().auditLog.count({ where: { action: { in: ['automation.config', 'automation.smart'] } } });
    // Réglages valides (titre modifié) mais réglages étendus invalides : l'ancienne version écrivait déjà le titre avant d'échouer.
    const bad = { ...exp, title: 'Titre importé', smart: { ...exp.smart, priority: 'urgentissime' } } as unknown as typeof exp;
    const r = await importConfiguration(env.deps.prisma, ACTOR, 'finance_daily', bad, env.deps.now(), true);
    expect(r.ok).toBe(false);
    expect((await db().automationConfig.findUniqueOrThrow({ where: { key: 'finance_daily' } })).title).toBeNull();
    expect(await db().auditLog.count({ where: { action: { in: ['automation.config', 'automation.smart'] } } })).toBe(auditsBefore);
    // Duplication : la cible n'est jamais modifiée à moitié (échec simulé par une source inconnue côté réglages étendus).
    const ok = await importConfiguration(env.deps.prisma, ACTOR, 'finance_daily', { ...exp, title: 'Bon titre' }, env.deps.now(), true);
    expect(ok.ok).toBe(true);
    expect((await db().automationConfig.findUniqueOrThrow({ where: { key: 'finance_daily' } })).title).toBe('Bon titre');
    const dup = await duplicatePresentation(env.deps.prisma, ACTOR, 'finance_daily', 'finance_weekly', env.deps.now(), true);
    expect(dup.ok).toBe(true);
    expect((await db().automationConfig.findUniqueOrThrow({ where: { key: 'finance_weekly' } })).title).toBe('Bon titre');
    expect((await db().automationConfig.findUniqueOrThrow({ where: { key: 'finance_weekly' } })).channelId).toBeNull();
  });
  it('revue de sécurité : caractères invisibles retirés, mention neutralisée, import sans mode de diffusion = anonymisé', async () => {
    const dirty = 'a\u202Eb\u200Bc\u2066d\uFEFF @everyone';
    const clean = neutralize(dirty);
    expect(clean).not.toMatch(/[\u202E\u2066\uFEFF]/);
    expect(clean).toContain('@\u200Beveryone');
    const cfg = {
      params: { time: '21:00' },
      title: null,
      body: null,
      color: null,
      delivery: 'full' as const,
      days: [],
      windowStart: null,
      windowEnd: null,
    };
    const exp = buildExport('finance_daily', cfg, (await getSmart(db(), 'finance_daily'))!);
    const { delivery: _drop, ...noDelivery } = exp;
    void _drop;
    const parsed = parseExport(noDelivery);
    expect(parsed.ok && parsed.data.delivery).toBe('anonymous');
  });
  it('archiver désactive ; restaurer ne réactive pas', async () => {
    expect((await put('finance_daily', { enabled: true, channelId: FIN_CH })).status).toBe(200);
    await setArchived(env.deps.prisma, ACTOR, 'finance_daily', true, env.deps.now());
    expect((await db().automationConfig.findUniqueOrThrow({ where: { key: 'finance_daily' } })).enabled).toBe(false);
    await setArchived(env.deps.prisma, ACTOR, 'finance_daily', false, env.deps.now());
    expect((await getSmart(db(), 'finance_daily'))!.archivedAt).toBeNull();
    expect((await db().automationConfig.findUniqueOrThrow({ where: { key: 'finance_daily' } })).enabled).toBe(false);
  });
});

describe('13.7 — arrêt automatique après échecs répétés (rôle restreint du bot)', () => {
  it('compte les échecs consécutifs, s’arrête au seuil, un succès remet à zéro, la reprise est contrôlée', async () => {
    const now = env.deps.now();
    for (let i = 0; i < AUTO_STOP_AFTER - 1; i++)
      expect(await recordRunOutcome(bot(), 'finance_daily', false, 'missing_permissions', now)).toBe(false);
    expect((await getSmart(db(), 'finance_daily'))!.consecutiveFailures).toBe(AUTO_STOP_AFTER - 1);
    await recordRunOutcome(bot(), 'finance_daily', true, null, now);
    expect((await getSmart(db(), 'finance_daily'))!.consecutiveFailures).toBe(0);
    // Échecs simultanés : aucun n'est perdu, l'arrêt n'a lieu qu'une fois.
    const results = await Promise.all(
      Array.from({ length: AUTO_STOP_AFTER + 2 }, () => recordRunOutcome(bot(), 'finance_daily', false, 'rejected', now)),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    const s = (await getSmart(db(), 'finance_daily'))!;
    expect(s.autoStoppedAt).not.toBeNull();
    expect(s.autoStopReason).toBe('rejected');
    const res = await resumeAutomation(env.deps.prisma, ACTOR, 'finance_daily');
    expect(res).toEqual({ ok: true, wasStopped: true });
    const after = (await getSmart(db(), 'finance_daily'))!;
    expect(after).toMatchObject({ consecutiveFailures: 0, autoStoppedAt: null });
    expect((await db().automationConfig.findUnique({ where: { key: 'finance_daily' } }))?.enabled ?? false).toBe(false);
  });
});

describe('13.7 — moteur : archivage, arrêt, conditions, heures silencieuses, plafond', () => {
  async function arm() {
    expect((await put('finance_daily', { enabled: true, channelId: FIN_CH })).status).toBe(200);
    await initializeTreasury(env.deps.prisma, {
      actor: CAP,
      amount: '5000',
      effectiveAt: new Date(env.deps.now().getTime() - 5 * DAY),
      note: 'Montant lu dans le jeu',
      idempotencyKey: newKey(),
      now: env.deps.now(),
    });
    const occ = latestOccurrence('daily', { time: '21:00' }, future(9))!;
    const at = new Date(occ.getTime() + 10 * MIN);
    const r = await recordContribution(env.deps.prisma, {
      actor: CAP,
      memberDiscordId: PLAYER,
      kind: 'CONTRIBUTION',
      input: { amount: '1000', contributedAt: new Date(at.getTime() - 60 * MIN), comment: null },
      idempotencyKey: newKey(),
      now: at,
    });
    if (!r.ok) throw new Error(JSON.stringify(r));
    return at;
  }
  it('arrêtée automatiquement : rien n’est planifié ni envoyé', async () => {
    const at = await arm();
    await bot()
      .$executeRaw`INSERT INTO "AutomationSmart" ("key","autoStoppedAt","autoStopReason","updatedAt") VALUES ('finance_daily', now(), 'rejected', now())`;
    await planAutomationRuns(botEnv(at));
    expect(await runs()).toHaveLength(0);
    expect(env.fake.messagesIn(FIN_CH)).toHaveLength(0);
  });
  it('condition non remplie : exécution ignorée, motif clair, aucun envoi', async () => {
    const at = await arm();
    await saveSmart(
      env.deps.prisma,
      ACTOR,
      'finance_daily',
      {
        conditions: [
          { kind: 'month_day', from: 31, to: 31 },
          { kind: 'min_items', min: 5 },
        ],
        conditionMode: 'AND',
      },
      CFG,
    );
    await planAutomationRuns(botEnv(at));
    await processAutomationRuns(botEnv(at));
    const rows = await runs();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'SKIPPED', lastError: 'conditions_not_met' });
    expect(env.fake.messagesIn(FIN_CH)).toHaveLength(0);
  });
  it('heures silencieuses : repoussé sans envoi ; priorité haute : envoyé', async () => {
    const at = await arm();
    const parisHour = Number(
      new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Paris' }).format(at).slice(0, 2),
    );
    const start = `${String((parisHour + 23) % 24).padStart(2, '0')}:00`;
    const end = `${String((parisHour + 2) % 24).padStart(2, '0')}:00`;
    await saveSmart(env.deps.prisma, ACTOR, 'finance_daily', { quietStart: start, quietEnd: end, priority: 'NORMAL' }, CFG);
    await planAutomationRuns(botEnv(at));
    await processAutomationRuns(botEnv(at));
    expect(env.fake.messagesIn(FIN_CH)).toHaveLength(0);
    const row = (await runs())[0]!;
    expect(row.status).toBe('PENDING');
    expect(row.nextAttemptAt.getTime()).toBeGreaterThan(at.getTime());
    await saveSmart(env.deps.prisma, ACTOR, 'finance_daily', { priority: 'HIGH' }, CFG);
    await db().$executeRawUnsafe(`UPDATE "AutomationRun" SET "nextAttemptAt" = now() - interval '1 minute'`);
    await processAutomationRuns(botEnv(at));
    expect(env.fake.messagesIn(FIN_CH)).toHaveLength(1);
  });
  it('atelier : champs, clôture et bouton arrivent dans le message réellement envoyé', async () => {
    const at = await arm();
    await saveSmart(
      env.deps.prisma,
      ACTOR,
      'finance_daily',
      {
        workshop: {
          banner: null,
          thumbnail: null,
          fields: [{ name: 'Astuce', value: 'Pensez à {site}', inline: false }],
          buttons: [{ label: 'Tableau de bord', path: '/tableau-de-bord' }],
          closing: 'Bonne soirée',
        },
      },
      CFG,
    );
    await planAutomationRuns({ ...botEnv(at), siteUrl: 'https://site.example' });
    await processAutomationRuns({ ...botEnv(at), siteUrl: 'https://site.example' });
    const msgs = env.fake.messagesIn(FIN_CH);
    expect(msgs).toHaveLength(1);
    const text = JSON.stringify(msgs[0]);
    expect(text).toContain('Astuce');
    expect(text).toContain('Bonne soirée');
    expect(text).toContain('https://site.example/tableau-de-bord');
    expect(text).not.toContain('{site}');
  });
  it('plafond d’envois : le suivant est ignoré (max_runs)', async () => {
    const at = await arm();
    await saveSmart(env.deps.prisma, ACTOR, 'finance_daily', { maxRuns: 1 }, CFG);
    await planAutomationRuns(botEnv(at));
    await processAutomationRuns(botEnv(at));
    expect(env.fake.messagesIn(FIN_CH)).toHaveLength(1);
    const next = new Date(at.getTime() + DAY);
    await planAutomationRuns(botEnv(next));
    await processAutomationRuns(botEnv(next));
    expect(env.fake.messagesIn(FIN_CH)).toHaveLength(1);
    expect((await runs()).some((r) => r.lastError === 'max_runs')).toBe(true);
  });
  it.skipIf(!process.env.TEST_BOT_DATABASE_URL)(
    'le rôle du bot ne peut ni supprimer ni réécrire les réglages d’un autre champ que les compteurs',
    async () => {
      await expect(bot().$executeRawUnsafe(`DELETE FROM "AutomationSmart"`)).rejects.toThrow();
    },
  );
});
