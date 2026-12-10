import 'server-only';
import { searchKnowledge } from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';

const VIEW = ['wiki.view'] as const;
const suggestQuery = z.object({ q: z.string().max(80).default('') }).strict();

/** GET — autocomplétion de l'encyclopédie : noms de fiches PUBLIÉES uniquement (connaissances du jeu, aucune donnée de membre). */
export async function handleWikiSuggest(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: VIEW, userLimit: { name: 'wiki-suggest', limit: 120, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const q = suggestQuery.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return apiError(400, 'requete_invalide', 'Requête invalide.');
  if (q.data.q.trim().length < 2) return jsonResponse({ suggestions: [] });
  const hits = await searchKnowledge(deps.prisma, q.data.q, { limit: 8 });
  return jsonResponse({ suggestions: hits.map((h) => ({ slug: h.slug, kind: h.kind, name: h.nameFr ?? h.nameEn, nameEn: h.nameEn })) });
}
