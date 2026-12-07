import { Prisma, type PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { MAX_CONTRIBUTION_AMOUNT } from '../contributions/amount';
import { validateComment, validateReason, type Issue } from '../contributions/service';
import { parseDeclaredAmount } from './amount';
import type { TreasuryActor } from './categories';
import { resolveSessionId } from '../sessions/active';
import { getCurrentInitialization } from './initialization';
import { lockTreasury } from './lock';
import { computeBalance } from './summary';

/**
 * Rapprochement de la caisse (autorité : `treasury.reconcile`) : le fondateur compare le solde CALCULÉ par le site avec l'argent réellement
 * disponible en jeu (qu'il lit lui-même : le site n'a aucun moyen de le connaître). Un écart n'est JAMAIS corrigé en silence :
 *  - l'aperçu n'écrit rien ;
 *  - le constat est enregistré (ajout seul) avec le solde calculé et l'écart ;
 *  - une régularisation est une opération DISTINCTE (`ADJUSTMENT`), avec un motif obligatoire, immuable ; l'historique n'est pas modifié.
 */

export type GapDirection = 'equal' | 'game_higher' | 'site_higher';

export interface ReconciliationPreview {
  declared: string;
  computed: string;
  /** `declared − computed` (signé). */
  gap: string;
  direction: GapDirection;
}

const directionOf = (gap: bigint): GapDirection => (gap === 0n ? 'equal' : gap > 0n ? 'game_higher' : 'site_higher');

export type PreviewResult =
  { ok: true; preview: ReconciliationPreview } | { ok: false; code: 'not_initialized' } | { ok: false; code: 'invalid'; issues: Issue[] };

/** Compare un montant déclaré au solde calculé. N'écrit rien. */
export async function previewReconciliation(prisma: PrismaClient, p: { declared: unknown }): Promise<PreviewResult> {
  const declared = parseDeclaredAmount(p.declared);
  if (!declared.ok) return { ok: false, code: 'invalid', issues: [{ field: 'declaredAmount', message: declared.message }] };
  const cur = await computeBalance(prisma);
  if (!cur) return { ok: false, code: 'not_initialized' };
  const gap = BigInt(declared.value) - cur.balance;
  return {
    ok: true,
    preview: { declared: declared.value, computed: cur.balance.toString(), gap: gap.toString(), direction: directionOf(gap) },
  };
}

export interface ReconciliationDto {
  id: string;
  declaredAmount: string;
  computedAmount: string;
  gapAmount: string;
  direction: GapDirection;
  note: string | null;
  regularized: boolean;
  adjustmentEntryId: string | null;
  /** Motif de la régularisation (copie de l'opération distincte). */
  reason: string | null;
  recordedAt: string;
  recordedBy: string;
}

type Row = Prisma.TreasuryReconciliationGetPayload<{ include: { adjustmentEntry: { select: { comment: true } } } }>;

const toDto = (r: Row): ReconciliationDto => ({
  id: r.id,
  declaredAmount: r.declaredAmount.toFixed(0),
  computedAmount: r.computedAmount.toFixed(0),
  gapAmount: r.gapAmount.toFixed(0),
  direction: directionOf(BigInt(r.gapAmount.toFixed(0))),
  note: r.note,
  regularized: r.adjustmentEntryId !== null,
  adjustmentEntryId: r.adjustmentEntryId,
  reason: r.adjustmentEntry?.comment ?? null,
  recordedAt: r.createdAt.toISOString(),
  recordedBy: r.createdByName,
});

export async function listReconciliations(prisma: PrismaClient, limit = 20, sessionId?: string): Promise<ReconciliationDto[]> {
  const rows = await prisma.treasuryReconciliation.findMany({
    where: { sessionId: await resolveSessionId(prisma, sessionId) },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: Math.min(Math.max(limit, 1), 100),
    include: { adjustmentEntry: { select: { comment: true } } },
  });
  return rows.map(toDto);
}

export type ReconcileResult =
  | { ok: true; reconciliation: ReconciliationDto; duplicate: boolean }
  | { ok: false; code: 'not_initialized' | 'key_conflict' | 'no_gap' | 'gap_too_large' }
  | { ok: false; code: 'balance_changed'; computed: string }
  | { ok: false; code: 'invalid'; issues: Issue[] };

/**
 * Enregistre un constat. `expectedComputed` = solde calculé que l'utilisateur a vu à l'aperçu : si le solde a changé entre-temps, rien n'est
 * enregistré (`balance_changed`) pour qu'une régularisation ne corrige jamais un écart périmé. `regularize` crée l'opération distincte ;
 * le motif est alors obligatoire (5 à 300 caractères). Sans `regularize`, l'écart est documenté mais le solde reste inchangé.
 */
export async function reconcileTreasury(
  prisma: PrismaClient,
  p: {
    actor: TreasuryActor;
    declaredAmount: unknown;
    expectedComputed: string;
    regularize: boolean;
    reason?: string | null | undefined;
    note?: string | null | undefined;
    idempotencyKey: string;
    now: Date;
  },
): Promise<ReconcileResult> {
  const issues: Issue[] = [];
  const declared = parseDeclaredAmount(p.declaredAmount);
  if (!declared.ok) issues.push({ field: 'declaredAmount', message: declared.message });
  if (!/^-?\d{1,30}$/.test(p.expectedComputed)) issues.push({ field: 'expectedComputed', message: 'Solde attendu invalide.' });
  const note = validateComment(p.note);
  if (note.issue) issues.push({ field: 'note', message: note.issue.message.replace('Le commentaire', 'La note') });
  let reason = '';
  if (p.regularize) {
    const r = validateReason(p.reason ?? '');
    if (r.issue) issues.push({ field: 'reason', message: 'Le motif de la régularisation est obligatoire (5 à 300 caractères).' });
    else reason = r.value;
  }
  if (issues.length > 0 || !declared.ok) return { ok: false, code: 'invalid', issues };

  const replay = async (): Promise<ReconcileResult | null> => {
    const ex = await prisma.treasuryReconciliation.findUnique({
      where: { createdByDiscordId_idempotencyKey: { createdByDiscordId: p.actor.discordId, idempotencyKey: p.idempotencyKey } },
      include: { adjustmentEntry: { select: { comment: true } } },
    });
    if (!ex) return null;
    const same = ex.declaredAmount.toFixed(0) === declared.value && (ex.adjustmentEntryId !== null) === p.regularize;
    return same ? { ok: true, reconciliation: toDto(ex), duplicate: true } : { ok: false, code: 'key_conflict' };
  };
  const already = await replay();
  if (already) return already;

  try {
    return await prisma.$transaction(async (tx) => {
      await lockTreasury(tx);
      const init = await getCurrentInitialization(tx);
      if (!init) return { ok: false, code: 'not_initialized' } as const;
      const cur = await computeBalance(tx);
      if (!cur) return { ok: false, code: 'not_initialized' } as const;
      if (cur.balance.toString() !== p.expectedComputed)
        return { ok: false, code: 'balance_changed', computed: cur.balance.toString() } as const;
      const gap = BigInt(declared.value) - cur.balance;
      let adjustmentEntryId: string | null = null;
      if (p.regularize) {
        if (gap === 0n) return { ok: false, code: 'no_gap' } as const;
        const abs = gap < 0n ? -gap : gap;
        if (abs > MAX_CONTRIBUTION_AMOUNT) return { ok: false, code: 'gap_too_large' } as const;
        // La régularisation est datée de maintenant (jamais avant l'initialisation, sinon elle ne serait pas comptée).
        const occurredAt = p.now.getTime() >= init.effectiveAt.getTime() ? p.now : init.effectiveAt;
        const adj = await tx.treasuryEntry.create({
          data: {
            kind: 'ADJUSTMENT',
            direction: gap > 0n ? 'IN' : 'OUT',
            amount: abs.toString(),
            originalAmount: abs.toString(),
            occurredAt,
            comment: reason,
            idempotencyKey: p.idempotencyKey,
            recordedByDiscordId: p.actor.discordId,
            recordedByName: p.actor.username.slice(0, 100),
            recordedAt: p.now,
            source: p.actor.via ?? 'site',
          },
        });
        adjustmentEntryId = adj.id;
      }
      const row = await tx.treasuryReconciliation.create({
        data: {
          declaredAmount: declared.value,
          computedAmount: cur.balance.toString(),
          gapAmount: gap.toString(),
          note: note.value,
          adjustmentEntryId,
          idempotencyKey: p.idempotencyKey,
          createdByDiscordId: p.actor.discordId,
          createdByName: p.actor.username.slice(0, 100),
          createdAt: p.now,
        },
        include: { adjustmentEntry: { select: { comment: true } } },
      });
      await writeAudit(tx, {
        category: 'SYSTEM',
        action: adjustmentEntryId ? 'treasury.regularized' : 'treasury.reconciled',
        actorDiscordId: p.actor.discordId,
        actorName: p.actor.username,
        targetType: 'treasury_reconciliation',
        targetId: row.id,
        details: adjustmentEntryId
          ? { reconciliationId: row.id, entryId: adjustmentEntryId }
          : { reconciliationId: row.id, gap: gap === 0n ? 'none' : 'documented' },
        ip: p.actor.ip ?? null,
      });
      return { ok: true, reconciliation: toDto(row), duplicate: false } as const;
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      const raced = await replay();
      if (raced) return raced;
    }
    throw e;
  }
}
