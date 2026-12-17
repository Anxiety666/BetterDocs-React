import { LlmProviderError, type LlmCompletion, type LlmProvider, type LlmRequest } from '../types';
import type { LlmPreset } from '../presets';

/**
 * Client « chat completions » compatible OpenAI, pour tous les fournisseurs retenus. Garde-fous : https seulement, hôte EXACT du
 * préréglage, aucune redirection suivie, clé jamais journalisée ni renvoyée dans une erreur, réponse bornée.
 * Aucun appel réel n'a été fait par ce dépôt : les URL sont à vérifier avant le premier usage.
 */
export interface OpenAiCompatibleDeps {
  preset: LlmPreset;
  baseUrl: string;
  apiKey: string;
  fetchImpl?: typeof fetch;
}

const MAX_BODY_CHARS = 200_000;
const MAX_TEXT_CHARS = 20_000;

export function createOpenAiCompatibleProvider(deps: OpenAiCompatibleDeps): LlmProvider {
  const url = new URL(deps.baseUrl.replace(/\/+$/, '') + '/chat/completions');
  if (url.protocol !== 'https:' || url.host !== deps.preset.host || url.username || url.password) {
    throw new Error(`Hôte non autorisé pour ${deps.preset.id}`);
  }
  const doFetch = deps.fetchImpl ?? fetch;
  return {
    id: deps.preset.id,
    label: deps.preset.label,
    paid: deps.preset.paid,
    simulated: false,
    async complete(model: string, req: LlmRequest): Promise<LlmCompletion> {
      let res: Response;
      try {
        res = await doFetch(url, {
          method: 'POST',
          redirect: 'error',
          signal: req.signal,
          headers: { 'content-type': 'application/json', authorization: `Bearer ${deps.apiKey}` },
          body: JSON.stringify({
            model,
            messages: req.messages,
            max_tokens: req.maxTokens,
            temperature: req.temperature ?? 0.2,
            ...(req.json ? { response_format: { type: 'json_object' } } : {}),
          }),
        });
      } catch (e) {
        if (e instanceof Error && (e.name === 'AbortError' || e.name === 'TimeoutError')) throw new LlmProviderError('timeout');
        throw new LlmProviderError('network');
      }
      if (res.status === 429) throw new LlmProviderError('rate_limited');
      if (res.status === 401 || res.status === 402 || res.status === 403) throw new LlmProviderError('auth'); // 402 : crédit absent (ex. Mistral « Free mode »)
      if (res.status >= 500) throw new LlmProviderError('server');
      if (!res.ok) throw new LlmProviderError('bad_request');
      const raw = (await res.text()).slice(0, MAX_BODY_CHARS);
      let body: unknown;
      try {
        body = JSON.parse(raw);
      } catch {
        throw new LlmProviderError('server');
      }
      const b = body as {
        choices?: { message?: { content?: unknown } }[];
        usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
        model?: unknown;
      };
      const content = b.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || content.trim() === '') throw new LlmProviderError('server');
      const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
      const text = content.slice(0, MAX_TEXT_CHARS);
      const tokensIn = n(b.usage?.prompt_tokens) || Math.ceil(req.messages.reduce((a, m) => a + m.content.length, 0) / 4);
      const tokensOut = n(b.usage?.completion_tokens) || Math.ceil(text.length / 4);
      return { text, tokensIn, tokensOut, model: typeof b.model === 'string' ? b.model.slice(0, 120) : model };
    },
  };
}
