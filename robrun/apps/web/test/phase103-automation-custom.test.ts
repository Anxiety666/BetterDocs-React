import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyCustomization,
  buildCustomSample,
  checkTemplate,
  configHashOf,
  getAutomation,
  initializeTreasury,
  latestOccurrence,
  occurrenceAllowed,
  planAutomationRuns,
  processAutomationRuns,
  recordContribution,
  renderTemplate,
  type AutomationEnv,
} from '@robrun/core';
import {
  handleGetAutomation,
  handlePreviewCustomAutomation,
  handlePutAutomation,
  handleTestAutomation,
  handleWaiverRevoke,
} from '@/server/handlers/automation';
import { botPrisma, testPrisma } from '../../../test-support/db';
import { GUILD_ID, OWNER_ID, login, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';
import { newKey } from './phase3-helpers';

/**
 * PHASE 10.3 — Liberté de configuration des automatisations. Faux Discord + PostgreSQL réel.
 * Salon libre ; avertissements ; mode anonyme ; dérogation à deux administrateurs principaux ; réglages avancés réservés ; audit.
 */
const ADMIN2 = '900000000000000002';
const R_ALL = '720000000000000001';
const R_ADV = '720000000000000002';
const R_FIN = '720000000000000003';
const R_PING = '720000000000000004';
const FIN_CH = '840000000000000001';
const PUB_CH = '840000000000000002';
const PLAYER = '950000000000000001';
const CAP = { discordId: '830000000000555599', username: 'capitaine' };
const VIEW = 1n << 10n;
const BOT_BITS = String(VIEW | (1n << 11n) | (1n << 14n));
const DAY = 86_400_000;
const MIN = 60_000;

let env: Env;
let basic: LoginResult;
let advanced: LoginResult;
let founder: LoginResult;
let founder2: LoginResult;
const db = () => testPrisma();
const prisma = () => env.deps.prisma;
const opt = (s: LoginResult, extra: Record<string, unknown> = {}) => ({ cookie: s.cookie!, csrf: s.csrf!, ...extra });
const reservedTo = (role: string) => [
  { id: GUILD_ID, type: 0 as const, allow: '0', deny: String(VIEW) },
  { id: role, type: 0 as const, allow: String(VIEW), deny: '0' },
  { id: env.fake.application.id, type: 1 as const, allow: BOT_BITS, deny: '0' },
];
const put = (key: string, body: unknown, s: LoginResult = founder) =>
  handlePutAutomation(env.deps, request(`/api/admin/automation/${key}`, opt(s, { method: 'PUT', body })), key);
const revoke = (key: string, id: string, s: LoginResult) =>
  handleWaiverRevoke(
    env.deps,
    request(`/api/admin/automation/${key}/waiver/${id}`, opt(s, { method: 'POST', body: { action: 'revoke' } })),
    key,
    id,
  );
const botEnv = (at: Date): AutomationEnv => ({ prisma: botPrisma(), discord: env.deps.discord, guildId: GUILD_ID, now: () => at });
const runs = () => db().automationRun.findMany({ orderBy: { createdAt: 'asc' } });
const future = (days: number) => new Date(env.deps.now().getTime() + days * DAY);
const slot = (days = 9) => {
  const occ = latestOccurrence('daily', { time: '21:00' }, future(days))!;
  return { occ, at: new Date(occ.getTime() + 10 * MIN) };
};

async function addRole(id: string, perms: string[]) {
  env.fake.addRole(id, `Rôle ${id.slice(-2)}`, 20);
  await db().discordRole.create({ data: { id, name: `Rôle ${id.slice(-2)}`, position: 20 } });
  if (perms.length) await db().rolePermission.createMany({ data: perms.map((permission) => ({ roleId: id, permission })) });
}
async function seedFinance(at: Date) {
  await initializeTreasury(prisma(), {
    actor: CAP,
    amount: '5000',
    effectiveAt: new Date(env.deps.now().getTime() - 5 * DAY),
    note: 'Montant lu dans le jeu',
    idempotencyKey: newKey(),
    now: env.deps.now(),
  });
  const r = await recordContribution(prisma(), {
    actor: CAP,
    memberDiscordId: PLAYER,
    kind: 'CONTRIBUTION',
    input: { amount: '1000', contributedAt: new Date(at.getTime() - 60 * MIN), comment: null },
    idempotencyKey: newKey(),
    now: at,
  });
  if (!r.ok) throw new Error(JSON.stringify(r));
}

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: `${OWNER_ID}, ${ADMIN2}` });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  env.fake.addMember({ id: ADMIN2, username: 'fondateur-deux', roles: [] });
  await addRole(R_ALL, ['admin.access', 'automation.view', 'automation.manage']);
  await addRole(R_ADV, ['admin.access', 'automation.view', 'automation.manage', 'automation.advanced']);
  await addRole(R_FIN, ['contributions.history.view', 'treasury.history.view']);
  await addRole(R_PING, []);
  env.fake.addChannel(FIN_CH, 'finances-clan', reservedTo(R_FIN));
  env.fake.addChannel(PUB_CH, 'general'); // visible de tous
  await db().user.create({
    data: { discordId: PLAYER, username: 'joueur-un', inGuild: true, roleIds: [], rolesVerifiedAt: env.deps.now() },
  });
  basic = (await member(env, 'gestionnaire', [R_ALL])).session;
  advanced = (await member(env, 'avance', [R_ADV])).session;
  founder = await login(env, OWNER_ID);
  founder2 = await login(env, ADMIN2);
});

describe('10.3 — modèle de texte : variables sûres', () => {
  it('variables inconnues, secrets et caractères de contrôle refusés', () => {
    expect(checkTemplate('Bonjour {site}, {date} à {heure} ({nombre})').ok).toBe(true);
    expect(checkTemplate('{membre}')).toMatchObject({ ok: false, reason: 'unknown_variable' });
    expect(checkTemplate('{montant}')).toMatchObject({ ok: false, reason: 'unknown_variable' });
    expect(checkTemplate('token=abcdef123456')).toMatchObject({ ok: false, reason: 'secret' });
    expect(checkTemplate('Bearer abcdefghijklmnopqrstuvwxyz')).toMatchObject({ ok: false, reason: 'secret' });
    expect(checkTemplate('a\u0007b')).toMatchObject({ ok: false, reason: 'control' });
  });
  it('rendu : mentions et balisage neutralisés, longueur bornée', () => {
    const out = renderTemplate('@everyone <@&123> {site}', { site: '@here' });
    expect(out).not.toMatch(/@everyone|@here|<@/);
    expect([...renderTemplate('x'.repeat(2000), {}, 800)]).toHaveLength(800);
  });
});

describe('10.3 — réglages avancés : droit dédié et validation', () => {
  it('sans « automation.advanced » : 403 ; avec : accepté ; sans CSRF : 403', async () => {
    const body = { title: 'Rapport {site}', color: 0x123456 };
    expect((await put('finance_daily', body, basic)).status).toBe(403);
    expect((await put('finance_daily', { reset: true }, basic)).status).toBe(403);
    expect((await put('finance_daily', body, advanced)).status).toBe(200);
    expect(
      (
        await handlePutAutomation(
          env.deps,
          request('/api/admin/automation/finance_daily', { cookie: advanced.cookie!, method: 'PUT', body }),
          'finance_daily',
        )
      ).status,
    ).toBe(403);
    // Les réglages ordinaires restent permis sans le droit avancé.
    expect((await put('finance_daily', { params: { time: '20:00' } }, basic)).status).toBe(200);
    const row = await db().automationConfig.findUnique({ where: { key: 'finance_daily' } });
    expect(row).toMatchObject({ title: 'Rapport {site}', color: 0x123456 });
  });

  it('validation stricte : variable inconnue, secret, couleur, jours, plage incomplète ou nulle, trop de rôles', async () => {
    const bad = async (body: Record<string, unknown>, status = 422) =>
      expect((await put('finance_daily', body, advanced)).status, JSON.stringify(body)).toBe(status);
    await bad({ title: 'Solde de {membre}' });
    await bad({ body: 'password: hunter2hunter2' });
    await bad({ color: 0x1000000 }, 400);
    await bad({ color: -1 }, 400);
    await bad({ days: [0] }, 400);
    await bad({ days: [1, 1] });
    await bad({ windowStart: '08:00' });
    await bad({ windowStart: '08:00', windowEnd: '08:00' });
    await bad({ delivery: 'secret' }, 400);
    await bad({ mentionRoleIds: ['1', '2'] }, 400);
    await bad({ mentionRoleIds: Array.from({ length: 6 }, (_, i) => `72000000000000010${i}`) }, 400);
    await bad({ inconnu: true }, 400);
    expect((await db().automationConfig.findMany()).length).toBe(0);
  });

  it('restaurer les défauts : réglages effacés, état et salon conservés ; audité sans le contenu', async () => {
    expect((await put('finance_daily', { channelId: FIN_CH, enabled: true })).status).toBe(200);
    expect(
      (
        await put('finance_daily', {
          title: 'Titre perso',
          body: 'Texte perso',
          color: 255,
          delivery: 'anonymous',
          days: [1, 2],
          windowStart: '08:00',
          windowEnd: '23:00',
          mentionRoleIds: [R_PING],
          params: { time: '19:00' },
        })
      ).status,
    ).toBe(200);
    expect((await put('finance_daily', { reset: true })).status).toBe(200);
    const row = await db().automationConfig.findUnique({ where: { key: 'finance_daily' } });
    expect(row).toMatchObject({
      enabled: true,
      channelId: FIN_CH,
      title: null,
      body: null,
      color: null,
      delivery: 'full',
      days: [],
      windowStart: null,
      windowEnd: null,
      mentionRoleIds: [],
    });
    const audits = await db().auditLog.findMany({ where: { action: 'automation.config' } });
    expect(audits.length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(audits.map((a) => a.details))).not.toMatch(/Titre perso|Texte perso/);
  });

  it('la configuration existante n’est jamais modifiée d’office : valeurs par défaut', async () => {
    await db().automationConfig.create({ data: { key: 'finance_weekly', enabled: false } });
    const res = await handleGetAutomation(env.deps, request('/api/admin/automation', opt(basic)));
    const data = (await res.json()) as {
      canAdvanced: boolean;
      cards: { key: string; customized: boolean; delivery: string; title: string | null }[];
    };
    expect(data.canAdvanced).toBe(false);
    expect(data.cards.every((c) => !c.customized && c.delivery === 'full' && c.title === null)).toBe(true);
  });
});

describe('10.3 — message personnalisé, aperçu et test', () => {
  it('rendu : titre, couleur, introduction, rôles mentionnés explicitement, jamais de mention brute', () => {
    const def = getAutomation('finance_daily')!;
    const sample = buildCustomSample(
      def,
      'ROB RUN',
      { title: 'Alerte {automatisation}', body: '@everyone {site}', color: 0x00ff00, mentionRoleIds: [R_PING], delivery: 'full' },
      new Date('2026-12-09T10:00:00Z'),
    );
    const embed = sample.embeds[0] as { title: string; color: number; description: string };
    expect(embed.title).toContain('Alerte');
    expect(embed.color).toBe(0x00ff00);
    expect(embed.description).not.toContain('@everyone');
    // Aperçu et test : aucun rôle n'est notifié.
    expect(sample.content).toBeUndefined();
    expect(sample.allowed_mentions.roles).toEqual([]);
    const real = applyCustomization(
      sample,
      def,
      { title: null, body: null, color: null, mentionRoleIds: [R_PING], delivery: 'full' },
      { siteName: 'ROB RUN', now: new Date() },
      { mentions: true },
    );
    expect(real.content).toBe(`<@&${R_PING}>`);
    expect(real.allowed_mentions).toMatchObject({ parse: [], roles: [R_PING] });
  });

  it('aperçu avant enregistrement : réglages candidats, destinataires, avertissements, empreinte ; rien n’est enregistré', async () => {
    const res = await handlePreviewCustomAutomation(
      env.deps,
      request(
        '/api/admin/automation/finance_daily/preview',
        opt(basic, { method: 'POST', body: { channelId: PUB_CH, title: 'Mon titre', color: 255 } }),
      ),
      'finance_daily',
    );
    expect(res.status).toBe(200);
    const p = (await res.json()) as {
      title: string;
      color: number;
      recipients: { channelName: string };
      assessment: { needsWaiver: boolean; warnings: unknown[] };
      sendAllowed: boolean;
      fingerprint: string;
    };
    expect(p).toMatchObject({ title: 'Mon titre', color: 255, sendAllowed: false });
    expect(p.recipients.channelName).toBe('general');
    expect(p.assessment.needsWaiver).toBe(true);
    expect(p.fingerprint).toMatch(/^[a-f0-9]{12}$/);
    expect(await db().automationConfig.count()).toBe(0);
    const bad = await handlePreviewCustomAutomation(
      env.deps,
      request('/api/admin/automation/finance_daily/preview', opt(basic, { method: 'POST', body: { title: '{secret}' } })),
      'finance_daily',
    );
    expect(bad.status).toBe(422);
  });

  it('test : valeurs fictives, aucune mention ; permis dans un salon non réservé (rien de réel n’y est publié)', async () => {
    const t = (body: Record<string, unknown>) =>
      handleTestAutomation(
        env.deps,
        request('/api/admin/automation/finance_daily/test', opt(founder, { method: 'POST', body })),
        'finance_daily',
      );
    const pub = await t({ channelId: PUB_CH });
    expect(pub.status).toBe(200);
    expect(JSON.stringify(env.fake.messagesIn(PUB_CH))).not.toMatch(/joueur-un|<@/);
    expect((await t({ channelId: FIN_CH, title: 'Test perso', color: 255, mentionRoleIds: [R_PING] })).status).toBe(200); // rôles jamais notifiés par un test
    const m = env.fake.messagesIn(FIN_CH)[0]!;
    expect((m.embeds[0] as { title: string }).title).toBe('Test perso');
    expect(m.content ?? '').toBe('');
    expect(env.fake.messagesIn(FIN_CH).every((x) => !x.content)).toBe(true);
    expect((await t({ channelId: PUB_CH, delivery: 'anonymous' })).status).toBe(200);
  });
});

describe('10.3/10.4 — mode anonyme et autorisation d’un administrateur principal', () => {
  it('anonymisé : salon public accepté, aucune donnée ni nom ni montant ni mention de membre', async () => {
    const { occ, at } = slot();
    await seedFinance(at);
    expect((await put('finance_daily', { channelId: PUB_CH, delivery: 'anonymous', title: 'Rapport du jour' })).status).toBe(200);
    expect((await put('finance_daily', { enabled: true })).status).toBe(200);
    await db().automationConfig.update({ where: { key: 'finance_daily' }, data: { enabledSince: new Date(occ.getTime() - DAY) } });
    await planAutomationRuns(botEnv(at));
    await processAutomationRuns(botEnv(at));
    const msgs = env.fake.messagesIn(PUB_CH);
    expect(msgs).toHaveLength(1);
    const raw = JSON.stringify(msgs[0]);
    expect(raw).not.toMatch(/joueur-un|1000|5000|Rapporté|<@/);
    expect((msgs[0]!.embeds[0] as { title: string }).title).toBe('Rapport du jour');
  });

  it('contenu complet dans un salon ouvert : UNE confirmation à l’enregistrement enregistre, autorise et active en une opération', async () => {
    const { occ, at } = slot();
    await seedFinance(at);
    const full = { channelId: PUB_CH, enabled: true, title: 'Rapport clan' };
    // Sans confirmation : refus clair, rien n'est enregistré.
    const refused = await put('finance_daily', full);
    expect(refused.status).toBe(409);
    expect(((await refused.json()) as { message: string }).message).toMatch(/confirmez l’envoi complet/);
    expect(await db().automationConfig.count({ where: { key: 'finance_daily', enabled: true } })).toBe(0);
    // Seul un administrateur principal peut confirmer.
    expect((await put('finance_daily', { ...full, authorizeFull: true }, advanced)).status).toBe(403);
    // Une seule requête, aucune désactivation préalable, aucun second administrateur, aucun code : tout est enregistré ensemble.
    expect((await put('finance_daily', { ...full, authorizeFull: true }, founder)).status).toBe(200);
    expect(await db().automationConfig.findUniqueOrThrow({ where: { key: 'finance_daily' } })).toMatchObject({
      enabled: true,
      channelId: PUB_CH,
      title: 'Rapport clan',
    });
    expect(await db().automationWaiver.findFirstOrThrow()).toMatchObject({
      status: 'ACTIVE',
      expiresAt: null,
      proposedBy: OWNER_ID,
      confirmedBy: OWNER_ID,
      channelId: PUB_CH,
    });
    await db().automationConfig.update({ where: { key: 'finance_daily' }, data: { enabledSince: new Date(occ.getTime() - DAY) } });
    await planAutomationRuns(botEnv(at));
    await processAutomationRuns(botEnv(at));
    expect(env.fake.messagesIn(PUB_CH)).toHaveLength(1);
    expect((await runs())[0]).toMatchObject({ status: 'SENT' });
    // Sans échéance : toujours valable bien plus tard.
    const later = slot(60);
    await seedFinance(later.at);
    await db().automationConfig.update({ where: { key: 'finance_daily' }, data: { enabledSince: new Date(later.occ.getTime() - DAY) } });
    await planAutomationRuns(botEnv(later.at));
    await processAutomationRuns(botEnv(later.at));
    expect(env.fake.messagesIn(PUB_CH)).toHaveLength(2);
    // Modifier le contenu sans reconfirmer : refus d'enregistrer ET, si le contenu change hors API, refus d'envoyer.
    expect((await put('finance_daily', { title: 'Autre titre' })).status).toBe(409);
    await db().automationConfig.update({ where: { key: 'finance_daily' }, data: { title: 'Titre changé hors API' } });
    const next = slot(61);
    await seedFinance(next.at);
    await db().automationConfig.update({ where: { key: 'finance_daily' }, data: { enabledSince: new Date(next.occ.getTime() - DAY) } });
    await planAutomationRuns(botEnv(next.at));
    await processAutomationRuns(botEnv(next.at));
    expect(env.fake.messagesIn(PUB_CH)).toHaveLength(2);
    expect((await runs()).at(-1)).toMatchObject({ status: 'FAILED', lastError: 'audience_not_allowed' });
    // Audit : octroi tracé avec l'identité de l'administrateur, sans le contenu.
    const audits = await db().auditLog.findMany({ where: { action: { startsWith: 'automation.waiver' } }, orderBy: { createdAt: 'asc' } });
    expect(audits.map((a) => [a.action, a.actorDiscordId])).toEqual([['automation.waiver_granted', OWNER_ID]]);
    expect(JSON.stringify(audits.map((a) => a.details))).not.toMatch(/Rapport clan/);
    expect(await db().auditLog.count({ where: { action: 'automation.config' } })).toBeGreaterThan(0);
  });

  it('une confirmation est reprise telle quelle ; mode anonymisé ou autre salon : l’autorisation devenue caduque est retirée', async () => {
    const full = { channelId: PUB_CH, enabled: true, authorizeFull: true };
    expect((await put('finance_daily', full)).status).toBe(200);
    expect((await put('finance_daily', full)).status).toBe(200); // identique : pas de doublon
    expect(await db().automationWaiver.count()).toBe(1);
    // Nouveau contenu confirmé : l'ancienne autorisation est remplacée, une seule reste ouverte.
    expect((await put('finance_daily', { ...full, title: 'Nouveau titre' })).status).toBe(200);
    expect(await db().automationWaiver.count({ where: { status: 'ACTIVE' } })).toBe(1);
    expect(await db().automationWaiver.count({ where: { status: 'REVOKED' } })).toBe(1);
    // Mode anonymisé : l'autorisation n'a plus d'objet, elle est retirée dans la même opération.
    expect((await put('finance_daily', { delivery: 'anonymous' })).status).toBe(200);
    expect(await db().automationWaiver.count({ where: { status: 'ACTIVE' } })).toBe(0);
    // Confirmation inutile (salon réservé) ou en mode anonymisé : aucune autorisation créée.
    expect((await put('finance_daily', { channelId: FIN_CH, delivery: 'full', authorizeFull: true })).status).toBe(200);
    expect((await put('finance_daily', { channelId: PUB_CH, delivery: 'anonymous', authorizeFull: true })).status).toBe(200);
    expect(await db().automationWaiver.count({ where: { status: 'ACTIVE' } })).toBe(0);
  });

  it('tout ou rien : un enregistrement refusé ne laisse aucune autorisation ; salon introuvable ou bot sans droit : refus absolu', async () => {
    expect((await put('finance_daily', { channelId: PUB_CH, enabled: true, authorizeFull: true, title: 'Salut {inconnue}' })).status).toBe(
      422,
    );
    expect((await put('finance_daily', { channelId: '840000000000009999', enabled: true, authorizeFull: true })).status).toBe(409);
    env.fake.addChannel('840000000000000003', 'sans-droits', [
      { id: env.fake.application.id, type: 1 as const, allow: '0', deny: BOT_BITS },
    ]);
    expect((await put('finance_daily', { channelId: '840000000000000003', enabled: true, authorizeFull: true })).status).toBe(409);
    expect(await db().automationWaiver.count()).toBe(0);
    expect(await db().automationConfig.count({ where: { key: 'finance_daily', enabled: true } })).toBe(0);
  });

  it('revue 10.5 : le test d’un contenu avancé exige « automation.advanced » ; deux enregistrements simultanés ne dupliquent pas la dérogation', async () => {
    const t = (body: Record<string, unknown>, who: LoginResult) =>
      handleTestAutomation(
        env.deps,
        request('/api/admin/automation/finance_daily/test', opt(who, { method: 'POST', body })),
        'finance_daily',
      );
    expect((await t({ channelId: PUB_CH, title: 'Texte libre' }, basic)).status).toBe(403);
    expect(env.fake.messagesIn(PUB_CH)).toHaveLength(0);
    expect((await t({ channelId: PUB_CH, title: 'Texte libre' }, advanced)).status).toBe(200);
    const full = { channelId: PUB_CH, enabled: true, authorizeFull: true };
    const both = await Promise.all([put('finance_daily', full, founder), put('finance_daily', full, founder2)]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect(await db().automationWaiver.count({ where: { status: 'ACTIVE' } })).toBe(1);
    expect(await db().automationWaiver.count()).toBe(1);
  });

  it('révocation à tout moment (par n’importe quel administrateur principal), tracée', async () => {
    expect((await put('finance_daily', { channelId: PUB_CH, enabled: true, authorizeFull: true })).status).toBe(200);
    const open = await db().automationWaiver.findFirstOrThrow({ where: { status: 'ACTIVE' } });
    expect((await revoke('finance_daily', open.id, advanced)).status).toBe(403);
    expect((await revoke('finance_daily', open.id, founder2)).status).toBe(200);
    expect((await revoke('finance_daily', open.id, founder2)).status).toBe(409);
    expect((await revoke('autre_inconnue', open.id, founder2)).status).toBe(404);
    expect((await revoke('members_inactivity', open.id, founder2)).status).toBe(404); // autre automatisation
    const audits = await db().auditLog.findMany({ where: { action: 'automation.waiver_revoked' } });
    expect(audits.map((x) => x.actorDiscordId)).toContain(ADMIN2);
    // Révoquée : l'envoi complet est de nouveau refusé.
    expect((await put('finance_daily', { title: 'Après révocation' })).status).toBe(409);
  });

  it('la base : une autorisation active porte son auteur et sa date ; une seule ouverte par automatisation ; plus de règle à deux personnes', async () => {
    const base = {
      automationKey: 'finance_daily',
      channelId: PUB_CH,
      delivery: 'full',
      configHash: 'x'.repeat(64),
      proposedBy: OWNER_ID,
      expiresAt: null,
    };
    await expect(db().automationWaiver.create({ data: { ...base, status: 'ACTIVE' } })).rejects.toThrow(); // auteur obligatoire
    await db().automationWaiver.create({ data: { ...base, status: 'ACTIVE', confirmedBy: OWNER_ID, confirmedAt: new Date() } });
    await expect(
      db().automationWaiver.create({ data: { ...base, status: 'ACTIVE', confirmedBy: ADMIN2, confirmedAt: new Date() } }),
    ).rejects.toThrow();
  });

  it('garde en base : une autorisation ne change ni salon ni empreinte ni auteur ; seule la révocation est permise, et elle est définitive', async () => {
    const w = await db().automationWaiver.create({
      data: {
        automationKey: 'finance_daily',
        channelId: PUB_CH,
        delivery: 'full',
        configHash: 'z'.repeat(64),
        proposedBy: OWNER_ID,
        status: 'ACTIVE',
        confirmedBy: OWNER_ID,
        confirmedAt: new Date(),
      },
    });
    const upd = (data: Record<string, unknown>) => db().automationWaiver.update({ where: { id: w.id }, data });
    await expect(upd({ channelId: FIN_CH })).rejects.toThrow();
    await expect(upd({ configHash: 'a'.repeat(64) })).rejects.toThrow();
    await expect(upd({ confirmedBy: ADMIN2 })).rejects.toThrow();
    await expect(upd({ expiresAt: future(1) })).rejects.toThrow();
    await upd({ status: 'REVOKED', revokedBy: ADMIN2, revokedAt: new Date() });
    await expect(upd({ status: 'ACTIVE' })).rejects.toThrow();
  });

  it('rôles mentionnés : l’identifiant du serveur (@everyone) et les rôles inconnus sont refusés', async () => {
    expect((await put('finance_daily', { mentionRoleIds: [GUILD_ID] })).status).toBe(422);
    expect((await put('finance_daily', { mentionRoleIds: ['720000000000009999'] })).status).toBe(422);
    expect((await put('finance_daily', { mentionRoleIds: [R_PING] })).status).toBe(200);
  });

  it('données publiques du jeu : toujours acceptées sans dérogation (10.2 inchangé)', async () => {
    expect((await put('game_news', { channelId: PUB_CH, enabled: true })).status).toBe(200);
  });

  it('RGPD : un administrateur effacé est pseudonymisé dans les dérogations', async () => {
    await db().automationWaiver.create({
      data: {
        automationKey: 'finance_daily',
        channelId: PUB_CH,
        delivery: 'full',
        configHash: 'y'.repeat(64),
        proposedBy: OWNER_ID,
        expiresAt: future(1),
      },
    });
    await db().$queryRawUnsafe(`SELECT public.robrun_privacy_anonymize('${OWNER_ID}', false)`);
    const w = await db().automationWaiver.findFirstOrThrow();
    expect(w.proposedBy).not.toBe(OWNER_ID);
    expect(w.proposedBy).toContain('Ancien membre');
  });
});

describe('10.3 — jours et plage horaire (heure de Paris)', () => {
  it('occurrenceAllowed : jours, plage simple, plage passant minuit', () => {
    const lundi9h = new Date('2026-12-07T08:00:00Z'); // lundi 09:00 Paris
    expect(occurrenceAllowed({ days: [], windowStart: null, windowEnd: null }, lundi9h)).toBe(true);
    expect(occurrenceAllowed({ days: [1], windowStart: null, windowEnd: null }, lundi9h)).toBe(true);
    expect(occurrenceAllowed({ days: [2, 3], windowStart: null, windowEnd: null }, lundi9h)).toBe(false);
    expect(occurrenceAllowed({ days: [], windowStart: '08:00', windowEnd: '10:00' }, lundi9h)).toBe(true);
    expect(occurrenceAllowed({ days: [], windowStart: '10:00', windowEnd: '12:00' }, lundi9h)).toBe(false);
    expect(occurrenceAllowed({ days: [], windowStart: '22:00', windowEnd: '10:00' }, lundi9h)).toBe(true);
    expect(occurrenceAllowed({ days: [7], windowStart: null, windowEnd: null }, new Date('2026-12-06T23:30:00Z'))).toBe(false); // lundi 00:30 Paris
    expect(occurrenceAllowed({ days: [7], windowStart: null, windowEnd: null }, new Date('2026-12-06T12:00:00Z'))).toBe(true);
  });

  it('la planification respecte jours et plage : hors réglage, aucune exécution', async () => {
    const { occ, at } = slot();
    await seedFinance(at);
    expect((await put('finance_daily', { channelId: FIN_CH, enabled: true })).status).toBe(200);
    await db().automationConfig.update({ where: { key: 'finance_daily' }, data: { enabledSince: new Date(occ.getTime() - DAY) } });
    const weekday = new Date(occ.getTime()).getUTCDay() || 7; // 21:00 Paris reste le même jour en UTC
    const other = (weekday % 7) + 1;
    expect((await put('finance_daily', { days: [other] })).status).toBe(200);
    await planAutomationRuns(botEnv(at));
    expect(await runs()).toHaveLength(0);
    expect((await put('finance_daily', { days: [weekday], windowStart: '06:00', windowEnd: '08:00' })).status).toBe(200);
    await planAutomationRuns(botEnv(at));
    expect(await runs()).toHaveLength(0);
    expect((await put('finance_daily', { days: [weekday], windowStart: '20:00', windowEnd: '22:00' })).status).toBe(200);
    await planAutomationRuns(botEnv(at));
    expect(await runs()).toHaveLength(1);
  });
});

describe('10.3 — empreinte des réglages', () => {
  it('dépend du salon, du contenu et des destinataires, pas de la fréquence', () => {
    const f = { channelId: PUB_CH, roleIds: [], mentionRoleIds: [], delivery: 'full' as const, title: null, body: null, color: null };
    const h = configHashOf('finance_daily', f);
    expect(configHashOf('finance_daily', { ...f, title: 'x' })).not.toBe(h);
    expect(configHashOf('finance_daily', { ...f, channelId: FIN_CH })).not.toBe(h);
    expect(configHashOf('finance_daily', { ...f, mentionRoleIds: [R_PING] })).not.toBe(h);
    expect(configHashOf('finance_weekly', f)).not.toBe(h);
    expect(configHashOf('finance_daily', { ...f, roleIds: [R_FIN, R_PING] })).toBe(
      configHashOf('finance_daily', { ...f, roleIds: [R_PING, R_FIN] }),
    );
  });
});
