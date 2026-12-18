import { describe, expect, it } from 'vitest';
import { siteNow, testClockInstant } from '../src';

describe('horloge de test contrôlée', () => {
  it('fixe « maintenant » hors production', () => {
    const env = { NODE_ENV: 'development', ROBRUN_TEST_CLOCK: '2026-12-14T12:00:00Z' };
    expect(testClockInstant(env)?.toISOString()).toBe('2026-12-14T12:00:00.000Z');
    expect(siteNow(env).toISOString()).toBe('2026-12-14T12:00:00.000Z');
  });
  it('est ignorée en production (jamais de date truquée sur des données réelles)', () => {
    const env = { NODE_ENV: 'production', ROBRUN_TEST_CLOCK: '2026-12-14T12:00:00Z' };
    expect(testClockInstant(env)).toBeNull();
    expect(Math.abs(siteNow(env).getTime() - Date.now())).toBeLessThan(2000);
  });
  it('ignore une valeur invalide ou absente', () => {
    expect(testClockInstant({ NODE_ENV: 'test', ROBRUN_TEST_CLOCK: 'pas-une-date' })).toBeNull();
    expect(testClockInstant({ NODE_ENV: 'test' })).toBeNull();
  });
});
