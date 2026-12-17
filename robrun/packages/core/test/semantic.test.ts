import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SemanticUnavailable, createManagedEncoder, semanticConfigFromEnv, type RawEncoder, type SemanticConfig } from '../src';

const cfg = (over: Partial<SemanticConfig> = {}): SemanticConfig => ({ ...semanticConfigFromEnv({ ASSISTANT_SEMANTIC: 'on' }), ...over });
function fakeRaw(delay = 0, onEncode?: () => void): { loader: () => Promise<RawEncoder>; closed: () => number; loads: () => number } {
  let closed = 0;
  let loads = 0;
  return {
    loader: () => {
      loads++;
      return Promise.resolve({
        encode: async (texts) => {
          onEncode?.();
          if (delay) await new Promise((r) => setTimeout(r, delay));
          return texts.map(() => Array.from({ length: 384 }, () => 0.01));
        },
        close: () => {
          closed++;
          return Promise.resolve();
        },
      });
    },
    closed: () => closed,
    loads: () => loads,
  };
}

describe('configuration du moteur sémantique', () => {
  it('désactivé par défaut en production, en test ; activé en développement ; forçable', () => {
    expect(semanticConfigFromEnv({ NODE_ENV: 'production' }).enabled).toBe(false);
    expect(semanticConfigFromEnv({ NODE_ENV: 'test' }).enabled).toBe(false);
    expect(semanticConfigFromEnv({ NODE_ENV: 'development' }).enabled).toBe(true);
    expect(semanticConfigFromEnv({ NODE_ENV: 'production', ASSISTANT_SEMANTIC: 'on' }).enabled).toBe(true);
    expect(semanticConfigFromEnv({ NODE_ENV: 'development', ASSISTANT_SEMANTIC: 'off' }).enabled).toBe(false);
  });
  it('valeurs invalides ou hors bornes : valeurs par défaut', () => {
    const c = semanticConfigFromEnv({
      ASSISTANT_SEMANTIC_IDLE_SECONDS: '-4',
      ASSISTANT_SEMANTIC_MAX_CONCURRENT: 'x',
      ASSISTANT_SEMANTIC_MEMORY_CEILING_MB: '50',
    });
    expect(c.idleSeconds).toBe(120);
    expect(c.maxConcurrent).toBe(2);
    expect(c.memoryCeilingMb).toBe(900);
  });
});

describe('moteur sémantique géré', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('désactivé : refuse sans rien charger', async () => {
    const f = fakeRaw();
    const e = createManagedEncoder(cfg({ enabled: false }), { loader: f.loader });
    await expect(e.encode(['x'], 'query')).rejects.toMatchObject({ reason: 'disabled' });
    expect(f.loads()).toBe(0);
    expect(e.stats().state).toBe('disabled');
  });

  it('charge à la demande, met en cache les questions, décharge après inactivité et recharge ensuite', async () => {
    const f = fakeRaw();
    const e = createManagedEncoder(cfg({ idleSeconds: 30 }), { loader: f.loader });
    expect(e.stats().state).toBe('unloaded');
    await e.encode(['Comment vendre ?'], 'query');
    await e.encode(['  comment   VENDRE ? '], 'query');
    expect(f.loads()).toBe(1);
    expect(e.stats().cacheHits).toBe(1);
    expect(e.stats().state).toBe('loaded');
    await vi.advanceTimersByTimeAsync(31_000);
    expect(f.closed()).toBe(1);
    expect(e.stats().state).toBe('unloaded');
    await e.encode(['autre question'], 'query');
    expect(f.loads()).toBe(2);
    await e.shutdown();
  });

  it('refuse de charger si la mémoire totale dépasse le plafond (repli lexical côté appelant)', async () => {
    const f = fakeRaw();
    const e = createManagedEncoder(cfg({ memoryCeilingMb: 400 }), { loader: f.loader, rssMb: () => 650 });
    await expect(e.encode(['x'], 'query')).rejects.toMatchObject({ reason: 'memory' });
    expect(f.loads()).toBe(0);
    expect(e.stats().rejectedMemory).toBe(1);
  });

  it('limite les requêtes simultanées : file bornée puis refus « occupé »', async () => {
    const f = fakeRaw(100);
    const e = createManagedEncoder(cfg({ maxConcurrent: 1, maxQueue: 1 }), { loader: f.loader });
    const a = e.encode(['a'], 'query');
    const b = e.encode(['b'], 'query');
    const c = e.encode(['c'], 'query').catch((x: unknown) => x);
    await vi.advanceTimersByTimeAsync(500);
    await a;
    await b;
    const refused = await c;
    expect(refused).toBeInstanceOf(SemanticUnavailable);
    expect((refused as SemanticUnavailable).reason).toBe('busy');
    expect(e.stats().rejectedBusy).toBe(1);
    await e.shutdown();
  });

  it('délai dépassé : le moteur est arrêté puis relancé à la demande ; trois échecs ouvrent le circuit 5 minutes', async () => {
    let failing = true;
    const e = createManagedEncoder(cfg({ timeoutMs: 1000 }), {
      loader: () => (failing ? Promise.reject(new Error('modèle absent')) : fakeRaw().loader()),
    });
    for (let i = 0; i < 3; i++) await expect(e.encode([`q${i}`], 'query')).rejects.toBeInstanceOf(SemanticUnavailable);
    expect(e.stats().state).toBe('circuit_open');
    await expect(e.encode(['q'], 'query')).rejects.toMatchObject({ reason: 'circuit' });
    failing = false;
    await vi.advanceTimersByTimeAsync(5 * 60_000 + 1);
    await expect(e.encode(['q'], 'query')).resolves.toHaveLength(1);
    expect(e.stats().state).toBe('loaded');
    await e.shutdown();
  });
});
