import 'server-only';
import type { Deps } from '../deps';
import { guardApi, jsonResponse } from '../guard';
import { buildDashboard } from '../services/dashboard';

/** GET /api/dashboard — chaque bloc n'est calculé que si le lecteur détient la permission correspondante. */
export async function handleDashboard(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['dashboard.view'],
    consider: ['members.view', 'audit.view', 'bot.status.view', 'announcements.view'],
    userLimit: { name: 'dashboard', limit: 60, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const data = await buildDashboard(deps.prisma, { permissions: g.ctx.permissions, roleIds: g.ctx.roleIds }, deps.now(), (error) =>
    deps.logger.warn('Bloc du tableau de bord indisponible', { error }),
  );
  return jsonResponse({ ...data, generatedAt: deps.now().toISOString() });
}
