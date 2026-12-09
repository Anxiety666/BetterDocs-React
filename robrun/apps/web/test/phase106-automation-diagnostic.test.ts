import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AUTOMATIONS,
  classifyDiscordFailure,
  DiscordApiError,
  DiscordClient,
  DiscordUnavailableError,
  processAutomationRuns,
  sendAutomationTest,
  type AutomationEnv,
} from '@robrun/core';
import { handleAutomationDiagnostic, handleTestAutomation } from '@/server/handlers/automation';
import { botPrisma, testPrisma } from '../../../test-support/db';
import { GUILD_ID, OWNER_ID, login, request, setup, type Env, type LoginResult } from './helpers';
import { member } from './phase2-helpers';

/**
 * CORRECTIF 10.6 — diagnostic des erreurs « 404 » des automatisations. Faux Discord + PostgreSQL réel.
 * Un 404 doit toujours dire QUI l'a renvoyé (Discord ou le site), POUR QUEL appel et avec QUEL code : jamais un simple « 404 ».
 */
const PUB_CH = '840000000000000002';
const db = () => testPrisma();
let env: Env;
let founder: LoginResult;
const opt = (s: LoginResult, extra: Record<string, unknown> = {}) => ({ cookie: s.cookie!, csrf: s.csrf!, ...extra });

/** Client Discord dont la PUBLICATION d'un message échoue avec la réponse donnée ; tout le reste passe par le faux Discord. */
function failingPublish(status: number, body: unknown, rawText?: string): DiscordClient {
  return new DiscordClient({
    apiBase: env.deps.config.discordApiBase,
    botToken: env.deps.config.botToken,
    sleep: () => Promise.resolve(),
    maxRetries: 0,
    fetch: (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if ((init?.method ?? 'GET') === 'POST' && /\/channels\/\d+\/messages$/.test(url)) {
        return Promise.resolve(
          new Response(rawText ?? JSON.stringify(body), {
            status,
            headers: { 'content-type': rawText === undefined ? 'application/json' : 'text/html' },
          }),
        );
      }
      return env.fake.fetch(input, init);
    },
  });
}
const spyLogger = () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() });
const testRoute = (deps: Env['deps'], key = 'staff_report') =>
  handleTestAutomation(
    deps,
    request(`/api/admin/automation/${key}/test`, opt(founder, { method: 'POST', body: { channelId: PUB_CH, delivery: 'anonymous' } })),
    key,
  );

beforeEach(async () => {
  env = await setup({ ADMIN_DISCORD_USER_IDS: OWNER_ID });
  env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [] });
  env.fake.addChannel(PUB_CH, 'general');
  founder = await login(env, OWNER_ID);
});

describe('10.6 — classification des erreurs Discord', () => {
  it('404 : le code Discord dit si le salon, le serveur ou autre chose est introuvable ; un 404 sans code ne vient pas de Discord', () => {
    const e = (status: number, code: number | undefined, msg = 'x') => new DiscordApiError(status, code, msg, 'POST /channels/1/messages');
    expect(classifyDiscordFailure(e(404, 10003, 'Unknown Channel'), 'publish')).toMatchObject({ code: 'channel_not_found' });
    expect(classifyDiscordFailure(e(404, 10004, 'Unknown Guild'), 'context')).toMatchObject({ code: 'guild_not_found' });
    expect(classifyDiscordFailure(e(404, 10008), 'publish')).toMatchObject({ code: 'discord_not_found' });
    const html = classifyDiscordFailure(e(404, undefined, 'Erreur Discord 404'), 'publish')!;
    expect(html.code).toBe('discord_not_found');
    expect(html.detail).toMatch(/SANS code Discord/);
    expect(classifyDiscordFailure(e(403, 50001), 'publish')).toMatchObject({ code: 'missing_permissions' });
    expect(classifyDiscordFailure(e(400, 50035), 'publish')).toMatchObject({ code: 'rejected' });
    expect(classifyDiscordFailure(new DiscordUnavailableError('délai'), 'context')).toMatchObject({ code: 'discord_unavailable' });
    expect(classifyDiscordFailure(new Error('autre'), 'publish')).toBeNull();
    // Texte venu de Discord : contrôles et marques bidirectionnelles neutralisés.
    const evil = classifyDiscordFailure(e(404, 10003, 'a‮b\u0085c\nd'), 'publish')!;
    expect(evil.detail).not.toMatch(/[‪-‮\u0085\n]/);
  });
});

describe('10.6 — envoi de test : cause précise, journal sans secret', () => {
  it('404 « salon inconnu » : appel, statut, code et texte sont affichés, tracés dans l’historique et le journal', async () => {
    const logger = spyLogger();
    const deps = { ...env.deps, discord: failingPublish(404, { code: 10003, message: 'Unknown Channel' }), logger };
    const res = await testRoute(deps);
    expect(res.status).toBe(409);
    const { message } = (await res.json()) as { message: string };
    expect(message).toMatch(/Salon introuvable/);
    expect(message).toContain(`POST /channels/${PUB_CH}/messages`);
    expect(message).toMatch(/HTTP 404, code Discord 10003 \(salon inconnu\), « Unknown Channel »/);
    expect(message).toMatch(/publication du message/);
    const run = await db().automationRun.findFirstOrThrow({ where: { kind: 'TEST' } });
    expect(run).toMatchObject({ status: 'FAILED', lastError: 'channel_not_found' });
    expect(JSON.stringify(run.summary)).toContain('HTTP 404');
    expect(logger.warn).toHaveBeenCalledWith(
      'Test d’automatisation : refus de Discord',
      expect.objectContaining({ automation: 'staff_report', channelId: PUB_CH, status: 404, apiError: 10003, step: 'publish' }),
    );
    // Aucun secret dans le journal ni dans le message affiché.
    const logged = JSON.stringify(logger.warn.mock.calls);
    expect(logged).not.toContain(env.deps.config.botToken);
    expect(message).not.toContain(env.deps.config.botToken);
  });

  it('404 sans code Discord (adresse d’API ou proxy) : signalé comme ne venant pas de Discord', async () => {
    const res = await testRoute({ ...env.deps, discord: failingPublish(404, null, '<html>404 Not Found</html>') });
    const { message } = (await res.json()) as { message: string };
    expect(message).toMatch(/404/);
    expect(message).toMatch(/SANS code Discord/);
    expect(message).toMatch(/DISCORD_API_BASE_URL/);
    expect(message).not.toContain('<html>');
  });

  it('404 « serveur inconnu » (10004) : message dédié ; 403 : droits du bot ; autres refus : « refusé »', async () => {
    const a = await testRoute({ ...env.deps, discord: failingPublish(404, { code: 10004, message: 'Unknown Guild' }) });
    expect(((await a.json()) as { message: string }).message).toMatch(/Serveur Discord introuvable/);
    const b = await testRoute({ ...env.deps, discord: failingPublish(403, { code: 50013, message: 'Missing Permissions' }) });
    expect(((await b.json()) as { message: string }).message).toMatch(/droits nécessaires.*HTTP 403, code Discord 50013/);
    const c = await testRoute({ ...env.deps, discord: failingPublish(400, { code: 50035, message: 'Invalid Form Body' }) });
    expect(((await c.json()) as { message: string }).message).toMatch(/refusé par Discord.*HTTP 400/);
  });

  it('la réponse du site (hors Discord) reste distincte : route inconnue = 404 JSON du site, jamais confondue avec Discord', async () => {
    const res = await handleTestAutomation(
      env.deps,
      request('/api/admin/automation/inconnue/test', opt(founder, { method: 'POST', body: {} })),
      'inconnue',
    );
    expect(res.status).toBe(404);
    expect(((await res.json()) as { message: string }).message).toBe('Automatisation introuvable.');
  });
});

describe('10.6 — envoi planifié (bot) : même précision', () => {
  it('404 à la publication : l’exécution échoue avec le détail, un avertissement structuré est journalisé', async () => {
    await db().automationConfig.upsert({
      where: { key: 'staff_report' },
      create: { key: 'staff_report', enabled: true, enabledSince: new Date(0), channelId: PUB_CH, delivery: 'anonymous' },
      update: { enabled: true, enabledSince: new Date(0), channelId: PUB_CH, delivery: 'anonymous' },
    });
    const run = await db().automationRun.create({
      data: {
        automationKey: 'staff_report',
        runKey: 'diag106:1',
        kind: 'SCHEDULED',
        scheduledFor: new Date(),
        status: 'PENDING',
        nonce: 'a'.repeat(32),
        nextAttemptAt: new Date(0),
      },
    });
    const logger = spyLogger();
    const botEnv: AutomationEnv = {
      prisma: botPrisma(),
      discord: failingPublish(404, { code: 10003, message: 'Unknown Channel' }),
      guildId: GUILD_ID,
      now: () => new Date(),
      logger,
    };
    await processAutomationRuns(botEnv);
    const after = await db().automationRun.findUniqueOrThrow({ where: { id: run.id } });
    expect(after).toMatchObject({ status: 'FAILED', lastError: 'channel_not_found' });
    expect(JSON.stringify(after.summary)).toMatch(/POST \/channels\/\d+\/messages → HTTP 404, code Discord 10003/);
    expect(logger.warn).toHaveBeenCalledWith(
      'Automatisation : refus de Discord',
      expect.objectContaining({ automation: 'staff_report', status: 404, apiError: 10003, step: 'publish' }),
    );
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain(env.deps.config.botToken);
  });
});

describe('10.6 — TOUTES les automatisations suivent le même chemin et aboutissent', () => {
  it('test d’envoi anonymisé accepté pour chacune des automatisations du catalogue', async () => {
    const e = { prisma: env.deps.prisma, discord: env.deps.discord, guildId: GUILD_ID, now: () => new Date() };
    const outcomes: Record<string, unknown> = {};
    for (const def of AUTOMATIONS) {
      outcomes[def.key] = await sendAutomationTest(e, { discordId: OWNER_ID, username: 'fondateur' }, def.key, {
        channelId: PUB_CH,
        delivery: 'anonymous',
      });
    }
    expect(Object.entries(outcomes).filter(([, r]) => (r as { ok: boolean }).ok !== true)).toEqual([]);
    expect(AUTOMATIONS.length).toBeGreaterThanOrEqual(25);
    expect(env.fake.messagesIn(PUB_CH)).toHaveLength(AUTOMATIONS.length);
  });
});

describe('10.6 — diagnostic Discord en lecture seule', () => {
  const diag = (deps: Env['deps'], s: LoginResult | null = founder) =>
    handleAutomationDiagnostic(deps, request('/api/admin/automation/diagnostic', s ? opt(s) : {}));

  it('vérifie jeton, serveur, rôles, salons ; chaque automatisation : acceptée, ou refusée avec la raison', async () => {
    await db().automationConfig.createMany({
      data: [
        { key: 'staff_report', enabled: false, channelId: PUB_CH, delivery: 'anonymous' },
        { key: 'recruits_followup', enabled: false, channelId: '840000000000009999', delivery: 'anonymous' },
      ],
    });
    const before = env.fake.calls.length;
    const res = await diag(env.deps);
    expect(res.status).toBe(200);
    const d = (await res.json()) as {
      guildId: string;
      steps: { id: string; ok: boolean }[];
      automations: { key: string; status: string; detail: string }[];
    };
    expect(d.guildId).toBe(GUILD_ID);
    expect(d.steps.every((s) => s.ok)).toBe(true);
    expect(d.automations).toHaveLength(AUTOMATIONS.length);
    // Salon public + mode anonymisé : envoi accepté, signalé « à surveiller » (jamais une erreur).
    expect(d.automations.find((a) => a.key === 'staff_report')!.status).toMatch(/^(ok|warning)$/);
    const missing = d.automations.find((a) => a.key === 'recruits_followup')!;
    expect(missing.status).toBe('error');
    expect(missing.detail).toMatch(/840000000000009999.*n’existe pas dans le serveur.*404/);
    expect(d.automations.find((a) => a.key === 'finance_daily')).toMatchObject({ status: 'idle' });
    // Lecture seule : aucun message envoyé, aucune écriture Discord.
    expect(env.fake.calls.slice(before).every((c) => c.method === 'GET')).toBe(true);
    expect(JSON.stringify(d)).not.toContain(env.deps.config.botToken);
  });

  it('mauvais identifiant de serveur : l’étape fautive est nommée, avec la cause Discord', async () => {
    const deps = { ...env.deps, config: { ...env.deps.config, guildId: '111111111111111999' } };
    const d = (await (await diag(deps)).json()) as { steps: { id: string; ok: boolean; detail: string }[] };
    const failed = d.steps.filter((s) => !s.ok);
    expect(failed.length).toBeGreaterThan(0);
    expect(failed.map((s) => s.detail).join(' ')).toMatch(/DISCORD_GUILD_ID|HTTP 404|HTTP 403/);
  });

  it('401 sans session, 403 sans droit sur l’automatisation', async () => {
    expect((await diag(env.deps, null)).status).toBe(401);
    const R_NONE = '720000000000000099';
    env.fake.addRole(R_NONE, 'Rôle 99', 20);
    await db().discordRole.create({ data: { id: R_NONE, name: 'Rôle 99', position: 20 } });
    await db().rolePermission.create({ data: { roleId: R_NONE, permission: 'dashboard.view' } });
    const nobody = (await member(env, 'sans-droit', [R_NONE])).session;
    expect((await diag(env.deps, nobody)).status).toBe(403);
  });
});
