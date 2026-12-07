/** Corrections financières (Phase 8.1) : actions, portées et textes. */
export const CORRECTION_SCOPES = ['MEMBER', 'BANK'] as const;
export type CorrectionScope = (typeof CORRECTION_SCOPES)[number];

/**
 * ADD     : nouvelle écriture (argent rapporté au joueur, ou recette/dépense de la banque), motif obligatoire.
 * REMOVE  : retrait PARTIEL d'un montant sur une écriture active (correction du montant à la baisse, jamais de montant négatif).
 * CANCEL  : annulation complète d'une écriture erronée (définitive ; une seule fois).
 * CORRECT : correction du montant, de la date et/ou du commentaire d'une écriture active.
 * REDO    : refaire correctement une écriture annulée (une seule reprise par écriture annulée, garantie par la base).
 */
export const CORRECTION_ACTIONS = ['ADD', 'REMOVE', 'CANCEL', 'CORRECT', 'REDO'] as const;
export type CorrectionAction = (typeof CORRECTION_ACTIONS)[number];

export const CORRECTION_LABELS: Record<CorrectionAction, string> = {
  ADD: 'Ajout',
  REMOVE: 'Retrait',
  CANCEL: 'Annulation',
  CORRECT: 'Correction',
  REDO: 'Reprise',
};

export const SCOPE_LABELS: Record<CorrectionScope, string> = {
  MEMBER: 'Comptabilité individuelle',
  BANK: 'Banque du clan',
};

export const CORRECTION_PAGE_SIZE = 25;
export const CORRECTION_MAX_PAGE = 200;
