import { beforeEach, describe, expect, it } from 'vitest';
import { recordHeartbeat } from '@robrun/core';
import { handleAdminHealth } from '@/server/handlers/admin-health';
import { ROLE_ADMIN, ROLE_MEMBER } from './helpers';
import { R, json, member, request, setupPhase2, type Env, type LoginResult } from './phase2-helpers';

let env: Env;
beforeEach(async () => {
  env = await setupPhase2();
});

interface HealthJson {
  overall: string;
  checks: { id: string; status: string; summary: string; advice?: string }[];
  problems: { id: string }[];
  recentErrors: { source: string; message: string }[];
  backup: { lastOkAt: string | null };
}
const health = (s: LoginResult | null) => handleAdminHealth(env.deps, request('/api/admin/health', { cookie: s?.cookie ?? undefined }));

describe('centre de supervision', () => {
  it('exige admin.access + bot.status.view (401 / 403 / 200)', async () => {
    const ok = await member(env, 'surveillant', [ROLE_ADMIN, R.BOT]);
    const no = await member(env, 'curieux', [ROLE_ADMIN, ROLE_MEMBER]);
    expect((await health(null)).status).toBe(401);
    expect((await health(no.session)).status).toBe(403);
    expect((await health(ok.session)).status).toBe(200);
  });

  it('chaque problème a une explication et une solution ; aucune sauvegarde ni bot = à traiter, sans secret', async () => {
    const s = await member(env, 'surveillant', [ROLE_ADMIN, R.BOT]);
    const body = await json<HealthJson>(await health(s.session));
    const bot = body.checks.find((c) => c.id === 'bot');
    const backup = body.checks.find((c) => c.id === 'backup');
    expect(bot?.status).toBe('unknown');
    expect(backup?.status).toBe('warn');
    expect(backup?.advice).toMatch(/sauvegarde/i);
    expect(body.problems.map((p) => p.id)).toContain('backup');
    for (const p of body.problems) expect(body.checks.find((c) => c.id === p.id)?.advice).toBeTruthy();
    expect(JSON.stringify(body)).not.toMatch(/postgres(ql)?:\/\/|token|secret/i);
  });

  it('bot connecté + sauvegarde récente vérifiée : tout est normal ; une sauvegarde échouée plus récente = intervention', async () => {
    const s = await member(env, 'surveillant', [ROLE_ADMIN, R.BOT]);
    await recordHeartbeat(env.deps.prisma, { version: '0.2.0', startedAt: new Date(Date.now() - 3_600_000), gatewayConnected: true });
    await env.deps.prisma.backupRecord.create({
      data: {
        kind: 'MANUAL',
        status: 'OK',
        startedAt: new Date(Date.now() - 3_600_000),
        finishedAt: new Date(Date.now() - 3_000_000),
        encrypted: true,
        verifiedAt: new Date(),
        verifyOk: true,
      },
    });
    let body = await json<HealthJson>(await health(s.session));
    expect(body.checks.find((c) => c.id === 'bot')?.status).toBe('ok');
    expect(body.checks.find((c) => c.id === 'backup')?.status).toBe('ok');
    expect(body.backup.lastOkAt).toBeTruthy();
    await env.deps.prisma.backupRecord.create({
      data: {
        kind: 'MANUAL',
        status: 'FAILED',
        startedAt: new Date(),
        encrypted: true,
        error: 'échec postgresql://u:***@h/db',
      },
    });
    body = await json<HealthJson>(await health(s.session));
    expect(body.checks.find((c) => c.id === 'backup')?.status).toBe('fail');
    expect(body.overall).toBe('fail');
  });

  it('tâches en retard et échecs d’automatisation signalés avec la solution', async () => {
    const s = await member(env, 'surveillant', [ROLE_ADMIN, R.BOT]);
    const old = new Date(Date.now() - 3_600_000);
    await env.deps.prisma.automationRun.create({
      data: { automationKey: 'x', runKey: 'k1', scheduledFor: old, status: 'PENDING', nonce: 'n1', nextAttemptAt: old },
    });
    await env.deps.prisma.automationRun.create({
      data: {
        automationKey: 'x',
        runKey: 'k2',
        scheduledFor: old,
        status: 'FAILED',
        nonce: 'n2',
        lastError: 'discord_403',
        nextAttemptAt: old,
      },
    });
    const body = await json<HealthJson>(await health(s.session));
    const a = body.checks.find((c) => c.id === 'automations');
    expect(a?.status).toBe('fail');
    expect(a?.advice).toMatch(/bot/i);
    expect(body.recentErrors.some((e) => e.source.includes('Automatisation'))).toBe(true);
  });
});
