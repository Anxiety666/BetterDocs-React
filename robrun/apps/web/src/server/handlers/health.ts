import 'server-only';
import type { Deps } from '../deps';
import { rateLimit } from '../rate-limit';
import { clientIp, ipLimit } from '../security';

/**
 * GET /api/health — sonde publique (Docker, supervision, commande `npm run doctor`).
 * Ne révèle RIEN : ni version, ni configuration, ni message d'erreur. 200 = le site répond ET la base est joignable.
 */
export async function handleHealth(deps: Deps, req: Request): Promise<Response> {
  const headers = { 'cache-control': 'no-store', 'content-type': 'application/json; charset=utf-8' };
  const ip = clientIp(req, deps.config);
  if (!(await rateLimit(deps, `health:${ip}`, ipLimit(ip, 120), 60_000)).allowed) {
    return new Response(JSON.stringify({ status: 'limite' }), { status: 429, headers: { ...headers, 'retry-after': '30' } });
  }
  try {
    await deps.prisma.$queryRaw`SELECT 1`;
    return new Response(JSON.stringify({ status: 'ok' }), { status: 200, headers });
  } catch (error) {
    deps.logger.error('Sonde de santé : base injoignable', { error });
    return new Response(JSON.stringify({ status: 'indisponible' }), { status: 503, headers });
  }
}
