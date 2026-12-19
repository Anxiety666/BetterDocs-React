import 'server-only';
import { identity as idy } from '@robrun/core';
import type { Deps } from '../deps';
import { apiError, guardApi } from '../guard';
import { loadBrand } from '../site';
import { loadCardAssets, renderCard, fetchAvatar } from '../card-image';

/**
 * GET /api/identity/card?avatar=&banner=&title=&specialties=&trophies=&bio=&download=1 — carte de joueur PNG, générée localement.
 * Réservée au membre connecté (`profile.view`), pour SA carte seulement (l'identifiant vient de la session), toujours en VUE PUBLIQUE :
 * aucune donnée dérivée des finances même avec `contributions.view`. Réponse non mise en cache (`no-store`).
 */
const render = { name: 'identity-card', limit: 12, windowMs: 60_000 } as const;
/** Plafond de rendus simultanés dans ce processus : au-delà, 503 + Retry-After (le rendu PNG est le traitement le plus lourd du site). */
const MAX_CONCURRENT = 3;
let running = 0;
const KNOWN = new Set(['avatar', 'banner', 'title', 'specialties', 'trophies', 'bio', 'download', 'v']);

export async function handleIdentityCard(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: ['profile.view'], userLimit: render });
  if (!g.ok) return g.response;
  if (running >= MAX_CONCURRENT) {
    const busy = apiError(503, 'occupe', 'Génération en cours pour d’autres membres : réessayez dans quelques secondes.');
    busy.headers.set('Retry-After', '5');
    return busy;
  }
  running++;
  try {
    return await build(deps, req, g.ctx.user.id);
  } finally {
    running--;
  }
}

async function build(deps: Deps, req: Request, userId: string): Promise<Response> {
  const q = new URL(req.url).searchParams;
  for (const k of q.keys()) if (!KNOWN.has(k)) return apiError(400, 'requete_invalide', 'Paramètre inconnu.');
  const options = idy.parseExportOptions(q);
  const model = await idy.buildExportModel(deps.prisma, userId, options, deps.now());
  if (!model) return apiError(404, 'introuvable', 'La PROGRESSION n’est pas activée : aucune carte à exporter.');
  const brand = await loadBrand();
  const avatar = await fetchAvatar(model.avatarUrl);
  const image = await renderCard(model, await loadCardAssets(model, avatar), brand.platformName);
  const bytes = await image.arrayBuffer();
  const headers: Record<string, string> = {
    'Content-Type': 'image/png',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  if (q.get('download') === '1') headers['Content-Disposition'] = 'attachment; filename="carte-de-joueur.png"';
  return new Response(bytes, { status: 200, headers });
}
