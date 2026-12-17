import { LlmProviderError, type LlmCompletion, type LlmErrorKind, type LlmProvider, type LlmRequest } from '../types';

/**
 * Fournisseur SIMULÉ : déterministe, sans réseau, utilisé par les tests et le développement sans clé.
 * Ses réponses ne mesurent JAMAIS l'intelligence d'un vrai modèle ; l'interface d'administration le signale (`simulated: true`).
 */
export interface SimulatedOptions {
  id?: string;
  paid?: boolean;
  latencyMs?: number;
  /** Répond à la requête ; par défaut un écho borné. */
  reply?: (req: LlmRequest) => string;
}
export interface SimulatedProvider extends LlmProvider {
  calls: number;
  /** Fait échouer les N prochains appels avec ce type d'erreur. */
  failNext(count: number, kind?: LlmErrorKind): void;
  setLatency(ms: number): void;
}

export const estimateTokens = (text: string): number => Math.ceil(text.length / 4);

export function createSimulatedProvider(opts: SimulatedOptions = {}): SimulatedProvider {
  let failures = 0;
  let failKind: LlmErrorKind = 'server';
  let latency = opts.latencyMs ?? 0;
  const p: SimulatedProvider = {
    id: opts.id ?? 'simulated',
    label: 'Fournisseur simulé (tests)',
    paid: opts.paid ?? false,
    simulated: true,
    calls: 0,
    failNext(count, kind = 'server') {
      failures = count;
      failKind = kind;
    },
    setLatency(ms) {
      latency = ms;
    },
    async complete(model, req): Promise<LlmCompletion> {
      p.calls += 1;
      if (latency > 0) {
        await new Promise<void>((resolve, reject) => {
          const t = setTimeout(resolve, latency);
          req.signal?.addEventListener('abort', () => {
            clearTimeout(t);
            reject(new LlmProviderError('timeout'));
          });
        });
      }
      if (failures > 0) {
        failures -= 1;
        throw new LlmProviderError(failKind);
      }
      const last = [...req.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
      const text = (opts.reply ? opts.reply(req) : `Réponse simulée : ${last}`).slice(0, req.maxTokens * 4);
      const tokensIn = estimateTokens(req.messages.map((m) => m.content).join('\n'));
      return { text, tokensIn, tokensOut: estimateTokens(text), model };
    },
  };
  return p;
}
