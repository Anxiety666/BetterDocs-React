import { describe, expect, it } from 'vitest';
import { readinessOf, type ReadinessInput } from '../src/lib/automation-readiness';

const base: ReadinessInput = {
  enabled: false,
  channelId: 'c1',
  channelUsable: true,
  rolesRequired: false,
  roleCount: 0,
  lastError: null,
  hasRun: false,
  customized: false,
};

describe('phase 12.8 — état de préparation des automatisations', () => {
  it('distingue les cinq états', () => {
    expect(readinessOf({ ...base, lastError: { label: 'Salon introuvable' } }).state).toBe('error');
    expect(readinessOf({ ...base, channelId: null }).state).toBe('incomplete');
    expect(readinessOf({ ...base, rolesRequired: true }).state).toBe('incomplete');
    expect(readinessOf({ ...base, channelUsable: false }).state).toBe('incomplete');
    expect(readinessOf(base).state).toBe('ready');
    expect(readinessOf({ ...base, hasRun: true }).state).toBe('paused');
    expect(readinessOf({ ...base, customized: true }).state).toBe('paused');
    expect(readinessOf({ ...base, enabled: true }).state).toBe('active');
  });
  it('l’erreur prime et la configuration incomplète explique quoi faire', () => {
    expect(readinessOf({ ...base, enabled: true, channelId: null, lastError: { label: 'x' } }).state).toBe('error');
    expect(readinessOf({ ...base, channelId: null }).hint).toMatch(/salon/);
  });
  it('une automatisation prête n’est jamais présentée comme activée', () => {
    expect(readinessOf(base).label).not.toMatch(/Active/);
  });
});
