import type { CorrectionAction, CorrectionScope } from './constants';

/** Demande de correction (aperçu ET exécution : mêmes champs ; le motif est toujours obligatoire). */
export interface CorrectionInput {
  scope: CorrectionScope;
  action: CorrectionAction;
  /** Membre concerné (portée MEMBER, ajout) ; déduit de l'écriture pour les autres actions. */
  memberDiscordId?: string | undefined;
  /** Écriture visée (CANCEL / CORRECT / REMOVE / REDO). */
  targetId?: string | undefined;
  /** Version attendue de l'écriture visée (contrôle de concurrence). */
  expectedVersion?: number | undefined;
  /** ADD / REDO / CORRECT : montant final ; REMOVE : montant à RETIRER. */
  amount?: unknown;
  occurredAt?: Date | undefined;
  comment?: string | null | undefined;
  /** Portée BANK, ajout/reprise : catégorie et sens. */
  categoryId?: string | undefined;
  entryKind?: 'INCOME' | 'EXPENSE' | undefined;
  /** Catégorie d'argent d'une contribution individuelle (rapporté / dépensé) pour un ajout. */
  contributionKind?: 'CONTRIBUTION' | 'EXPENSE' | undefined;
  reason: string;
}

export interface CorrectionEffect {
  /** Montant avant / après de l'écriture visée (null si elle n'existe pas encore ou n'existe plus). */
  before: string | null;
  after: string | null;
  /** Variation de ce qui est compté pour le joueur (rapporté / dépensé) ou pour la banque (recettes / dépenses), chaîne signée. */
  delta: string;
}

export interface CorrectionPreview {
  scope: CorrectionScope;
  action: CorrectionAction;
  member: { discordId: string; name: string } | null;
  target: { id: string; kind: string; amount: string; occurredAt: string; status: 'ACTIVE' | 'CANCELLED'; version: number } | null;
  effect: CorrectionEffect;
  /** Effet sur le joueur (portée MEMBER) : avant/après. */
  memberFigures: { earnedBefore: string; earnedAfter: string; spentBefore: string; spentAfter: string } | null;
  /**
   * Solde de la banque : DÉRIVÉ des opérations (règle métier de la phase 5). Une correction de la comptabilité individuelle le fait donc
   * varier mécaniquement ; l'aperçu l'indique. Null si la banque n'est pas initialisée dans la session.
   */
  bank: { balanceBefore: string; balanceAfter: string; derivedFromMemberLedger: boolean } | null;
  /** Texte de synthèse en français, montré avant la confirmation. */
  summary: string;
  warnings: string[];
}
