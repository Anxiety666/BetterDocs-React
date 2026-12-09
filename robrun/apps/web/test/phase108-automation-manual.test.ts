import { beforeEach, describe, expect, it } from 'vitest';
import {
  classifyDiscordFailure,
  discordNonce,
  DiscordApiError,
  DiscordClient,
  fitMessageBody,
  flattenFormErrors,
  MANUAL_WINDOW_MS,
  runAutomationNow,
} from '@robrun/core';
import { handleRunAutomationNow } from '@/server/handlers/automation';
import { testPrisma } from '../../../test-support/db';
import { GUILD_ID, OWNER_ID, login, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';

/**
 * CORRECTIF 10.8 — compatibilité Discord (nonce de 25 caractères, limites de « Create Message », erreurs 50035 structurées,
 * faux Discord strict) et « Exécuter maintenant » (envoi immédiat des vraies données, sans toucher à la programmation).
 */
const PUB_CH = '840000000000000002';
const db = () => testPrisma();
let env: Env;
let founder: LoginResult;
const opt = (s: LoginResult, extra: Record<string, unknown> = {}) => ({ cookie: s.cookie!, csrf: s.csrf!, ...extra });
const actor = { discordId: OWNER_ID, username: 'fondateur' };
const runEnv = () => ({ prisma: env.deps.prisma, discord: env.deps.discord, guildId: GUILD_ID, now: () => new Date() });
const configure = (key: string, extra: Record<string, unknown> = {}) =>
  db().automationConfig.upsert({
    where: { key },
    create: { key, enabled: false, channelId: PUB_CH, delivery: 'anonymous', ...extra },
    update: { enabled: false, channelId: PUB_CH, delivery: 'anonymous', ...extra },
  });
const runNow = (key: string, s: LoginResult | null = founder, deps: Env['deps'] = env.deps) =>
  handleRunAutomationNow(
    deps,
    request(`/api/admin/automation/${key}/run`, s ? opt(s, { method: 'POST', body: {} }) : { method: 'POST', body: {} }),
    key,
  );

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  env.fake.addChannel(PUB_CH, 'general');
  founder = await login(env, OWNER_ID);
});

describe('10.8 — nonce et limites de Discord', () => {
  it('nonce : ≤ 25 caractères conservé tel quel, plus long réduit de façon déterministe (anciens nonces de 32 caractères)', () => {
    const short = 'a'.repeat(24);
    expect(discordNonce(short)).toBe(short);
    const old = 'f'.repeat(32);
    expect(discordNonce(old)).toHaveLength(24);
    expect(discordNonce(old)).toBe(discordNonce(old));
    expect(discordNonce(old)).not.toBe(discordNonce('e'.repeat(32)));
  });

  it('le faux Discord refuse comme Discord : nonce de 32 caractères = 400 / 50035 avec le chemin du champ', async () => {
    const res = await env.fake.fetch(`${env.deps.config.discordApiBase}/channels/${PUB_CH}/messages`, {
      method: 'POST',
      headers: { authorization: `Bot ${env.deps.config.botToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ content: 'x', nonce: 'a'.repeat(32), enforce_nonce: true }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { code: number; errors: unknown };
    expect(body.code).toBe(50035);
    expect(flattenFormErrors(body.errors)).toEqual(['nonce : Must be 25 or fewer in length.']);
  });

  it('un ancien nonce de 32 caractères est accepté par le client partagé, et le doublon reste refusé (même message)', async () => {
    const old = '0123456789abcdef0123456789abcdef';
    const body = { content: 'x', embeds: [], allowed_mentions: { parse: [] as [], roles: [] } };
    const a = await env.deps.discord.createMessage(PUB_CH, body, old);
    const b = await env.deps.discord.createMessage(PUB_CH, body, old);
    expect(b.id).toBe(a.id);
    expect(env.fake.messagesIn(PUB_CH)).toHaveLength(1);
  });

  it('message hors limites : borné avant l’envoi (contenu, embeds, champs, total, mentions), jamais de 50035', async () => {
    const fields = Array.from({ length: 30 }, (_, i) => ({ name: 'n'.repeat(300), value: `${i}`.repeat(1500) }));
    const embeds = Array.from({ length: 12 }, () => ({
      title: 't'.repeat(300),
      description: 'd'.repeat(5000),
      fields,
      footer: { text: 'f'.repeat(3000) },
    }));
    const body = {
      content: 'c'.repeat(2500),
      embeds,
      allowed_mentions: { parse: [] as [], roles: Array.from({ length: 120 }, () => '820000000000000001') },
    };
    const fitted = fitMessageBody(body);
    expect(fitted.content).toHaveLength(2000);
    expect(fitted.embeds.length).toBeGreaterThanOrEqual(1); // total de 6000 caractères : les derniers embeds sont abandonnés
    expect(fitMessageBody({ ...body, embeds: Array.from({ length: 12 }, () => ({ title: 'a' })) }).embeds).toHaveLength(10);
    expect(fitted.allowed_mentions.roles).toHaveLength(100);
    const created = await env.deps.discord.createMessage(PUB_CH, body, 'b'.repeat(24));
    expect(created.id).toMatch(/^\d{17,20}$/);
  });

  it('erreur 50035 : champs refusés récupérés et affichés, sans contenu de message ni secret', async () => {
    const client = new DiscordClient({
      apiBase: env.deps.config.discordApiBase,
      botToken: env.deps.config.botToken,
      sleep: () => Promise.resolve(),
      maxRetries: 0,
      fetch: () =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              code: 50035,
              message: 'Invalid Form Body',
              errors: {
                embeds: {
                  0: {
                    fields: { 2: { value: { _errors: [{ code: 'BASE_TYPE_MAX_LENGTH', message: 'Must be 1024 or fewer in length.' }] } } },
                  },
                },
              },
            }),
            {
              status: 400,
              headers: { 'content-type': 'application/json' },
            },
          ),
        ),
    });
    const err = await client
      .createMessage(PUB_CH, { embeds: [], allowed_mentions: { parse: [], roles: [] } }, 'n')
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DiscordApiError);
    const failure = classifyDiscordFailure(err, 'publish')!;
    expect(failure.code).toBe('rejected');
    expect(failure.detail).toMatch(/HTTP 400, code Discord 50035 \(corps de requête invalide\)/);
    expect(failure.detail).toContain('embeds.0.fields.2.value : Must be 1024 or fewer in length.');
    expect(failure.log.apiDetails).toContain('embeds.0.fields.2.value');
    expect(JSON.stringify(failure)).not.toContain(env.deps.config.botToken);
  });
});

describe('10.8 — Exécuter maintenant', () => {
  it('envoie le VRAI message tout de suite, même programmation désactivée ; historique et audit ; programmation intacte', async () => {
    await configure('staff_report', { enabled: false });
    const before = await db().automationRun.count({ where: { kind: 'SCHEDULED' } });
    const res = await runNow('staff_report');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, outcome: 'sent' });
    const msgs = env.fake.messagesIn(PUB_CH);
    expect(msgs).toHaveLength(1);
    // Salon public : mode anonymisé enregistré = message sans donnée ; le message complet est testé plus bas (salon réservé).
    expect(JSON.stringify(msgs[0]!.embeds)).toContain('Rapport périodique de l’état-major');
    const run = await db().automationRun.findFirstOrThrow({ where: { kind: 'MANUAL' } });
    expect(run).toMatchObject({ status: 'SENT', automationKey: 'staff_report' });
    expect(run.nonce).toHaveLength(24);
    expect(run.messageId).toBe(msgs[0]!.id);
    expect(run.runKey).toMatch(/^manual:staff_report:\d+$/);
    // Programmation : ni exécution planifiée créée, ni activation, ni date modifiée.
    expect(await db().automationRun.count({ where: { kind: 'SCHEDULED' } })).toBe(before);
    expect(await db().automationConfig.findUniqueOrThrow({ where: { key: 'staff_report' } })).toMatchObject({
      enabled: false,
      enabledSince: null,
    });
    const audits = await db().auditLog.findMany({ where: { action: 'automation.run_manual' } });
    expect(audits.map((a) => [a.actorDiscordId, a.targetId])).toEqual([[OWNER_ID, 'staff_report']]);
  });

  it('salon réservé + message complet : les vraies données (effectifs réels) sont envoyées', async () => {
    const R_STAFF = '720000000000000097';
    const VIEW = 1n << 10n;
    env.fake.addRole(R_STAFF, 'Rôle 97', 20);
    await db().discordRole.create({ data: { id: R_STAFF, name: 'Rôle 97', position: 20 } });
    await db().rolePermission.createMany({
      data: ['members.details.view', 'bot.status.view'].map((permission) => ({ roleId: R_STAFF, permission })),
    });
    const STAFF_CH = '840000000000000003';
    env.fake.addChannel(STAFF_CH, 'etat-major', [
      { id: GUILD_ID, type: 0, allow: '0', deny: String(VIEW) },
      { id: R_STAFF, type: 0, allow: String(VIEW), deny: '0' },
      { id: env.fake.application.id, type: 1, allow: String(VIEW | (1n << 11n) | (1n << 14n)), deny: '0' },
    ]);
    await configure('staff_report', { channelId: STAFF_CH, delivery: 'full', roleIds: [R_STAFF] });
    const res = await runNow('staff_report');
    expect(await res.json()).toMatchObject({ ok: true, outcome: 'sent' });
    const text = JSON.stringify(env.fake.messagesIn(STAFF_CH)[0]!.embeds);
    expect(text).toContain('Effectif');
    expect(text).toContain('Rapport hebdomadaire de l’état-major');
  });

  it('double clic : une seule exécution et un seul message ; la seconde demande reçoit 409', async () => {
    await configure('staff_report');
    const [a, b] = await Promise.all([runNow('staff_report'), runNow('staff_report')]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(env.fake.messagesIn(PUB_CH)).toHaveLength(1);
    expect(await db().automationRun.count({ where: { kind: 'MANUAL' } })).toBe(1);
    const again = await runNow('staff_report');
    expect(again.status).toBe(409);
    expect(((await again.json()) as { erreur: string }).erreur).toBe('execution_en_cours');
    expect(MANUAL_WINDOW_MS).toBe(30_000);
  });

  it('événement réel requis : « Rien à signaler », rien n’est inventé ni envoyé', async () => {
    await configure('tech_bot');
    const res = await runNow('tech_bot');
    expect(res.status).toBe(200);
    const json = (await res.json()) as { outcome: string; message: string };
    expect(json.outcome).toBe('nothing');
    expect(json.message).toMatch(/Rien à signaler/);
    expect(env.fake.messagesIn(PUB_CH)).toHaveLength(0);
    expect(await db().automationRun.findFirstOrThrow({ where: { kind: 'MANUAL' } })).toMatchObject({
      status: 'SKIPPED',
      lastError: 'nothing_to_report',
    });
  });

  it('confidentialité inchangée : message complet de données sensibles vers un salon non réservé = refusé, rien envoyé', async () => {
    await configure('finance_daily', { delivery: 'full' });
    const res = await runNow('finance_daily');
    expect(res.status).toBe(409);
    expect(((await res.json()) as { message: string }).message).toMatch(/Salon visible par des membres non autorisés/);
    expect(env.fake.messagesIn(PUB_CH)).toHaveLength(0);
    expect(await db().automationRun.findFirstOrThrow({ where: { kind: 'MANUAL' } })).toMatchObject({
      status: 'FAILED',
      lastError: 'audience_not_allowed',
    });
  });

  it('salon supprimé ou introuvable : refus clair, rien n’est envoyé', async () => {
    await configure('staff_report', { channelId: '840000000000009999' });
    const res = await runNow('staff_report');
    expect(res.status).toBe(409);
    const run = await db().automationRun.findFirstOrThrow({ where: { kind: 'MANUAL' } });
    expect(run.status).toBe('FAILED');
    expect(run.lastError).toBe('channel_not_found');
  });

  it('salon non choisi = 409 ; automatisation inconnue = 404 ; limite de messages par heure respectée (429)', async () => {
    expect((await runNow('staff_report')).status).toBe(409);
    expect((await runNow('inconnue')).status).toBe(404);
    await configure('staff_report');
    for (let i = 0; i < 10; i++) {
      const run = await db().automationRun.create({
        data: {
          automationKey: 'tech_sync',
          runKey: `spam:${i}`,
          kind: 'SCHEDULED',
          scheduledFor: new Date(),
          status: 'PENDING',
          nonce: `spamnonce${i}`.padEnd(24, 'x'),
        },
      });
      await db().automationRun.update({
        where: { id: run.id },
        data: { status: 'SENT', sentAt: new Date(), messageId: '700000000000000001', summary: { channelId: PUB_CH } },
      });
    }
    const res = await runNow('staff_report');
    expect(res.status).toBe(429);
    expect(env.fake.messagesIn(PUB_CH)).toHaveLength(0);
  });

  it('401 sans session, 403 sans droit de gestion, CSRF obligatoire', async () => {
    await configure('staff_report');
    expect((await runNow('staff_report', null)).status).toBe(401);
    const R_NONE = '720000000000000098';
    env.fake.addRole(R_NONE, 'Rôle 98', 20);
    await db().discordRole.create({ data: { id: R_NONE, name: 'Rôle 98', position: 20 } });
    await db().rolePermission.create({ data: { roleId: R_NONE, permission: 'automation.view' } });
    const viewer = (await member(env, 'lecteur', [R_NONE])).session;
    expect((await runNow('staff_report', viewer)).status).toBe(403);
    const noCsrf = await handleRunAutomationNow(
      env.deps,
      request('/api/admin/automation/staff_report/run', { cookie: founder.cookie!, method: 'POST', body: {} }),
      'staff_report',
    );
    expect(noCsrf.status).toBe(403);
    expect(env.fake.messagesIn(PUB_CH)).toHaveLength(0);
  });

  it('exécution directe du service : résultat structuré (sent) puis fenêtre anti-doublon', async () => {
    await configure('staff_report');
    const r = await runAutomationNow(runEnv(), actor, 'staff_report');
    expect(r).toMatchObject({ ok: true, outcome: 'sent' });
    expect(await runAutomationNow(runEnv(), actor, 'staff_report')).toMatchObject({ ok: false, code: 'already_running' });
  });

  it('deux exécutions manuelles simultanées : un seul envoi (verrou), l’autre reçoit already_running', async () => {
    await configure('staff_report');
    const results = await Promise.all([
      runAutomationNow(runEnv(), actor, 'staff_report'),
      runAutomationNow(runEnv(), actor, 'staff_report'),
      runAutomationNow(runEnv(), actor, 'staff_report'),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.code === 'already_running')).toHaveLength(2);
    expect(env.fake.messagesIn(PUB_CH)).toHaveLength(1);
  });
});
