/** Appel d'API depuis un composant client : cookie de session, jeton CSRF, JSON, erreurs en français. */
export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; code: string | null; message: string; body: unknown };

/** Message compréhensible quand la réponse ne vient pas de nos routes (ou n'a pas de détail). */
export function statusMessage(status: number, path: string): string {
  if (status === 401) return 'Votre session a expiré. Reconnectez-vous avec Discord, puis recommencez.';
  if (status === 403) return 'Vos rôles ne vous permettent pas cette action. Si c’est une erreur, demandez à un administrateur.';
  if (status === 404)
    return `Cette adresse (${path}) n’existe pas dans la version déployée du site : actualisez la page ou prévenez un administrateur.`;
  if (status === 429) return 'Trop de demandes en peu de temps. Patientez une minute puis réessayez.';
  if (status === 503)
    return 'Le service est momentanément indisponible (base de données ou Discord). Réessayez dans quelques instants ; rien n’a été perdu.';
  if (status >= 500) return `Le serveur a rencontré une erreur (${status}). Réessayez ; si elle persiste, prévenez un administrateur.`;
  return `La demande n’a pas abouti (erreur ${status}). Actualisez la page puis réessayez.`;
}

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
        message: typeof body.message === 'string' ? body.message : statusMessage(res.status, new URL(url, 'http://x').pathname),
        body,
      };
    }
    return { ok: true, data: body as T };
  } catch {
    return {
      ok: false,
      status: 0,
      code: null,
      message:
        'Connexion impossible : vérifiez votre connexion internet puis réessayez. Si le problème continue, le site est peut-être en maintenance.',
      body: null,
    };
  }
}
