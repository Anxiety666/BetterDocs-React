import 'server-only';
import type { z } from 'zod';
import { apiError } from '../guard';

export type BodyResult<T> = { ok: true; data: T } | { ok: false; response: Response };

/**
 * Lecture sûre d'un corps JSON : type de contenu, taille (en-tête ET taille réelle), JSON valide, schéma STRICT.
 * Toute irrégularité est refusée ; aucun champ inconnu n'est ignoré en silence.
 */
export async function readJson<S extends z.ZodType>(req: Request, schema: S, maxBytes: number): Promise<BodyResult<z.infer<S>>> {
  if (!(req.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) {
    return { ok: false, response: apiError(415, 'type_non_supporte', 'Le corps doit être au format JSON.') };
  }
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { ok: false, response: apiError(413, 'corps_trop_volumineux', 'Corps de requête trop volumineux.') };
  }
  const raw = await req.text();
  if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
    return { ok: false, response: apiError(413, 'corps_trop_volumineux', 'Corps de requête trop volumineux.') };
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, response: apiError(400, 'requete_invalide', 'Corps de requête invalide.') };
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) return { ok: false, response: apiError(400, 'requete_invalide', 'Corps de requête invalide.') };
  return { ok: true, data: parsed.data };
}

/** Erreur de validation métier : champs fautifs, messages en français. */
export function validationError(issues: { field: string; message: string }[]): Response {
  return new Response(
    JSON.stringify({ erreur: 'donnees_invalides', message: issues[0]?.message ?? 'Données invalides.', champs: issues }),
    { status: 422, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } },
  );
}

export function parseQuery<S extends z.ZodType>(
  req: Request,
  schema: S,
): { ok: true; data: z.infer<S> } | { ok: false; response: Response } {
  const params: Record<string, string> = {};
  for (const [k, v] of new URL(req.url).searchParams) params[k] = v;
  const parsed = schema.safeParse(params);
  if (!parsed.success) return { ok: false, response: apiError(400, 'requete_invalide', 'Paramètres de requête invalides.') };
  return { ok: true, data: parsed.data };
}
