import 'server-only';
import { collectHealth, currentCommit } from '@robrun/core';
import type { Deps } from '../deps';
import { guardApi, jsonResponse } from '../guard';

/** Commit déployé (variable fournie par l'hébergeur, jamais un secret). */
export function deployedCommit(): string | null {
  return currentCommit();
}

/** GET /api/admin/health — centre de supervision (lecture seule). `/api/health` public reste `{status:'ok'}`. */
export async function handleAdminHealth(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['admin.access', 'bot.status.view'],
    userLimit: { name: 'admin-health', limit: 30, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  return jsonResponse(await collectHealth(deps.prisma, { commit: deployedCommit(), now: deps.now() }));
}
