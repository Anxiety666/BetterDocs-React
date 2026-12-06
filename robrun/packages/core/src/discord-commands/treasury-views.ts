import { resolvePeriod } from '../contributions/period';
import { getTreasurySummary, type TreasurySummary } from '../treasury/summary';
import type { CommandEnv } from './authorize';
import type { DiscordPeriod } from './views';

/**
 * `/banque` : MÊME service que la page Banque du site (`getTreasurySummary`) ; la permission `treasury.view` est exigée par
 * `authorizeCommand`. Aucun historique, aucun motif, aucun commentaire : seulement des totaux (l'historique reste sur le site).
 */
export async function bankData(env: CommandEnv, p: { period: DiscordPeriod }): Promise<TreasurySummary> {
  const now = env.now();
  const period = resolvePeriod({ kind: p.period, now });
  if (!period.ok) throw new Error(period.message); // jamais atteint : périodes fixes
  return getTreasurySummary(env.prisma, { period: period.period, now });
}
