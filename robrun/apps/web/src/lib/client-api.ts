/** Appel d'API depuis un composant client : cookie de session, jeton CSRF, JSON, erreurs en français. */
export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; code: string | null; message: string; body: unknown };

export async function api<T>(url: string, csrf: string, init?: Omit<RequestInit, 'body'> & { json?: unknown }): Promise<ApiResult<T>> {
  try {
    const { json, ...rest } = init ?? {};
    const res = await fetch(url, {
      ...rest,
      credentials: 'same-origin',
      body: json === undefined ? undefined : JSON.stringify(json),
      headers: { ...(json === undefined ? {} : { 'content-type': 'application/json' }), 'x-csrf-token': csrf },
    });
    const body = (await res.json().catch(() => ({}))) as { message?: unknown; erreur?: unknown };
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        code: typeof body.erreur === 'string' ? body.erreur : null,
        message: typeof body.message === 'string' ? body.message : `Erreur ${res.status}`,
        body,
      };
    }
    return { ok: true, data: body as T };
  } catch {
    return { ok: false, status: 0, code: null, message: 'Le serveur est injoignable.', body: null };
  }
}
