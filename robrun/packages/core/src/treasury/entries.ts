import { Prisma, type PrismaClient } from '@robrun/db';
import { enqueueFinancialNotification } from '../finance-notifications/enqueue';
import { writeAudit } from '../audit';
import { parseAmount } from '../contributions/amount';
import { validateComment, validateContributionDate, validateReason, type Issue } from '../contributions/service';
import type { TreasuryActor } from './categories';
import type { TreasuryDirectionName, TreasuryEntryKindName } from './constants';
import { getCurrentInitialization } from './initialization';
import { lockTreasury } from './lock';

/** Opérations collectives de la caisse : recettes et dépenses INDÉPENDANTES des finances individuelles des joueurs. */

export interface EntryRevisionDto {
  kind: 'CORRECTED' | 'CANCELLED';
  version: number;
  previousAmount: string;
  newAmount: string | null;
  previousOccurredAt: string;
  newOccurredAt: string | null;
  previousComment: string | null;
  newComment: string | null;
  previousCategory: string | null;
  newCategory: string | null;
  reason: string;
  by: string;
  at: string;
}

export interface TreasuryEntryDto {
  id: string;
  kind: TreasuryEntryKindName;
  direction: TreasuryDirectionName;
  categoryId: string | null;
  categoryName: string | null;
  amount: string;
  originalAmount: string;
  occurredAt: string;
  comment: string | null;
  status: 'ACTIVE' | 'CANCELLED';
  version: number;
  recordedAt: string;
  recordedBy: string;
  source: string;
  lastModifiedAt: string | null;
  lastModifiedBy: string | null;
  revisions: EntryRevisionDto[];
}

type EntryRow = Prisma.TreasuryEntryGetPayload<{ include: { category: true; revisions: true } }>;
const dec = (v: Prisma.Decimal): string => v.toFixed(0);

export function toEntryDto(e: EntryRow, names: ReadonlyMap<string, string>): TreasuryEntryDto {
  const nameOf = (id: string | null) => (id ? (names.get(id) ?? null) : null);
  return {
    id: e.id,
    kind: e.kind,
    direction: e.direction,
    categoryId: e.categoryId,
    categoryName: e.category?.name ?? null,
    amount: dec(e.amount),
    originalAmount: dec(e.originalAmount),
    occurredAt: e.occurredAt.toISOString(),
    comment: e.comment,
    status: e.status,
    version: e.version,
    recordedAt: e.recordedAt.toISOString(),
    recordedBy: e.recordedByName,
    source: e.source,
    lastModifiedAt: e.lastModifiedAt?.toISOString() ?? null,
    lastModifiedBy: e.lastModifiedBy,
    revisions: e.revisions
      .slice()
      .sort((a, b) => a.version - b.version)
      .map((r) => ({
        kind: r.kind,
        version: r.version,
        previousAmount: dec(r.previousAmount),
        newAmount: r.newAmount ? dec(r.newAmount) : null,
        previousOccurredAt: r.previousOccurredAt.toISOString(),
        newOccurredAt: r.newOccurredAt?.toISOString() ?? null,
        previousComment: r.previousComment,
        newComment: r.newComment,
        previousCategory: nameOf(r.previousCategoryId),
        newCategory: nameOf(r.newCategoryId),
        reason: r.reason,
        by: r.byName,
        at: r.at.toISOString(),
      })),
  };
}

async function categoryNames(prisma: Pick<PrismaClient, 'treasuryCategory'>): Promise<Map<string, string>> {
  return new Map((await prisma.treasuryCategory.findMany({ select: { id: true, name: true } })).map((c) => [c.id, c.name]));
}

export async function getTreasuryEntry(prisma: PrismaClient, id: string): Promise<TreasuryEntryDto | null> {
  const row = await prisma.treasuryEntry.findUnique({ where: { id }, include: { category: true, revisions: true } });
  return row ? toEntryDto(row, await categoryNames(prisma)) : null;
}

const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

export type RecordEntryResult =
  | { ok: true; entry: TreasuryEntryDto; duplicate: boolean }
  | { ok: false; code: 'not_initialized' | 'category_invalid' | 'key_conflict' }
  | { ok: false; code: 'invalid'; issues: Issue[] };

/**
 * Enregistre une recette ou une dépense collective (autorisation vérifiée par l'appelant). La caisse doit être initialisée (sinon la date
 * de départ du calcul serait inconnue). Anti-doublon : `idempotencyKey` unique par auteur (même clé + mêmes données = même opération).
 * La catégorie doit exister, être active et aller dans le même sens que l'opération.
 */
export async function recordTreasuryEntry(
  prisma: PrismaClient,
  p: {
    actor: TreasuryActor;
    kind: 'INCOME' | 'EXPENSE';
    categoryId: string;
    input: { amount: unknown; occurredAt: Date; comment?: string | null | undefined };
    idempotencyKey: string;
    now: Date;
    /** Exécuté DANS la transaction, juste après la création (ex. trace d'un ajout ou d'une reprise) : tout échec annule l'écriture. */
    inTransaction?: (tx: Prisma.TransactionClient, row: { id: string; sessionId: string | null }) => Promise<void>;
  },
): Promise<RecordEntryResult> {
  const issues: Issue[] = [];
  const amount = parseAmount(p.input.amount);
  if (!amount.ok) issues.push({ field: 'amount', message: amount.message });
  const date = validateContributionDate(p.input.occurredAt, p.now);
  if (date) issues.push({ field: 'occurredAt', message: date.message });
  const comment = validateComment(p.input.comment);
  if (comment.issue) issues.push(comment.issue);
  if (issues.length > 0 || !amount.ok) return { ok: false, code: 'invalid', issues };
  const direction: TreasuryDirectionName = p.kind === 'INCOME' ? 'IN' : 'OUT';
  const source = p.actor.via ?? 'site';

  const replay = async (): Promise<RecordEntryResult | null> => {
    const ex = await prisma.treasuryEntry.findUnique({
      where: { recordedByDiscordId_idempotencyKey: { recordedByDiscordId: p.actor.discordId, idempotencyKey: p.idempotencyKey } },
      include: { category: true, revisions: true },
    });
    if (!ex) return null;
    const same =
      ex.kind === p.kind &&
      ex.categoryId === p.categoryId &&
      dec(ex.originalAmount) === amount.value &&
      ex.occurredAt.getTime() === p.input.occurredAt.getTime() &&
      (ex.comment ?? null) === comment.value;
    return same ? { ok: true, entry: toEntryDto(ex, await categoryNames(prisma)), duplicate: true } : { ok: false, code: 'key_conflict' };
  };
  const already = await replay();
  if (already) return already;

  try {
    return await prisma.$transaction(async (tx) => {
      await lockTreasury(tx);
      if (!(await getCurrentInitialization(tx))) return { ok: false, code: 'not_initialized' } as const;
      const category = await tx.treasuryCategory.findUnique({ where: { id: p.categoryId } });
      if (!category || !category.active || category.direction !== direction) return { ok: false, code: 'category_invalid' } as const;
      const row = await tx.treasuryEntry.create({
        data: {
          kind: p.kind,
          direction,
          categoryId: category.id,
          amount: amount.value,
          originalAmount: amount.value,
          occurredAt: p.input.occurredAt,
          comment: comment.value,
          idempotencyKey: p.idempotencyKey,
          recordedByDiscordId: p.actor.discordId,
          recordedByName: p.actor.username.slice(0, 100),
          recordedAt: p.now,
          source,
        },
        include: { category: true, revisions: true },
      });
      if (p.inTransaction) await p.inTransaction(tx, { id: row.id, sessionId: row.sessionId });
      // Notification Discord en file DANS la transaction (idempotente ; jamais d'appel à Discord ici).
      await enqueueFinancialNotification(tx, {
        sourceType: 'TREASURY',
        sourceId: row.id,
        eventKey: `C:${row.id}`,
        eventKind: 'CREATED',
        kind: row.kind,
        sessionId: row.sessionId,
      });
      await writeAudit(tx, {
        category: 'SYSTEM',
        action: 'treasury.entry_created',
        actorDiscordId: p.actor.discordId,
        actorName: p.actor.username,
        targetType: 'treasury_entry',
        targetId: row.id,
        details: p.actor.via ? { kind: p.kind, via: p.actor.via } : { kind: p.kind },
        ip: p.actor.ip ?? null,
      });
      return { ok: true, entry: toEntryDto(row, new Map([[category.id, category.name]])), duplicate: false } as const;
    });
  } catch (e) {
    if (isUnique(e)) {
      const raced = await replay();
      if (raced) return raced;
    }
    throw e;
  }
}

// ------------------------------------------------------------------------------------------------------ corrections

export type ReviseEntryResult =
  | { ok: true; entry: TreasuryEntryDto }
  | { ok: false; code: 'not_found' | 'cancelled' | 'adjustment_immutable' | 'category_invalid' | 'archived' }
  | { ok: false; code: 'conflict'; current: TreasuryEntryDto | null }
  | { ok: false; code: 'invalid'; issues: Issue[] };

class Rollback extends Error {}

interface ReviseParams {
  actor: TreasuryActor;
  entryId: string;
  expectedVersion: number;
  reason: string;
  now: Date;
}
interface Changes {
  amount?: unknown;
  occurredAt?: Date | undefined;
  comment?: string | null | undefined;
  categoryId?: string | undefined;
}

async function revise(
  prisma: PrismaClient,
  p: ReviseParams,
  kind: 'CORRECTED' | 'CANCELLED',
  changes: Changes,
): Promise<ReviseEntryResult> {
  const reason = validateReason(p.reason);
  const issues: Issue[] = [];
  if (reason.issue) issues.push(reason.issue);
  let amount: string | undefined;
  let comment: { value: string | null } | undefined;
  if (kind === 'CORRECTED') {
    if (changes.amount !== undefined) {
      const a = parseAmount(changes.amount);
      if (!a.ok) issues.push({ field: 'amount', message: a.message });
      else amount = a.value;
    }
    if (changes.occurredAt !== undefined) {
      const d = validateContributionDate(changes.occurredAt, p.now);
      if (d) issues.push({ field: 'occurredAt', message: d.message });
    }
    if (changes.comment !== undefined) {
      const c = validateComment(changes.comment);
      if (c.issue) issues.push(c.issue);
      else comment = { value: c.value };
    }
  }
  if (issues.length > 0) return { ok: false, code: 'invalid', issues };

  const current = () => getTreasuryEntry(prisma, p.entryId);
  try {
    return await prisma.$transaction(async (tx) => {
      await lockTreasury(tx);
      const row = await tx.treasuryEntry.findUnique({ where: { id: p.entryId } });
      if (!row) return { ok: false, code: 'not_found' } as const;
      if (row.kind === 'ADJUSTMENT') return { ok: false, code: 'adjustment_immutable' } as const;
      if (row.status === 'CANCELLED') return { ok: false, code: 'cancelled' } as const;
      if (
        !row.sessionId ||
        (await tx.gameSession.findUnique({ where: { id: row.sessionId }, select: { status: true } }))?.status !== 'ACTIVE'
      )
        return { ok: false, code: 'archived' } as const;
      if (row.version !== p.expectedVersion) throw new Rollback();

      let nextCategoryId = row.categoryId;
      if (kind === 'CORRECTED' && changes.categoryId !== undefined && changes.categoryId !== row.categoryId) {
        const cat = await tx.treasuryCategory.findUnique({ where: { id: changes.categoryId } });
        if (!cat || !cat.active || cat.direction !== row.direction) return { ok: false, code: 'category_invalid' } as const;
        nextCategoryId = cat.id;
      }
      const next = {
        amount: amount ?? dec(row.amount),
        occurredAt: changes.occurredAt ?? row.occurredAt,
        comment: comment ? comment.value : row.comment,
      };
      const fields: string[] = [];
      if (kind === 'CORRECTED') {
        if (next.amount !== dec(row.amount)) fields.push('amount');
        if (next.occurredAt.getTime() !== row.occurredAt.getTime()) fields.push('occurredAt');
        if ((next.comment ?? null) !== (row.comment ?? null)) fields.push('comment');
        if (nextCategoryId !== row.categoryId) fields.push('category');
        if (fields.length === 0)
          return {
            ok: false,
            code: 'invalid',
            issues: [{ field: 'amount', message: 'Aucune modification : changez au moins un champ.' }],
          } as const;
      }
      const version = row.version + 1;
      const revision = await tx.treasuryEntryRevision.create({
        data: {
          entryId: row.id,
          kind,
          version,
          previousAmount: row.amount,
          newAmount: kind === 'CORRECTED' ? next.amount : null,
          previousOccurredAt: row.occurredAt,
          newOccurredAt: kind === 'CORRECTED' ? next.occurredAt : null,
          previousComment: row.comment,
          newComment: kind === 'CORRECTED' ? next.comment : null,
          previousCategoryId: row.categoryId,
          newCategoryId: kind === 'CORRECTED' ? nextCategoryId : null,
          reason: reason.value,
          byDiscordId: p.actor.discordId,
          byName: p.actor.username.slice(0, 100),
          at: p.now,
        },
      });
      const { count } = await tx.treasuryEntry.updateMany({
        where: { id: row.id, version: row.version, status: 'ACTIVE' },
        data:
          kind === 'CORRECTED'
            ? {
                amount: next.amount,
                occurredAt: next.occurredAt,
                comment: next.comment,
                categoryId: nextCategoryId,
                version,
                lastModifiedAt: p.now,
                lastModifiedBy: p.actor.username.slice(0, 100),
              }
            : { status: 'CANCELLED', version, lastModifiedAt: p.now, lastModifiedBy: p.actor.username.slice(0, 100) },
      });
      if (count !== 1) throw new Rollback();
      await enqueueFinancialNotification(tx, {
        sourceType: 'TREASURY',
        sourceId: row.id,
        eventKey: `R:${revision.id}`,
        eventKind: kind,
        kind: row.kind,
        sessionId: row.sessionId,
      });
      await writeAudit(tx, {
        category: 'SYSTEM',
        action: kind === 'CORRECTED' ? 'treasury.entry_corrected' : 'treasury.entry_cancelled',
        actorDiscordId: p.actor.discordId,
        actorName: p.actor.username,
        targetType: 'treasury_entry',
        targetId: row.id,
        details: kind === 'CORRECTED' ? { fields } : {},
        ip: p.actor.ip ?? null,
      });
      const fresh = await tx.treasuryEntry.findUniqueOrThrow({ where: { id: row.id }, include: { category: true, revisions: true } });
      return { ok: true, entry: toEntryDto(fresh, await categoryNames(tx)) } as const;
    });
  } catch (e) {
    if (e instanceof Rollback || isUnique(e)) return { ok: false, code: 'conflict', current: await current() };
    throw e;
  }
}

/** Corrige montant, date, commentaire et/ou catégorie (au moins un) avec un motif obligatoire. L'original reste dans la révision. */
export function correctTreasuryEntry(prisma: PrismaClient, p: ReviseParams & { changes: Changes }): Promise<ReviseEntryResult> {
  return revise(prisma, p, 'CORRECTED', p.changes);
}

/** Annule une opération (définitif, tracé) : elle n'est plus comptée mais reste visible dans l'historique. */
export function cancelTreasuryEntry(prisma: PrismaClient, p: ReviseParams): Promise<ReviseEntryResult> {
  return revise(prisma, p, 'CANCELLED', {});
}
