import { ALLOWED_HOSTS, HTTP, type IntelError } from './constants';

/** Erreur de fournisseur : code stable uniquement (jamais le corps de la réponse). */
export class ProviderError extends Error {
  constructor(
    readonly code: IntelError,
    readonly retryAfterSeconds?: number,
  ) {
    super(code);
  }
}

export type FetchLike = (
  url: string,
  init: { headers: Record<string, string>; signal: AbortSignal; redirect: 'error' },
) => Promise<Response>;

/** Vérifie la destination AVANT tout appel : https, hôte exact de la liste blanche, ni identifiants ni port. */
export function assertAllowedUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ProviderError('forbidden_host');
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    !(ALLOWED_HOSTS as readonly string[]).includes(url.hostname)
  ) {
    throw new ProviderError('forbidden_host');
  }
  return url;
}

interface BodyReader {
  read(): Promise<{ done: boolean; value?: Uint8Array }>;
  cancel(): Promise<void>;
}

async function readCapped(res: Response, maxBytes: number): Promise<string> {
  const declared = Number(res.headers.get('content-length') ?? 0);
  if (declared > maxBytes) throw new ProviderError('invalid');
  if (!res.body) return res.text();
  const reader = res.body.getReader() as unknown as BodyReader;
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new ProviderError('invalid');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * GET JSON vers un fournisseur autorisé : délai maximal, taille maximale, aucune redirection, aucun cookie, aucun en-tête d'identité.
 * 429 → `rate_limited` (avec Retry-After), 5xx → `unavailable`, délai → `timeout`, corps non JSON → `invalid`.
 */
export async function getJson(raw: string, fetchImpl: FetchLike = fetch): Promise<unknown> {
  const url = assertAllowedUrl(raw);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HTTP.timeoutMs);
  try {
    const res = await fetchImpl(url.toString(), {
      headers: { accept: 'application/json', 'user-agent': HTTP.userAgent },
      signal: controller.signal,
      redirect: 'error',
    });
    if (res.status === 429) {
      const retry = Number(res.headers.get('retry-after'));
      throw new ProviderError('rate_limited', Number.isFinite(retry) && retry > 0 ? Math.min(retry, 3600) : undefined);
    }
    if (res.status >= 500) throw new ProviderError('unavailable');
    if (!res.ok) throw new ProviderError('invalid');
    const type = res.headers.get('content-type') ?? '';
    if (!/json/i.test(type)) throw new ProviderError('invalid');
    const text = await readCapped(res, HTTP.maxBytes);
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new ProviderError('invalid');
    }
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) throw new ProviderError('timeout');
    throw new ProviderError('unavailable');
  } finally {
    clearTimeout(timer);
  }
}
