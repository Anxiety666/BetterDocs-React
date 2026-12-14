import 'server-only';
import { KIND_LABELS_FR, recentPublishedUpdates, type KnowledgeKind } from '@robrun/core';
import type { Deps } from '../deps';
import { guardApi, jsonResponse } from '../guard';

/** GET — historique des fiches de l'encyclopédie publiées après validation (page ZOBIUM LIVE). Aucune donnée de membre. */
export async function handleLiveUpdates(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['intel.view', 'wiki.view'],
    userLimit: { name: 'live-updates', limit: 60, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const items = await recentPublishedUpdates(deps.prisma, 12);
  return jsonResponse({
    items: items.map((i) => ({ ...i, kindLabel: KIND_LABELS_FR[i.kind as KnowledgeKind] ?? 'Fiche', at: i.at.toISOString() })),
  });
}
