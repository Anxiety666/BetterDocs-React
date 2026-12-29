import { CATEGORIES, slotOfAutomation, type CategoryId } from './blueprint';
import type { InstallPlan } from './plan';

/**
 * Installation PROGRESSIVE (13.7.7, mise en service) : les automatisations sont activées par vagues, une catégorie après l'autre,
 * pour ne pas saturer le serveur Discord de notifications. Les salons et les réglages sont créés/enregistrés en une seule fois ;
 * seule l'ACTIVATION est étalée. Aucune vague n'active quoi que ce soit toute seule : chaque activation est un clic de l'administrateur.
 */
export interface InstallWave {
  id: CategoryId;
  order: number;
  label: string;
  /** Pourquoi cette vague arrive à cette place. */
  why: string;
  /** Durée d'observation conseillée avant la vague suivante (heures). */
  observeHours: number;
}

export const INSTALL_WAVES: readonly InstallWave[] = [
  {
    id: 'technique',
    order: 1,
    label: 'Technique (accès restreint)',
    why: 'Salon réservé : vous voyez d’abord que le bot publie bien, sans aucun bruit pour les membres.',
    observeHours: 24,
  },
  {
    id: 'info',
    order: 2,
    label: 'Informations du jeu',
    why: 'Données publiques, volume faible et prévisible.',
    observeHours: 48,
  },
  {
    id: 'operations',
    order: 3,
    label: 'Opérations',
    why: 'Rappels et comptes rendus liés à vos opérations : à activer quand le clan a pris l’habitude du site.',
    observeHours: 48,
  },
  {
    id: 'progression',
    order: 4,
    label: 'Progression',
    why: 'Annonces de niveaux et de défis : agréables mais fréquentes, donc après les essentielles.',
    observeHours: 48,
  },
  {
    id: 'communaute',
    order: 5,
    label: 'Communauté',
    why: 'Accueil, tickets, sondages : ils touchent directement les membres.',
    observeHours: 72,
  },
  {
    id: 'gestion',
    order: 6,
    label: 'Gestion du clan et finances',
    why: 'Bilans et alertes sensibles : seulement une fois les salons réservés vérifiés.',
    observeHours: 72,
  },
];

export const WAVE_IDS: readonly CategoryId[] = INSTALL_WAVES.map((w) => w.id);

/** Vague d'une automatisation (celle de la catégorie de son salon recommandé) ; `null` = aucune destination (« à décider »). */
export function waveOfAutomation(key: string): CategoryId | null {
  return slotOfAutomation(key)?.category ?? null;
}

export interface WaveSummary extends InstallWave {
  /** Automatisations de la vague qui seraient activées (état « prête »). */
  ready: string[];
  /** Déjà en place (rien à faire). */
  already: string[];
  /** Enregistrées désactivées par une application précédente : activables avec cette vague. */
  deferred: string[];
  /** Déjà activées. */
  active: string[];
  /** Bloquées ou à décider : jamais activées par la vague. */
  held: string[];
  /** Messages programmés par jour pour les automatisations prêtes (moyenne). */
  scheduledPerDay: number;
  /** Au plus par jour pour les vérifications à intervalle (seulement en cas d'alerte). */
  alertsMaxPerDay: number;
}

/** Résumé des vagues pour le plan montré à l'administrateur (lecture seule, aucun effet de bord). */
export function summarizeWaves(
  plan: Pick<InstallPlan, 'automations'>,
  state: { deferred?: readonly string[]; enabled?: readonly string[] } = {},
): WaveSummary[] {
  return INSTALL_WAVES.map((w) => {
    const inWave = plan.automations.filter((a) => waveOfAutomation(a.key) === w.id);
    const ready = inWave.filter((a) => a.state === 'ready');
    return {
      ...w,
      ready: ready.map((a) => a.key),
      already: inWave.filter((a) => a.state === 'already').map((a) => a.key),
      deferred: inWave.filter((a) => (state.deferred ?? []).includes(a.key)).map((a) => a.key),
      active: inWave.filter((a) => (state.enabled ?? []).includes(a.key)).map((a) => a.key),
      held: inWave.filter((a) => a.state === 'blocked' || a.state === 'decision').map((a) => a.key),
      scheduledPerDay: round1(ready.filter((a) => a.perDayKind === 'scheduled').reduce((n, a) => n + a.perDay, 0)),
      alertsMaxPerDay: round1(ready.filter((a) => a.perDayKind === 'max').reduce((n, a) => n + a.perDay, 0)),
    };
  }).filter((w) => w.ready.length + w.already.length + w.held.length > 0);
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** L'automatisation doit-elle être activée par cette application ? `waves` absent = tout (comportement historique). */
export function activatedByWaves(key: string, waves: readonly CategoryId[] | undefined): boolean {
  if (!waves) return true;
  const w = waveOfAutomation(key);
  return w !== null && waves.includes(w);
}

export const WAVE_LABEL: Record<CategoryId, string> = Object.fromEntries(
  (Object.keys(CATEGORIES) as CategoryId[]).map((id) => [id, INSTALL_WAVES.find((w) => w.id === id)?.label ?? CATEGORIES[id].label]),
) as Record<CategoryId, string>;
