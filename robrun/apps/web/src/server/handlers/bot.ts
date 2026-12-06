import 'server-only';
import { readBotStatus, sanitizeErrorMessage } from '@robrun/core';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';

/** GET /api/bot/status */
export async function handleBotStatus(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: ['bot.status.view'], userLimit: { name: 'bot-status', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  try {
    // Le message d'erreur est de nouveau nettoyé à la lecture (défense en profondeur : donnée écrite par un autre processus).
    return jsonResponse({ status: await readBotStatus(deps.prisma, (m) => sanitizeErrorMessage(m, [deps.config.botToken])) });
  } catch (error) {
    deps.logger.warn('État du bot illisible', { error });
    return apiError(503, 'etat_indisponible', "L'état du bot est momentanément illisible.");
  }
}
