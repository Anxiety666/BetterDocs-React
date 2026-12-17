import { describe, expect, it } from 'vitest';
import {
  buildLlmFromEnv,
  createLlmGateway,
  createMemoryUsageStore,
  createOpenAiCompatibleProvider,
  createSimulatedProvider,
  defaultLlmSettings,
  normalizeLlmSettings,
  redact,
  LLM_PRESETS,
  type LlmSettingsData,
} from '../src/llm';

const msgs = (t: string) => [
  { role: 'system' as const, content: 'Tu es un assistant.' },
  { role: 'user' as const, content: t },
];

function setup(over: Partial<LlmSettingsData> = {}, sim = createSimulatedProvider()) {
  const cfg = defaultLlmSettings();
  cfg.enabled = true;
  cfg.order = ['simulated'];
  cfg.providers.simulated = { ...cfg.providers.simulated!, enabled: true, dailyRequests: 5, monthlyRequests: 100 };
  Object.assign(cfg, over);
  let clock = new Date('2027-03-10T10:00:00Z');
  const store = createMemoryUsageStore();
  const gw = createLlmGateway({
    settings: () => cfg,
    providers: new Map([['simulated', sim]]),
    store,
    envAllowed: true,
    now: () => clock,
  });
  return { cfg, sim, store, gw, advance: (ms: number) => (clock = new Date(clock.getTime() + ms)) };
}

describe('réglages', () => {
  it('tout est désactivé par défaut et les entrées invalides sont ramenées aux bornes', () => {
    const d = defaultLlmSettings();
    expect(d.enabled).toBe(false);
    expect(Object.values(d.providers).every((p) => !p.enabled && !p.allowPaid && p.monthlyBudgetMicros === 0)).toBe(true);
    const n = normalizeLlmSettings({
      enabled: 'oui',
      perUserPerDay: 99999,
      order: ['x', 'groq', 'groq'],
      providers: { groq: { model: 'a b!', allowPaid: 1 } },
    });
    expect(n.enabled).toBe(false);
    expect(n.perUserPerDay).toBe(1000);
    expect(n.order).toEqual(['groq']);
    expect(n.providers.groq!.allowPaid).toBe(false);
    expect(n.providers.groq!.model).toBe(LLM_PRESETS.groq!.defaultModel);
  });
});

describe('masquage', () => {
  it('retire courriels, mentions, identifiants, liens et secrets', () => {
    const r = redact('mail a@b.fr <@123456789012345678> id 123456789012345678 https://x.y/z?t=1 sk-abcdefghijklmnopqrstuv');
    expect(r.text).not.toMatch(/a@b\.fr|1234567890|https|sk-abc/);
    expect(r.count).toBeGreaterThanOrEqual(4);
  });
});

describe('passerelle', () => {
  it('refuse tout quand l’interrupteur d’environnement ou de base est coupé', async () => {
    const a = setup({ enabled: false });
    expect(await a.gw.complete({ sensitivity: 'personal', userKey: 'u:1', messages: msgs('salut') })).toEqual({
      ok: false,
      reason: 'disabled',
    });
    expect(a.sim.calls).toBe(0);
    const sim = createSimulatedProvider();
    const cfg = { ...defaultLlmSettings(), enabled: true };
    const gw = createLlmGateway({
      settings: () => cfg,
      providers: new Map([['simulated', sim]]),
      store: createMemoryUsageStore(),
      envAllowed: false,
    });
    expect((await gw.complete({ sensitivity: 'personal', userKey: 'u:1', messages: msgs('x') })).ok).toBe(false);
    expect(sim.calls).toBe(0);
  });

  it('répond, compte les jetons et masque avant l’envoi', async () => {
    const seen: string[] = [];
    const sim = createSimulatedProvider({
      reply: (r) => {
        seen.push(r.messages.map((m) => m.content).join('|'));
        return 'ok';
      },
    });
    const { gw, store } = setup({}, sim);
    const r = await gw.complete({ sensitivity: 'personal', userKey: 'u:1', messages: msgs('écris à moi@exemple.fr') });
    expect(r.ok && r.simulated).toBe(true);
    expect(seen[0]).not.toContain('moi@exemple.fr');
    const t = await store.totals('simulated', '2027-03-01', '2027-03-31');
    expect(t.requests).toBe(1);
    expect(t.tokensIn).toBeGreaterThan(0);
  });

  it('limite par membre (minute) puis libère après la fenêtre', async () => {
    const { gw, advance, cfg } = setup();
    cfg.perUserPerMinute = 2;
    cfg.perUserPerDay = 100;
    expect((await gw.complete({ sensitivity: 'personal', userKey: 'u:1', messages: msgs('a') })).ok).toBe(true);
    expect((await gw.complete({ sensitivity: 'personal', userKey: 'u:1', messages: msgs('b') })).ok).toBe(true);
    expect(await gw.complete({ sensitivity: 'personal', userKey: 'u:1', messages: msgs('c') })).toEqual({
      ok: false,
      reason: 'user_limit',
    });
    expect((await gw.complete({ sensitivity: 'personal', userKey: 'u:2', messages: msgs('c') })).ok).toBe(true);
    advance(61_000);
    expect((await gw.complete({ sensitivity: 'personal', userKey: 'u:1', messages: msgs('d') })).ok).toBe(true);
  });

  it('applique le quota quotidien puis mensuel', async () => {
    const { gw, cfg, advance } = setup();
    cfg.perUserPerMinute = 60;
    cfg.perUserPerDay = 1000;
    cfg.providers.simulated!.dailyRequests = 2;
    for (let i = 0; i < 2; i += 1)
      expect((await gw.complete({ sensitivity: 'personal', userKey: 'u:1', messages: msgs(`q${i}`) })).ok).toBe(true);
    expect(await gw.complete({ sensitivity: 'personal', userKey: 'u:1', messages: msgs('q3') })).toEqual({ ok: false, reason: 'quota' });
    advance(86_400_000);
    expect((await gw.complete({ sensitivity: 'personal', userKey: 'u:1', messages: msgs('q4') })).ok).toBe(true);
  });

  it('rejette une entrée trop longue', async () => {
    const { gw, sim } = setup();
    expect(await gw.complete({ sensitivity: 'personal', userKey: 'u:1', messages: msgs('x'.repeat(5000)) })).toEqual({
      ok: false,
      reason: 'too_long',
    });
    expect(sim.calls).toBe(0);
  });

  it('cache les réponses partageables seulement', async () => {
    const { gw, sim } = setup();
    const a = await gw.complete({ userKey: 'u:1', messages: msgs('prix ?'), sensitivity: 'public' as const });
    const b = await gw.complete({ userKey: 'u:2', messages: msgs('prix ?'), sensitivity: 'public' as const });
    expect(a.ok && !a.cached).toBe(true);
    expect(b.ok && b.cached).toBe(true);
    expect(sim.calls).toBe(1);
    await gw.complete({ sensitivity: 'personal', userKey: 'u:1', messages: msgs('perso') });
    await gw.complete({ sensitivity: 'personal', userKey: 'u:1', messages: msgs('perso') });
    expect(sim.calls).toBe(3);
  });

  it('bascule sur le fournisseur suivant et ouvre le disjoncteur', async () => {
    const a = createSimulatedProvider({ id: 'a' });
    const b = createSimulatedProvider({ id: 'b' });
    a.failNext(10, 'server');
    const cfg = defaultLlmSettings();
    cfg.enabled = true;
    cfg.order = ['groq', 'cloudflare'];
    cfg.perUserPerMinute = 60;
    cfg.providers.groq = { ...cfg.providers.groq!, enabled: true };
    cfg.providers.cloudflare = { ...cfg.providers.cloudflare!, enabled: true };
    const gw = createLlmGateway({
      settings: () => cfg,
      providers: new Map([
        ['groq', Object.assign(a, { id: 'groq' })],
        ['cloudflare', Object.assign(b, { id: 'cloudflare' })],
      ]),
      store: createMemoryUsageStore(),
      envAllowed: true,
      now: () => new Date('2027-03-10T10:00:00Z'),
    });
    for (let i = 0; i < 5; i += 1) {
      const r = await gw.complete({ sensitivity: 'personal', userKey: 'u:1', messages: msgs(`q${i}`) });
      expect(r.ok && r.providerId).toBe('cloudflare');
    }
    expect(a.calls).toBe(3); // disjoncteur ouvert après 3 échecs
    expect(gw.status().find((s) => s.id === 'groq')?.circuitOpenUntil).not.toBeNull();
  });

  it('délai maximal : un fournisseur trop lent est abandonné', async () => {
    const sim = createSimulatedProvider({ latencyMs: 500 });
    const { gw, cfg } = setup({}, sim);
    cfg.providers.simulated!.timeoutMs = 1000;
    sim.setLatency(5000);
    cfg.providers.simulated!.timeoutMs = 1000;
    const t0 = Date.now();
    const r = await gw.complete({ sensitivity: 'personal', userKey: 'u:1', messages: msgs('lent') });
    expect(r).toEqual({ ok: false, reason: 'timeout' });
    expect(Date.now() - t0).toBeLessThan(3000);
  });

  it('n’appelle jamais un fournisseur payant sans autorisation et plafond', async () => {
    const paid = createSimulatedProvider({ id: 'gemini', paid: true });
    const cfg = defaultLlmSettings();
    cfg.enabled = true;
    cfg.order = ['gemini'];
    cfg.providers.gemini = { ...cfg.providers.gemini!, enabled: true, dailyRequests: 10, monthlyRequests: 100 };
    const mk = () =>
      createLlmGateway({ settings: () => cfg, providers: new Map([['gemini', paid]]), store: createMemoryUsageStore(), envAllowed: true });
    expect((await mk().complete({ sensitivity: 'personal', userKey: 'u:1', messages: msgs('a') })).ok).toBe(false);
    cfg.providers.gemini.allowPaid = true; // sans plafond
    expect((await mk().complete({ sensitivity: 'personal', userKey: 'u:1', messages: msgs('a') })).ok).toBe(false);
    expect(paid.calls).toBe(0);
    cfg.providers.gemini.monthlyBudgetMicros = 1_000_000; // plafond fournisseur seulement
    expect(await mk().complete({ sensitivity: 'personal', userKey: 'u:1', messages: msgs('a') })).toEqual({ ok: false, reason: 'budget' });
    cfg.globalMonthlyBudgetMicros = 1_000_000;
    const r = await mk().complete({ sensitivity: 'personal', userKey: 'u:1', messages: msgs('a') });
    expect(r.ok && r.costMicros).toBeGreaterThanOrEqual(0);
    expect(paid.calls).toBe(1);
  });

  it('plafond de dépense mensuel atteint = refus', async () => {
    const paid = createSimulatedProvider({ id: 'gemini', paid: true });
    const cfg = defaultLlmSettings();
    cfg.enabled = true;
    cfg.order = ['gemini'];
    cfg.perUserPerMinute = 60;
    cfg.globalMonthlyBudgetMicros = 30_000;
    cfg.providers.gemini = {
      ...cfg.providers.gemini!,
      enabled: true,
      allowPaid: true,
      dailyRequests: 100,
      monthlyRequests: 1000,
      monthlyBudgetMicros: 30_000,
      priceInPerM: 100,
      priceOutPerM: 400,
    };
    const gw = createLlmGateway({
      settings: () => cfg,
      providers: new Map([['gemini', paid]]),
      store: createMemoryUsageStore(),
      envAllowed: true,
    });
    const first = await gw.complete({ sensitivity: 'personal', userKey: 'u:1', messages: msgs('a'), maxTokens: 50 });
    expect(first.ok).toBe(true);
    let refused = false;
    for (let i = 0; i < 50 && !refused; i += 1)
      refused = !(await gw.complete({ sensitivity: 'personal', userKey: 'u:1', messages: msgs('b'), maxTokens: 50 })).ok;
    expect(refused).toBe(true);
  });
});

describe('fournisseur compatible OpenAI', () => {
  const preset = LLM_PRESETS.groq!;
  it('refuse un hôte différent du préréglage et http', () => {
    expect(() => createOpenAiCompatibleProvider({ preset, baseUrl: 'https://evil.example/v1', apiKey: 'k'.repeat(10) })).toThrow();
    expect(() => createOpenAiCompatibleProvider({ preset, baseUrl: 'http://api.groq.com/openai/v1', apiKey: 'k'.repeat(10) })).toThrow();
  });
  it('envoie la clé en en-tête, lit la réponse et classe les erreurs', async () => {
    let seen: { url: string; auth: string; body: string; redirect?: string } | null = null;
    const ok = ((u: string | URL, init?: RequestInit) => {
      seen = {
        url: String(u),
        auth: (init?.headers as Record<string, string>).authorization ?? '',
        body: typeof init?.body === 'string' ? init.body : '',
        redirect: init?.redirect,
      };
      return Promise.resolve(
        new Response(
          JSON.stringify({ choices: [{ message: { content: 'Bonjour' } }], usage: { prompt_tokens: 11, completion_tokens: 3 } }),
          { status: 200 },
        ),
      );
    }) as typeof fetch;
    const p = createOpenAiCompatibleProvider({
      preset,
      baseUrl: 'https://api.groq.com/openai/v1',
      apiKey: 'secret-key-1234',
      fetchImpl: ok,
    });
    const r = await p.complete('m', { messages: msgs('hi'), maxTokens: 10 });
    expect(r).toMatchObject({ text: 'Bonjour', tokensIn: 11, tokensOut: 3 });
    expect(seen!.url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(seen!.auth).toBe('Bearer secret-key-1234');
    expect(seen!.redirect).toBe('error');
    expect(seen!.body).not.toContain('secret-key');
    const bad = (status: number) =>
      createOpenAiCompatibleProvider({
        preset,
        baseUrl: 'https://api.groq.com/openai/v1',
        apiKey: 'secret-key-1234',
        fetchImpl: () => Promise.resolve(new Response('x', { status })),
      });
    await expect(bad(429).complete('m', { messages: msgs('a'), maxTokens: 5 })).rejects.toMatchObject({ kind: 'rate_limited' });
    await expect(bad(401).complete('m', { messages: msgs('a'), maxTokens: 5 })).rejects.toMatchObject({ kind: 'auth' });
    // 402 « paiement requis » (ex. Mistral en mode gratuit) : classé comme refus d'accès, jamais comme panne à réessayer.
    await expect(bad(402).complete('m', { messages: msgs('a'), maxTokens: 5 })).rejects.toMatchObject({ kind: 'auth' });
    await expect(bad(503).complete('m', { messages: msgs('a'), maxTokens: 5 })).rejects.toMatchObject({ kind: 'server' });
  });
});

describe('environnement', () => {
  it('rien sans clé ; clés lues côté serveur seulement ; simulé refusé en production', () => {
    const none = buildLlmFromEnv({});
    expect(none.envAllowed).toBe(false);
    expect(none.providers.size).toBe(0);
    const e = buildLlmFromEnv({
      LLM_ENABLED: 'on',
      LLM_GROQ_API_KEY: 'gsk_abcdefghijklmnop',
      LLM_SIMULATED: 'on',
      NODE_ENV: 'development',
    });
    expect([...e.providers.keys()].sort()).toEqual(['groq', 'simulated']);
    expect(e.keyPresent.groq).toBe(true);
    expect(JSON.stringify(e.keyPresent)).not.toContain('gsk_');
    expect(buildLlmFromEnv({ LLM_SIMULATED: 'on', NODE_ENV: 'production' }).providers.size).toBe(0);
  });
});
