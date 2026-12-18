/**
 * Modèles d'opération (données pures, importables par le navigateur).
 * Contenu ORGANISATIONNEL uniquement : rôles à répartir, questions à trancher, étapes de préparation.
 * Aucune mécanique du jeu, aucun chiffre, aucun lieu n'est affirmé ici : pour les faits, `knowledgeQuery` renvoie à l'encyclopédie.
 */
export const OPERATION_KINDS = [
  'heist',
  'gathering',
  'base',
  'transport',
  'exploration',
  'training',
  'wipe_prep',
  'community',
  'other',
] as const;
export type OperationKind = (typeof OPERATION_KINDS)[number];

export const KIND_LABEL: Record<OperationKind, string> = {
  heist: 'Braquage',
  gathering: 'Récolte de ressources',
  base: 'Préparation de base',
  transport: 'Transport',
  exploration: 'Exploration',
  training: 'Entraînement',
  wipe_prep: 'Préparation du Wipe',
  community: 'Activité communautaire',
  other: 'Autre',
};

export const OP_DIFFICULTIES = ['EASY', 'STANDARD', 'HARD', 'EXTREME'] as const;
export type OpDifficulty = (typeof OP_DIFFICULTIES)[number];
export const DIFFICULTY_LABEL: Record<OpDifficulty, string> = {
  EASY: 'Facile',
  STANDARD: 'Standard',
  HARD: 'Difficile',
  EXTREME: 'Extrême',
};

export interface OperationTemplate {
  key: OperationKind;
  label: string;
  summary: string;
  durationMinutes: number;
  difficulty: OpDifficulty;
  minParticipants: number | null;
  /** Objectif principal proposé (modifiable). */
  mainObjective: string;
  secondaryObjectives: string[];
  /** Cases de préparation d'équipe. */
  teamChecklist: string[];
  /** Cases que chaque membre coche pour lui-même. */
  personalChecklist: string[];
  prerequisites: string;
  briefing: string;
  /** Recherche à ouvrir dans l'encyclopédie pour les faits vérifiés (jamais recopiés ici). */
  knowledgeQuery: string;
}

const personal = ['Équipement vérifié', 'Disponible à l’heure de rendez-vous', 'Briefing lu'];

export const OPERATION_TEMPLATES: readonly OperationTemplate[] = [
  {
    key: 'heist',
    label: 'Braquage',
    summary: 'Une cible, une équipe, des rôles répartis à l’avance.',
    durationMinutes: 90,
    difficulty: 'HARD',
    minParticipants: 3,
    mainObjective: 'Mener le braquage à son terme avec toute l’équipe',
    secondaryObjectives: ['Revenir avec le matériel de l’équipe', 'Noter ce qui a bloqué pour le débriefing'],
    teamChecklist: ['Cible choisie', 'Rôles répartis', 'Point de rendez-vous annoncé', 'Plan de repli décidé', 'Équipement commun réuni'],
    personalChecklist: personal,
    prerequisites: 'À renseigner selon la cible choisie (consulter l’encyclopédie).',
    briefing: 'Cible : …\nRendez-vous : …\nRôles : …\nPlan de repli : …',
    knowledgeQuery: 'braquage',
  },
  {
    key: 'gathering',
    label: 'Récolte de ressources',
    summary: 'Sortie collective pour réunir ce qui manque au clan.',
    durationMinutes: 120,
    difficulty: 'STANDARD',
    minParticipants: 2,
    mainObjective: 'Réunir les ressources visées',
    secondaryObjectives: ['Partager la liste de ce qui a été récolté'],
    teamChecklist: ['Ressources visées listées', 'Zone choisie', 'Transport prévu', 'Lieu de dépôt décidé'],
    personalChecklist: personal,
    prerequisites: '',
    briefing: 'Ressources visées : …\nZone : …\nDépôt : …',
    knowledgeQuery: 'ressources',
  },
  {
    key: 'base',
    label: 'Préparation de base',
    summary: 'Construire, réparer ou sécuriser la base du clan.',
    durationMinutes: 120,
    difficulty: 'STANDARD',
    minParticipants: 2,
    mainObjective: 'Terminer les travaux prévus sur la base',
    secondaryObjectives: ['Lister ce qui reste à faire'],
    teamChecklist: ['Travaux listés', 'Matériaux réunis', 'Responsable de chantier désigné'],
    personalChecklist: personal,
    prerequisites: '',
    briefing: 'Travaux : …\nMatériaux : …\nResponsable : …',
    knowledgeQuery: 'base',
  },
  {
    key: 'transport',
    label: 'Transport',
    summary: 'Déplacer du matériel ou des membres d’un point à un autre.',
    durationMinutes: 60,
    difficulty: 'STANDARD',
    minParticipants: 2,
    mainObjective: 'Livrer tout ce qui doit être transporté',
    secondaryObjectives: [],
    teamChecklist: ['Départ et arrivée décidés', 'Véhicules affectés', 'Chargement réparti'],
    personalChecklist: personal,
    prerequisites: '',
    briefing: 'Départ : …\nArrivée : …\nVéhicules : …',
    knowledgeQuery: 'véhicules',
  },
  {
    key: 'exploration',
    label: 'Exploration',
    summary: 'Découvrir une zone ou repérer un lieu.',
    durationMinutes: 90,
    difficulty: 'STANDARD',
    minParticipants: null,
    mainObjective: 'Explorer la zone prévue',
    secondaryObjectives: ['Noter ce qui mérite une opération dédiée'],
    teamChecklist: ['Zone choisie', 'Point de rendez-vous annoncé'],
    personalChecklist: personal,
    prerequisites: '',
    briefing: 'Zone : …\nObjectif : …',
    knowledgeQuery: 'carte',
  },
  {
    key: 'training',
    label: 'Entraînement',
    summary: 'Pratiquer ensemble, accueillir les nouveaux.',
    durationMinutes: 60,
    difficulty: 'EASY',
    minParticipants: null,
    mainObjective: 'Pratiquer les points travaillés',
    secondaryObjectives: ['Accueillir les nouveaux membres'],
    teamChecklist: ['Thèmes de l’entraînement choisis', 'Formateur désigné'],
    personalChecklist: ['Disponible à l’heure de rendez-vous'],
    prerequisites: '',
    briefing: 'Thèmes : …\nFormateur : …',
    knowledgeQuery: 'débuter',
  },
  {
    key: 'wipe_prep',
    label: 'Préparation du Wipe',
    summary: 'Se mettre d’accord avant le départ collectif.',
    durationMinutes: 60,
    difficulty: 'STANDARD',
    minParticipants: null,
    mainObjective: 'Partir au Wipe avec un plan commun',
    secondaryObjectives: ['Répartir les responsabilités de début de partie'],
    teamChecklist: ['Serveur et région confirmés', 'Équipes de départ formées', 'Objectifs de départ décidés', 'Responsabilités réparties'],
    personalChecklist: ['Disponibilité confirmée pour le départ', 'Briefing lu'],
    prerequisites: '',
    briefing: 'Serveur : …\nObjectifs de départ : …\nÉquipes : …',
    knowledgeQuery: 'wipe',
  },
  {
    key: 'community',
    label: 'Activité communautaire',
    summary: 'Un moment pour se retrouver, sans enjeu.',
    durationMinutes: 90,
    difficulty: 'EASY',
    minParticipants: null,
    mainObjective: 'Passer un bon moment ensemble',
    secondaryObjectives: [],
    teamChecklist: [],
    personalChecklist: [],
    prerequisites: '',
    briefing: '',
    knowledgeQuery: '',
  },
  {
    key: 'other',
    label: 'Autre',
    summary: 'Opération libre, rien de prérempli.',
    durationMinutes: 90,
    difficulty: 'STANDARD',
    minParticipants: null,
    mainObjective: '',
    secondaryObjectives: [],
    teamChecklist: [],
    personalChecklist: [],
    prerequisites: '',
    briefing: '',
    knowledgeQuery: '',
  },
];

export const templateOf = (key: string | null | undefined): OperationTemplate | null =>
  OPERATION_TEMPLATES.find((t) => t.key === key) ?? null;
export const isOperationKind = (k: string): k is OperationKind => (OPERATION_KINDS as readonly string[]).includes(k);
export const isDifficulty = (k: string): k is OpDifficulty => (OP_DIFFICULTIES as readonly string[]).includes(k);

export const LIFECYCLES = ['DRAFT', 'PLANNED', 'REGISTRATION', 'READY', 'IN_PROGRESS', 'DONE', 'CANCELLED'] as const;
export type Lifecycle = (typeof LIFECYCLES)[number];
export const LIFECYCLE_LABEL: Record<Lifecycle, string> = {
  DRAFT: 'Brouillon',
  PLANNED: 'Planifiée',
  REGISTRATION: 'Inscriptions ouvertes',
  READY: 'Prête',
  IN_PROGRESS: 'En cours',
  DONE: 'Terminée',
  CANCELLED: 'Annulée',
};
/** Transitions autorisées (manuelles). L'annulation passe par `cancelEvent` ; DONE exige que l'opération ait commencé. */
const NEXT: Record<Lifecycle, readonly Lifecycle[]> = {
  DRAFT: ['PLANNED', 'REGISTRATION'],
  PLANNED: ['DRAFT', 'REGISTRATION', 'READY'],
  REGISTRATION: ['PLANNED', 'READY'],
  READY: ['REGISTRATION', 'IN_PROGRESS'],
  IN_PROGRESS: ['DONE'],
  DONE: [],
  CANCELLED: [],
};
export const canTransition = (from: Lifecycle, to: Lifecycle): boolean => NEXT[from].includes(to);
export const nextLifecycles = (from: Lifecycle): readonly Lifecycle[] => NEXT[from];

// ------------------------------------------------------------------------------------------------ créneaux communs (déclarés)
export interface DeclaredSlot {
  userId: string;
  /** 1 = lundi … 7 = dimanche */
  weekday: number;
  startMinute: number;
  endMinute: number;
}
export interface BestSlot {
  weekday: number;
  startMinute: number;
  endMinute: number;
  count: number;
  userIds: string[];
}
/**
 * Meilleurs créneaux d'après les créneaux hebdomadaires DÉCLARÉS (jamais déduits d'une présence Discord).
 * Pas de 30 min ; une fenêtre doit durer au moins `minMinutes`. Tri : plus de membres d'abord, puis plus tôt dans la semaine.
 */
export function bestSlots(slots: readonly DeclaredSlot[], minMinutes = 60, limit = 5): BestSlot[] {
  const step = 30;
  const out: BestSlot[] = [];
  for (let wd = 1; wd <= 7; wd++) {
    const day = slots.filter((s) => s.weekday === wd);
    let run: { start: number; users: string[] } | null = null;
    const flush = (end: number) => {
      if (run && run.users.length > 0 && end - run.start >= minMinutes)
        out.push({ weekday: wd, startMinute: run.start, endMinute: end, count: run.users.length, userIds: run.users });
      run = null;
    };
    for (let t = 0; t < 1440; t += step) {
      const users = [...new Set(day.filter((s) => s.startMinute <= t && s.endMinute >= t + step).map((s) => s.userId))].sort();
      if (users.length === 0) {
        flush(t);
        continue;
      }
      if (run?.users.join() === users.join()) continue;
      flush(t);
      run = { start: t, users };
    }
    flush(1440);
  }
  return out.sort((a, b) => b.count - a.count || a.weekday - b.weekday || a.startMinute - b.startMinute).slice(0, limit);
}

export const WEEKDAY_LABEL = ['', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'] as const;
export const formatMinute = (m: number): string => `${String(Math.floor(m / 60)).padStart(2, '0')}h${String(m % 60).padStart(2, '0')}`;

// ------------------------------------------------------------------------------------------------ besoins en équipement
export interface PlanLoadoutLine {
  assetId: string;
  label: string;
  quantity: number;
  perMember: boolean;
  alternative?: string | null;
}
export interface NeedLine {
  assetId: string;
  label: string;
  needed: number;
  available: number;
  missing: number;
  alternative: string | null;
}
/** Besoin = quantité × (participants si « par membre ») ; disponible = somme déclarée par les membres retenus. Aucune valeur inventée. */
export function equipmentNeeds(
  lines: readonly PlanLoadoutLine[],
  memberCount: number,
  gear: readonly { assetId: string; quantity: number }[],
): NeedLine[] {
  const have = new Map<string, number>();
  for (const g of gear) have.set(g.assetId, (have.get(g.assetId) ?? 0) + g.quantity);
  return lines.map((l) => {
    const needed = l.quantity * (l.perMember ? Math.max(memberCount, 1) : 1);
    const available = have.get(l.assetId) ?? 0;
    return {
      assetId: l.assetId,
      label: l.label,
      needed,
      available,
      missing: Math.max(needed - available, 0),
      alternative: l.alternative ?? null,
    };
  });
}

/** Préparation 0..100 : moyenne de l'équipe cochée, de l'équipement couvert et de l'effectif minimal ; null si rien n'est mesurable. */
export function readinessScore(p: {
  teamDone: number;
  teamTotal: number;
  needs: readonly NeedLine[];
  rosterCount: number;
  minParticipants: number | null;
}): number | null {
  const parts: number[] = [];
  if (p.teamTotal > 0) parts.push(p.teamDone / p.teamTotal);
  const needTotal = p.needs.reduce((a, n) => a + n.needed, 0);
  if (needTotal > 0) parts.push(p.needs.reduce((a, n) => a + Math.min(n.available, n.needed), 0) / needTotal);
  if (p.minParticipants) parts.push(Math.min(p.rosterCount / p.minParticipants, 1));
  if (parts.length === 0) return null;
  return Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 100);
}
export type ReadinessState = 'unknown' | 'low' | 'partial' | 'ready';
export const readinessState = (s: number | null): ReadinessState =>
  s === null ? 'unknown' : s >= 90 ? 'ready' : s >= 50 ? 'partial' : 'low';
export const READINESS_LABEL: Record<ReadinessState, string> = {
  unknown: 'À évaluer',
  low: 'À préparer',
  partial: 'En préparation',
  ready: 'Prête',
};
