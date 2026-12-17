import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  askInConversation,
  clearMemory,
  createLlmGateway,
  createMemoryUsageStore,
  createPrismaUsageStore,
  createSimulatedProvider,
  defaultLlmSettings,
  getMemoryState,
  rateLimit,
  resetLocalRateLimits,
  type LlmSettingsData,
  type UsageStore,
} from '../src';
import { resetDb, testPrisma } from '../../../test-support/db';

const p = testPrisma();
beforeEach(resetDb);
afterAll(async () => {
  await p.$disconnect();
});

const NOW = new Date('2026-12-10T12:00:00Z');
let tick = 0;
const deps = { prisma: p, now: () => new Date(NOW.getTime() + 10 * tick++) };

describe('« Oublier mes préférences » après plusieurs tours de conversation', () => {
  it('rien n’est réappris ni dans la mémoire, ni dans le contexte, ni dans la copie Discord', async () => {
    const u = await p.user.create({ data: { discordId: '223456789012345678', username: 'Alice', inGuild: true } });
    await p.assistantPreference.create({ data: { userId: u.id, discordSync: true } });
    const t1 = await askInConversation(deps, u.id, { question: 'Quelle arme acheter avec 50 000 $ ?' });
    const id = t1!.conversationId!;
    await askInConversation(deps, u.id, { conversationId: id, question: 'Et pour combattre à longue distance ?' });
    await askInConversation(deps, u.id, { conversationId: id, question: 'Et avec ce budget, quel véhicule ?' });
    expect((await getMemoryState(p, u.id)).memory.budget).toBe(50000);
    expect(await p.assistantDiscordMemory.count({ where: { userId: u.id } })).toBe(1);

    await clearMemory(p, u.id);

    // Plusieurs tours APRÈS l'oubli, dans la même conversation : le budget ne doit jamais revenir.
    for (const q of ['Et pour combattre à longue distance ?', 'Compare-les', 'Merci, et la précision ?']) {
      const t = await askInConversation(deps, u.id, { conversationId: id, question: q });
      expect(t?.answer.context.budget).toBeUndefined();
      expect((await getMemoryState(p, u.id)).memory).toEqual({});
      expect(await p.assistantDiscordMemory.count({ where: { userId: u.id } })).toBe(0);
    }
    const conv = await p.assistantConversation.findUnique({ where: { id } });
    expect(JSON.stringify(conv?.context ?? {})).not.toContain('50000');
  });
});

const T0 = new Date('2027-03-10T10:00:00Z');
const ask = (gw: ReturnType<typeof createLlmGateway>, u: string, t: string) =>
  gw.complete({
    userKey: u,
    messages: [
      { role: 'system', content: 'Assistant.' },
      { role: 'user', content: t },
    ],
    sensitivity: 'personal',
    maxTokens: 20,
  });
function cfgFor(ids: string[]): LlmSettingsData {
  const c = defaultLlmSettings();
  c.enabled = true;
  c.order = ids;
  c.perUserPerMinute = 60;
  c.perUserPerDay = 1000;
  for (const id of ids) c.providers[id] = { ...c.providers[id]!, enabled: true, dailyRequests: 100_000, monthlyRequests: 1_000_000 };
  return c;
}
const mk = (cfg: LlmSettingsData, provs: Record<string, ReturnType<typeof createSimulatedProvider>>, store: UsageStore) =>
  createLlmGateway({ settings: () => cfg, providers: new Map(Object.entries(provs)), store, envAllowed: true, now: () => T0 });

describe.each([
  ['mémoire', () => createMemoryUsageStore()],
  ['PostgreSQL', () => createPrismaUsageStore(p)],
])('tarif inconnu ≠ gratuit — requêtes simultanées, magasin %s', (_n, makeStore) => {
  it('un fournisseur payant sans tarif (prix 0) n’est jamais appelé, même sous 25 requêtes simultanées', async () => {
    const sim = createSimulatedProvider({ id: 'gemini', paid: true, latencyMs: 5 });
    const cfg = cfgFor(['gemini']);
    cfg.providers.gemini = { ...cfg.providers.gemini!, allowPaid: true, monthlyBudgetMicros: 1_000_000, priceInPerM: 0, priceOutPerM: 0 };
    cfg.globalMonthlyBudgetMicros = 1_000_000;
    const gw = mk(cfg, { gemini: sim }, makeStore());
    const res = await Promise.all(Array.from({ length: 25 }, (_, i) => ask(gw, `u:${i}`, `q${i}`)));
    expect(sim.calls).toBe(0);
    expect(res.every((r) => !r.ok)).toBe(true);
  });

  it('un fournisseur « gratuit » ne dépasse jamais son palier gratuit documenté, même avec un quota réglé plus haut', async () => {
    const sim = createSimulatedProvider({ id: 'groq', latencyMs: 2 });
    const gw = mk(cfgFor(['groq']), { groq: sim }, makeStore());
    const res = await Promise.all(Array.from({ length: 130 }, (_, i) => ask(gw, `u:${i}`, `question ${i}`)));
    expect(res.filter((r) => r.ok).length).toBe(100);
    expect(sim.calls).toBe(100);
  });
});

describe('panne de base APRÈS une réponse potentiellement facturée', () => {
  it('la réponse est servie, aucun second appel (payant) n’est lancé, le pire cas reste compté', async () => {
    const a = createSimulatedProvider({ id: 'groq', latencyMs: 1 });
    const b = createSimulatedProvider({ id: 'gemini', paid: true, latencyMs: 1 });
    const cfg = cfgFor(['groq', 'gemini']);
    cfg.providers.gemini = {
      ...cfg.providers.gemini!,
      allowPaid: true,
      monthlyBudgetMicros: 1_000_000,
      priceInPerM: 100,
      priceOutPerM: 400,
    };
    cfg.globalMonthlyBudgetMicros = 1_000_000;
    const real = createMemoryUsageStore();
    // La base tombe au règlement : toute écriture de règlement échoue.
    const flaky: UsageStore = { ...real, settle: () => Promise.reject(new Error('base indisponible')) };
    const gw = mk(cfg, { groq: a, gemini: b }, flaky);
    const r = await ask(gw, 'u:1', 'question');
    expect(r.ok).toBe(true);
    expect(a.calls).toBe(1);
    expect(b.calls).toBe(0); // pas de repli payant après une réponse déjà obtenue
    // Réservation (pire cas) conservée : le quota consommé ne repart pas à zéro.
    expect((await real.totals('groq', '2027-03-01', '2027-03-31')).requests).toBe(1);
  });
});

describe('limiteur par utilisateur partagé entre instances', () => {
  it('une seconde instance (état local vierge) voit les requêtes de la première', async () => {
    const limiter = (key: string, limit: number, windowMs: number) =>
      rateLimit({ prisma: p, now: () => new Date() }, key, limit, windowMs).then((r) => r.allowed);
    const cfg = cfgFor(['groq']);
    cfg.perUserPerMinute = 2;
    const mkInstance = () =>
      createLlmGateway({
        settings: () => cfg,
        providers: new Map([['groq', createSimulatedProvider({ id: 'groq', latencyMs: 1 })]]),
        store: createMemoryUsageStore(),
        envAllowed: true,
        now: () => T0,
        userLimiter: limiter,
      });
    const one = mkInstance();
    expect((await ask(one, 'u:solo', 'a')).ok).toBe(true);
    expect((await ask(one, 'u:solo', 'b')).ok).toBe(true);
    resetLocalRateLimits(); // autre processus : aucune mémoire locale
    const two = mkInstance();
    const third = await ask(two, 'u:solo', 'c');
    expect(third.ok).toBe(false);
    expect(!third.ok && third.reason).toBe('user_limit');
  });
});
