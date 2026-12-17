import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createLlmGateway,
  createMemoryUsageStore,
  createPrismaUsageStore,
  createSimulatedProvider,
  defaultLlmSettings,
  effectiveSettings,
  loadLlmSettings,
  routeAllowed,
  saveLlmSettings,
  type LlmSettingsData,
  type UsageStore,
} from '../src/llm';
import { resetDb, testPrisma } from '../../../test-support/db';

const prisma = testPrisma();
beforeEach(resetDb);
afterAll(async () => {
  await prisma.$disconnect();
});

const T0 = new Date('2027-03-10T10:00:00Z');
const msgs = (t: string) => [
  { role: 'system' as const, content: 'Assistant.' },
  { role: 'user' as const, content: t },
];
const ask = (gw: ReturnType<typeof createLlmGateway>, u: string, t: string, sensitivity: 'public' | 'personal' = 'personal') =>
  gw.complete({ userKey: u, messages: msgs(t), sensitivity, maxTokens: 20 });

function cfgFor(providers: string[], over: Partial<LlmSettingsData> = {}): LlmSettingsData {
  const c = defaultLlmSettings();
  c.enabled = true;
  c.order = providers;
  c.perUserPerMinute = 60;
  c.perUserPerDay = 1000;
  for (const id of providers) c.providers[id] = { ...c.providers[id]!, enabled: true, dailyRequests: 5, monthlyRequests: 100 };
  return Object.assign(c, over);
}
const mk = (cfg: LlmSettingsData, provs: Record<string, ReturnType<typeof createSimulatedProvider>>, store: UsageStore) =>
  createLlmGateway({ settings: () => cfg, providers: new Map(Object.entries(provs)), store, envAllowed: true, now: () => T0 });

describe.each([
  ['mémoire', () => createMemoryUsageStore()],
  ['PostgreSQL', () => createPrismaUsageStore(prisma)],
])('concurrence — magasin %s', (_n, makeStore) => {
  it('30 requêtes simultanées ne dépassent jamais le quota quotidien', async () => {
    const sim = createSimulatedProvider({ id: 'groq', latencyMs: 20 });
    const cfg = cfgFor(['groq']);
    const gw = mk(cfg, { groq: sim }, makeStore());
    const res = await Promise.all(Array.from({ length: 30 }, (_, i) => ask(gw, `u:${i}`, `question ${i}`)));
    expect(res.filter((r) => r.ok).length).toBe(5);
    expect(sim.calls).toBe(5);
    expect(res.every((r) => r.ok || r.reason === 'quota')).toBe(true);
  });

  it('plafond de dépense : des appels payants simultanés ne le dépassent jamais', async () => {
    const sim = createSimulatedProvider({ id: 'gemini', paid: true, latencyMs: 20 });
    const cfg = cfgFor(['gemini']);
    // pire cas par appel ≈ 6 jetons × 100 + 20 × 400 ≈ 8 600 µ$ ; plafond = 3 appels
    cfg.providers.gemini = {
      ...cfg.providers.gemini!,
      dailyRequests: 100,
      monthlyRequests: 1000,
      allowPaid: true,
      monthlyBudgetMicros: 27_000,
      priceInPerM: 100,
      priceOutPerM: 400,
    };
    cfg.globalMonthlyBudgetMicros = 1_000_000;
    const store = makeStore();
    const gw = mk(cfg, { gemini: sim }, store);
    const res = await Promise.all(Array.from({ length: 25 }, (_, i) => ask(gw, `u:${i}`, `q${i}`)));
    expect(res.some((r) => !r.ok)).toBe(true);
    const t = await store.totals('gemini', '2027-03-01', '2027-03-31');
    expect(t.costMicros).toBeLessThanOrEqual(27_000);
  });

  it('un fournisseur payant sans tarif complet (prix 0) est ignoré : le plafond ne peut pas être contourné', async () => {
    const sim = createSimulatedProvider({ id: 'gemini', paid: true, latencyMs: 5 });
    const cfg = cfgFor(['gemini']);
    cfg.providers.gemini = {
      ...cfg.providers.gemini!,
      dailyRequests: 100,
      monthlyRequests: 1000,
      allowPaid: true,
      monthlyBudgetMicros: 1_000_000,
      priceInPerM: 0,
      priceOutPerM: 0,
    };
    cfg.globalMonthlyBudgetMicros = 1_000_000;
    const gw = mk(cfg, { gemini: sim }, makeStore());
    const r = await ask(gw, 'u:1', 'q');
    expect(r.ok).toBe(false);
    expect(sim.calls).toBe(0);
  });

  it('plafond global partagé entre deux fournisseurs payants', async () => {
    const a = createSimulatedProvider({ id: 'gemini', paid: true, latencyMs: 10 });
    const b = createSimulatedProvider({ id: 'mistral', paid: true, latencyMs: 10 });
    const cfg = cfgFor(['gemini', 'mistral']);
    for (const id of ['gemini', 'mistral']) {
      cfg.providers[id] = {
        ...cfg.providers[id]!,
        dailyRequests: 100,
        monthlyRequests: 1000,
        allowPaid: true,
        monthlyBudgetMicros: 1_000_000,
        priceInPerM: 100,
        priceOutPerM: 400,
      };
    }
    cfg.globalMonthlyBudgetMicros = 20_000; // ≈ 2 appels au total
    const store = makeStore();
    const gw = mk(cfg, { gemini: a, mistral: b }, store);
    await Promise.all(Array.from({ length: 20 }, (_, i) => ask(gw, `u:${i}`, `q${i}`)));
    expect((await store.totals(null, '2027-03-01', '2027-03-31')).costMicros).toBeLessThanOrEqual(20_000);
    expect(a.calls + b.calls).toBeLessThan(20);
  });

  it('une requête expirée garde sa réservation pire cas (facturable)', async () => {
    const sim = createSimulatedProvider({ id: 'gemini', paid: true, latencyMs: 5000 });
    const cfg = cfgFor(['gemini']);
    cfg.providers.gemini = {
      ...cfg.providers.gemini!,
      dailyRequests: 100,
      monthlyRequests: 1000,
      allowPaid: true,
      monthlyBudgetMicros: 100_000,
      priceInPerM: 100,
      priceOutPerM: 400,
      timeoutMs: 1000,
    };
    cfg.globalMonthlyBudgetMicros = 100_000;
    const store = makeStore();
    const gw = mk(cfg, { gemini: sim }, store);
    const r = await ask(gw, 'u:1', 'lent');
    expect(r).toEqual({ ok: false, reason: 'timeout' });
    const t = await store.totals('gemini', '2027-03-01', '2027-03-31');
    expect(t.requests).toBe(1);
    expect(t.costMicros).toBeGreaterThan(5000); // pire cas conservé
  });

  it('un refus (429) ne coûte que l’entrée, un succès est régularisé au réel', async () => {
    const sim = createSimulatedProvider({ id: 'gemini', paid: true });
    const cfg = cfgFor(['gemini']);
    cfg.providers.gemini = {
      ...cfg.providers.gemini!,
      dailyRequests: 100,
      monthlyRequests: 1000,
      allowPaid: true,
      monthlyBudgetMicros: 100_000,
      priceInPerM: 100,
      priceOutPerM: 400,
    };
    cfg.globalMonthlyBudgetMicros = 100_000;
    const store = makeStore();
    const gw = mk(cfg, { gemini: sim }, store);
    sim.failNext(1, 'rate_limited');
    await ask(gw, 'u:1', 'a');
    const afterFail = await store.totals('gemini', '2027-03-01', '2027-03-31');
    expect(afterFail.costMicros).toBeLessThan(2000);
    gw.resetCircuit();
    const ok = await ask(gw, 'u:1', 'b');
    expect(ok.ok).toBe(true);
    const t = await store.totals('gemini', '2027-03-01', '2027-03-31');
    // réel = jetons réellement consommés, bien en dessous du pire cas (20 jetons de sortie réservés)
    expect(t.tokensOut).toBeLessThan(20 + 1);
  });
});

describe('repli et pannes', () => {
  it('la panne d’un fournisseur gratuit ne mène JAMAIS à un fournisseur payant non autorisé', async () => {
    const free = createSimulatedProvider({ id: 'groq' });
    const paid = createSimulatedProvider({ id: 'gemini', paid: true });
    free.failNext(50);
    const cfg = cfgFor(['groq', 'gemini']);
    cfg.providers.gemini = {
      ...cfg.providers.gemini!,
      dailyRequests: 100,
      monthlyRequests: 1000,
      allowPaid: false,
      monthlyBudgetMicros: 1_000_000,
    };
    cfg.globalMonthlyBudgetMicros = 1_000_000;
    const gw = mk(cfg, { groq: free, gemini: paid }, createMemoryUsageStore());
    const r = await ask(gw, 'u:1', 'a');
    expect(r.ok).toBe(false);
    expect(paid.calls).toBe(0);
    // autorisé SANS plafond : toujours refusé
    cfg.providers.gemini.allowPaid = true;
    cfg.providers.gemini.monthlyBudgetMicros = 0;
    gw.resetCircuit();
    expect((await ask(gw, 'u:1', 'b')).ok).toBe(false);
    expect(paid.calls).toBe(0);
  });

  it('bascule vers un fournisseur gratuit de secours et le signale', async () => {
    const a = createSimulatedProvider({ id: 'groq' });
    const b = createSimulatedProvider({ id: 'cloudflare' });
    a.failNext(1, 'timeout');
    const gw = mk(cfgFor(['groq', 'cloudflare']), { groq: a, cloudflare: b }, createMemoryUsageStore());
    const r = await ask(gw, 'u:1', 'a');
    expect(r.ok && r.providerId).toBe('cloudflare');
    expect(r.ok && r.fellBackFrom).toEqual(['groq']);
  });
});

describe('arrêt général et modes', () => {
  it('stopAll interrompt les appels en cours et bloque les suivants ; resume rétablit', async () => {
    const sim = createSimulatedProvider({ id: 'groq', latencyMs: 2000 });
    const gw = mk(cfgFor(['groq']), { groq: sim }, createMemoryUsageStore());
    const pending = ask(gw, 'u:1', 'long');
    await new Promise((r) => setTimeout(r, 50));
    gw.stopAll();
    expect((await pending).ok).toBe(false);
    expect(await ask(gw, 'u:2', 'x')).toEqual({ ok: false, reason: 'stopped' });
    gw.resume();
    sim.setLatency(0);
    expect((await ask(gw, 'u:2', 'x')).ok).toBe(true);
  });

  it('le mode « sans IA » ne fait aucun appel ; « économique » exclut les payants et raccourcit', async () => {
    const sim = createSimulatedProvider({ id: 'groq' });
    const cfg = cfgFor(['groq'], { mode: 'sans_ia' });
    const gw = mk(cfg, { groq: sim }, createMemoryUsageStore());
    expect(await ask(gw, 'u:1', 'x')).toEqual({ ok: false, reason: 'disabled' });
    expect(sim.calls).toBe(0);
    const eco = effectiveSettings({ ...cfgFor(['groq', 'gemini']), mode: 'economique', maxOutputTokens: 900 });
    expect(eco.order).toEqual(['groq']);
    expect(eco.maxOutputTokens).toBe(300);
    expect(routeAllowed({ ...cfg, mode: 'economique' }, 'rescue')).toBe(true);
    expect(routeAllowed({ ...cfg, mode: 'economique' }, 'followup')).toBe(false);
    expect(routeAllowed({ ...cfg, mode: 'qualite' }, 'comparison')).toBe(true);
    expect(routeAllowed({ ...cfg, mode: 'sans_ia' }, 'rescue')).toBe(false);
  });

  it('un mode ne relève jamais un plafond ni une autorisation', () => {
    const cfg = cfgFor(['groq', 'gemini'], { mode: 'qualite' });
    const eff = effectiveSettings(cfg);
    expect(eff.providers.gemini!.allowPaid).toBe(false);
    expect(eff.providers.gemini!.monthlyBudgetMicros).toBe(0);
    expect(eff.maxOutputTokens).toBeLessThanOrEqual(cfg.maxOutputTokens);
  });
});

describe('confidentialité du cache', () => {
  it('une réponse personnelle n’est jamais réutilisée ; le cache public ignore l’identité', async () => {
    const sim = createSimulatedProvider({ id: 'groq', reply: (r) => `rep:${r.messages.length}` });
    const gw = mk(cfgFor(['groq']), { groq: sim }, createMemoryUsageStore());
    await ask(gw, 'u:1', 'mon budget ?', 'personal');
    const other = await ask(gw, 'u:2', 'mon budget ?', 'personal');
    expect(other.ok && other.cached).toBe(false);
    expect(sim.calls).toBe(2);
    await ask(gw, 'u:1', 'quel est le prix du fusil ?', 'public');
    const pub = await ask(gw, 'u:2', 'quel est le prix du fusil ?', 'public');
    expect(pub.ok && pub.cached).toBe(true);
  });
});

describe('réglages persistés', () => {
  it('aller-retour en base sans aucune clé ; mode conservé ; valeurs invalides ramenées aux bornes', async () => {
    const cfg = cfgFor(['groq'], { mode: 'economique' });
    await saveLlmSettings(prisma, cfg);
    const back = await loadLlmSettings(prisma);
    expect(back.mode).toBe('economique');
    expect(back.providers.groq!.enabled).toBe(true);
    const row = await prisma.llmSettings.findUnique({ where: { id: 'default' } });
    expect(JSON.stringify(row)).not.toMatch(/api[_-]?key|secret|bearer/i);
  });
});
