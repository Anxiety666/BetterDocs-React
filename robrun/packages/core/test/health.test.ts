import { describe, expect, it } from 'vitest';
import { ROBRUN_VERSION, evaluateHealth, type HealthInputs } from '../src';

const now = new Date('2026-12-16T12:00:00Z');
const base = (over: Partial<HealthInputs> = {}): HealthInputs => ({
  dbLatencyMs: 12,
  connections: { used: 5, max: 100 },
  bot: {
    state: 'connected',
    reason: 'ok',
    lastHeartbeatAt: now.toISOString(),
    heartbeatAgeSeconds: 5,
    uptimeSeconds: 100,
    version: ROBRUN_VERSION,
    syncState: 'ok',
    lastSyncAt: now.toISOString(),
    lastSyncOkAt: now.toISOString(),
    lastSyncError: null,
  },
  automations: { enabled: 2, failed24h: 0, stuck: 0 },
  queues: [{ name: 'annonces', pendingLate: 0, failed: 0 }],
  providers: [{ provider: 'metaforge', failures: 0, lastError: null, retryAfterMinutes: null }],
  lastBackup: {
    lastOk: { at: new Date(now.getTime() - 3_600_000), verified: true, verifyOk: true },
    lastFailedAt: null,
    lastVerifiedAt: now,
  },
  recentErrors: [],
  commit: 'abcdef1234567',
  now,
  ...over,
});
const st = (r: ReturnType<typeof evaluateHealth>, id: string) => r.checks.find((c) => c.id === id)?.status;

describe('supervision : jugement', () => {
  it('tout va bien', () => {
    const r = evaluateHealth(base());
    expect(r.overall).toBe('ok');
    expect(r.problems).toEqual([]);
  });
  it('base injoignable = intervention, avec solution', () => {
    const r = evaluateHealth(base({ dbLatencyMs: null }));
    expect(st(r, 'database')).toBe('fail');
    expect(r.overall).toBe('fail');
    expect(r.problems[0]?.advice).toBeTruthy();
  });
  it('bot : signal expiré = fail, passerelle coupée = warn, jamais vu = inconnu', () => {
    const b = base().bot;
    expect(st(evaluateHealth(base({ bot: { ...b, state: 'unknown', reason: 'signal_expired', heartbeatAgeSeconds: 600 } })), 'bot')).toBe(
      'fail',
    );
    expect(st(evaluateHealth(base({ bot: { ...b, state: 'disconnected', reason: 'gateway_down' } })), 'bot')).toBe('warn');
    expect(st(evaluateHealth(base({ bot: { ...b, state: 'unknown', reason: 'never_seen', version: null } })), 'bot')).toBe('unknown');
  });
  it('saturation des connexions, services externes, versions différentes, sauvegarde ancienne', () => {
    expect(st(evaluateHealth(base({ connections: { used: 95, max: 100 } })), 'saturation')).toBe('fail');
    expect(
      st(evaluateHealth(base({ providers: [{ provider: 'steam', failures: 4, lastError: 'x', retryAfterMinutes: 5 }] })), 'external'),
    ).toBe('warn');
    expect(st(evaluateHealth(base({ bot: { ...base().bot, version: '0.0.1' } })), 'version')).toBe('warn');
    const old = {
      lastOk: { at: new Date(now.getTime() - 40 * 86_400_000), verified: false, verifyOk: null },
      lastFailedAt: null,
      lastVerifiedAt: null,
    };
    expect(st(evaluateHealth(base({ lastBackup: old })), 'backup')).toBe('fail');
  });
  it('un état « inconnu » seul ne rend pas le bilan mauvais', () => {
    expect(evaluateHealth(base({ providers: [] })).overall).toBe('ok');
  });
});
