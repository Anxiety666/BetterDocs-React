import { MODULES } from '../academy/content';
import { TRACKS } from '../academy/tracks';
import type { MetricKey } from './catalog';

/**
 * Plafond RÉEL d'une mesure avec le contenu livré aujourd'hui (null = non borné par du contenu : ancienneté, opérations…).
 * Un palier au-dessus du plafond est « à venir » : il nécessite du nouveau contenu, il n'est jamais suggéré comme atteignable.
 */
export function metricCeiling(m: MetricKey): number | null {
  switch (m) {
    case 'academy_modules':
      return MODULES.length;
    case 'academy_quiz_pass':
    case 'academy_quiz_perfect':
      return MODULES.filter((x) => x.quiz.length > 0).length;
    case 'academy_tracks':
      return TRACKS.length;
    case 'all_tracks_done':
    case 'fast_start':
      return 1;
    case 'level':
      return 100;
    case 'academy_proposals':
    case 'challenges_completed':
    case 'contributions_validated':
    case 'departures_attended':
    case 'events_attended':
    case 'goals_helped':
    case 'ops_best_week':
    case 'seasons_played':
    case 'tenure_days':
    case 'weeks_active':
      return null;
  }
}
