import { Prisma, type PrismaClient } from '@robrun/db';
import { parseAmount } from '../contributions/amount';
import {
  cancelContribution,
  correctContribution,
  recordContribution,
  validateComment,
  validateContributionDate,
  validateReason,
  type ContributionActor,
  type ContributionDto,
  type Issue,
} from '../contributions/service';
import { resolveSessionId } from '../sessions/active';
import { cancelTreasuryEntry, correctTreasuryEntry, recordTreasuryEntry, type TreasuryEntryDto } from '../treasury/entries';
import { getCurrentInitialization } from '../treasury/initialization';
import { computeBalance } from '../treasury/summary';
import type { CorrectionAction } from './constants';
import type { CorrectionEffect, CorrectionInput, CorrectionPreview } from './types';

/**
 * CORRECTIONS FINANCIÈRES. Aucune logique d'écriture n'est dupliquée : corriger / retirer / annuler passent par les services existants
 * (révisions immuables : montant avant/après, motif, auteur, date), ajouter / refaire par l'enregistrement existant (clé d'idempotence,
 * validations, audit) PLUS une ligne de traçabilité `FinancialCorrection` écrite dans la MÊME transaction.
 *
 * Deux comptabilités, jamais mélangées par une même correction : MEMBER (contributions individuelles) ou BANK (opérations de la banque).
 * Règle métier EXPLICITE (phase 5) : le solde de la banque est DÉRIVÉ des opérations, y compris des contributions individuelles datées
 * après l'initialisation ; une correction MEMBER fait donc varier ce solde mécaniquement, et l'aperçu l'affiche. Une correction BANK ne
 * touche jamais les contributions individuelles.
 */

export type CorrectionActor = ContributionActor;

export type CorrectionFailure =
  | 'not_found'
  | 'cancelled'
  | 'not_cancelled'
  | 'archived'
  | 'already_redone'
  | 'member_not_found'
  | 'member_left'
  | 'key_conflict'
  | 'not_initialized'
  | 'category_invalid'
  | 'adjustment_immutable'
  | 'too_much'
  | 'no_change'
  | 'conflict';

export type CorrectionResult =
  | { ok: true; scope: 'MEMBER'; action: CorrectionAction; contribution: ContributionDto; duplicate: boolean }
  | { ok: true; scope: 'BANK'; action: CorrectionAction; entry: TreasuryEntryDto; duplicate: boolean }
  | { ok: false; code: CorrectionFailure }
  | { ok: false; code: 'invalid'; issues: Issue[] };

type Prep =
  | { ok: false; result: CorrectionResult }
  | {
      ok: true;
      amount: string | null;
      occurredAt: Date | null;
      comment: { value: string | null } | undefined;
      reason: string;
    };

const dec = (v: Prisma.Decimal): string => v.toFixed(0);
const big = (v: string): bigint => BigInt(v);

/** Validations communes (motif obligatoire, montant, date, commentaire) selon l'action. */
function prepare(input: CorrectionInput, now: Date): Prep {
  const issues: Issue[] = [];
  const reason = validateReason(input.reason);
  if (reason.issue) issues.push(reason.issue);
  let amount: string | null = null;
  const needsAmount = input.action !== 'CANCEL' && !(input.action === 'CORRECT' && input.amount === undefined);
  if (needsAmount) {
    const a = parseAmount(input.amount);
    if (!a.ok) issues.push({ field: 'amount', message: a.message });
    else amount = a.value;
  }
  let occurredAt: Date | null = null;
  if (input.occurredAt !== undefined) {
    const d = validateContributionDate(input.occurredAt, now);
    if (d) issues.push(d);
    else occurredAt = input.occurredAt;
  } else if (input.action === 'ADD' || input.action === 'REDO') {
    issues.push({ field: 'occurredAt', message: 'La date de l’opération est obligatoire.' });
  }
  let comment: { value: string | null } | undefined;
  if (input.comment !== undefined) {
    const c = validateComment(input.comment);
    if (c.issue) issues.push(c.issue);
    else comment = { value: c.value };
  }
  if (input.action !== 'ADD' && input.action !== 'REDO' && !input.targetId)
    issues.push({ field: 'targetId', message: 'Choisissez l’écriture à corriger.' });
  if (input.action === 'ADD' && input.targetId) issues.push({ field: 'targetId', message: 'Un ajout ne vise aucune écriture existante.' });
  if (input.action === 'ADD' && input.scope === 'MEMBER' && !input.memberDiscordId)
    issues.push({ field: 'memberDiscordId', message: 'Choisissez le membre.' });
  if (input.action === 'REDO' && !input.targetId) issues.push({ field: 'targetId', message: 'Choisissez l’écriture annulée à refaire.' });
  if (issues.length > 0) return { ok: false, result: { ok: false, code: 'invalid', issues } };
  return { ok: true, amount, occurredAt, comment, reason: reason.value };
}

interface Loaded {
  id: string;
  kind: string;
  amount: string;
  occurredAt: Date;
  comment: string | null;
  status: 'ACTIVE' | 'CANCELLED';
  version: number;
  sessionId: string | null;
  memberDiscordId: string | null;
  categoryId: string | null;
  entryKind: 'INCOME' | 'EXPENSE' | 'ADJUSTMENT' | null;
}

async function loadTarget(
  db: Pick<PrismaClient, 'contribution' | 'treasuryEntry'>,
  scope: 'MEMBER' | 'BANK',
  id: string,
): Promise<Loaded | null> {
  if (scope === 'MEMBER') {
    const c = await db.contribution.findUnique({ where: { id } });
    return c
      ? {
          id: c.id,
          kind: c.kind,
          amount: dec(c.amount),
          occurredAt: c.contributedAt,
          comment: c.comment,
          status: c.status,
          version: c.version,
          sessionId: c.sessionId,
          memberDiscordId: c.memberDiscordId,
          categoryId: null,
          entryKind: null,
        }
      : null;
  }
  const e = await db.treasuryEntry.findUnique({ where: { id } });
  return e
    ? {
        id: e.id,
        kind: e.kind,
        amount: dec(e.amount),
        occurredAt: e.occurredAt,
        comment: e.comment,
        status: e.status,
        version: e.version,
        sessionId: e.sessionId,
        memberDiscordId: null,
        categoryId: e.categoryId,
        entryKind: e.kind,
      }
    : null;
}

/** +1 si l'écriture ENTRE dans la caisse, −1 si elle en SORT. */
function signOf(scope: 'MEMBER' | 'BANK', kind: string): bigint {
  if (scope === 'MEMBER') return kind === 'CONTRIBUTION' ? 1n : -1n;
  return kind === 'INCOME' ? 1n : -1n;
}

async function memberName(db: Pick<PrismaClient, 'user'>, discordId: string): Promise<string> {
  const u = await db.user.findUnique({ where: { discordId }, select: { username: true, robPseudo: true } });
  return u ? (u.robPseudo ?? u.username) : 'Ancien membre';
}

const fmt = (v: string | null): string => v ?? '—';
const signed = (v: bigint): string => (v > 0n ? `+${v}` : v.toString());

export type CorrectionPreviewResult = { ok: true; preview: CorrectionPreview } | Extract<CorrectionResult, { ok: false }>;

/** Aperçu SANS écriture : l'écriture visée, l'effet sur le joueur ou la banque, le solde de la banque avant/après. */
export async function previewCorrection(prisma: PrismaClient, input: CorrectionInput, now: Date): Promise<CorrectionPreviewResult> {
  const prep = prepare(input, now);
  if (!prep.ok) return prep.result as Extract<CorrectionResult, { ok: false }>;
  const warnings: string[] = [];
  const active = await resolveSessionId(prisma);
  let target: Loaded | null = null;
  let memberId: string | null = input.scope === 'MEMBER' ? (input.memberDiscordId ?? null) : null;

  if (input.targetId) {
    target = await loadTarget(prisma, input.scope, input.targetId);
    if (!target) return { ok: false, code: 'not_found' };
    if (target.entryKind === 'ADJUSTMENT') return { ok: false, code: 'adjustment_immutable' };
    if (target.sessionId !== active) return { ok: false, code: 'archived' };
    memberId = target.memberDiscordId ?? memberId;
  }
  if (input.scope === 'MEMBER' && input.action === 'ADD') {
    const u = memberId ? await prisma.user.findUnique({ where: { discordId: memberId }, select: { inGuild: true } }) : null;
    if (!u) return { ok: false, code: 'member_not_found' };
    if (!u.inGuild) return { ok: false, code: 'member_left' };
  }

  // Valeurs avant / après de l'écriture (montant et date), selon l'action.
  let before: { amount: bigint; date: Date } | null = null;
  let after: { amount: bigint; date: Date } | null = null;
  const kind = target?.kind ?? (input.scope === 'MEMBER' ? (input.contributionKind ?? 'CONTRIBUTION') : (input.entryKind ?? 'EXPENSE'));
  const cur = target ? { amount: big(target.amount), date: target.occurredAt } : null;
  switch (input.action) {
    case 'ADD':
      after = { amount: big(prep.amount!), date: prep.occurredAt! };
      break;
    case 'REDO':
      if (!target) return { ok: false, code: 'not_found' };
      if (target.status !== 'CANCELLED') return { ok: false, code: 'not_cancelled' };
      if (await alreadyRedone(prisma, input.scope, target.id)) return { ok: false, code: 'already_redone' };
      after = { amount: big(prep.amount!), date: prep.occurredAt! };
      break;
    case 'CANCEL':
      if (!target || !cur) return { ok: false, code: 'not_found' };
      if (target.status === 'CANCELLED') return { ok: false, code: 'cancelled' };
      before = cur;
      break;
    case 'REMOVE': {
      if (!target || !cur) return { ok: false, code: 'not_found' };
      if (target.status === 'CANCELLED') return { ok: false, code: 'cancelled' };
      const remove = big(prep.amount!);
      if (remove >= cur.amount) return { ok: false, code: 'too_much' };
      before = cur;
      after = { amount: cur.amount - remove, date: cur.date };
      break;
    }
    case 'CORRECT': {
      if (!target || !cur) return { ok: false, code: 'not_found' };
      if (target.status === 'CANCELLED') return { ok: false, code: 'cancelled' };
      before = cur;
      after = { amount: prep.amount ? big(prep.amount) : cur.amount, date: prep.occurredAt ?? cur.date };
      const sameComment = prep.comment === undefined || (prep.comment.value ?? null) === (target.comment ?? null);
      if (after.amount === cur.amount && after.date.getTime() === cur.date.getTime() && sameComment)
        return { ok: false, code: 'no_change' };
      break;
    }
  }

  const sign = signOf(input.scope, kind);
  const effectOf = (counted: (d: Date) => boolean): bigint => {
    const b = before && counted(before.date) ? before.amount : 0n;
    const a = after && counted(after.date) ? after.amount : 0n;
    return sign * (a - b);
  };
  const init = await getCurrentInitialization(prisma, active);
  const counts = (d: Date): boolean => (init ? d.getTime() >= init.effectiveAt.getTime() : false);

  // Effet sur la comptabilité visée (toutes dates : le total de la session).
  const flow = sign * ((after?.amount ?? 0n) - (before?.amount ?? 0n));
  const effect: CorrectionEffect = {
    before: before ? before.amount.toString() : null,
    after: after ? after.amount.toString() : null,
    delta: signed(flow),
  };

  let memberFigures: CorrectionPreview['memberFigures'] = null;
  let member: CorrectionPreview['member'] = null;
  if (input.scope === 'MEMBER' && memberId) {
    member = { discordId: memberId, name: await memberName(prisma, memberId) };
    const rows = await prisma.contribution.groupBy({
      by: ['kind'],
      where: { sessionId: active, memberDiscordId: memberId, status: 'ACTIVE' },
      _sum: { amount: true },
    });
    const sum = (k: string) => BigInt(rows.find((r) => r.kind === k)?._sum.amount?.toFixed(0) ?? '0');
    const earned = sum('CONTRIBUTION');
    const spent = sum('EXPENSE');
    const dEarned = kind === 'CONTRIBUTION' ? (after?.amount ?? 0n) - (before?.amount ?? 0n) : 0n;
    const dSpent = kind === 'EXPENSE' ? (after?.amount ?? 0n) - (before?.amount ?? 0n) : 0n;
    memberFigures = {
      earnedBefore: earned.toString(),
      earnedAfter: (earned + dEarned).toString(),
      spentBefore: spent.toString(),
      spentAfter: (spent + dSpent).toString(),
    };
  }

  const bal = await computeBalance(prisma, null, active);
  let bank: CorrectionPreview['bank'] = null;
  if (bal) {
    const d = effectOf(counts);
    bank = {
      balanceBefore: bal.balance.toString(),
      balanceAfter: (bal.balance + d).toString(),
      derivedFromMemberLedger: input.scope === 'MEMBER',
    };
    if (input.scope === 'MEMBER' && d !== 0n)
      warnings.push('Le solde de la banque est calculé à partir des opérations : cette correction le fait varier comme indiqué.');
    if (input.scope === 'BANK' && target && before && !counts(before.date))
      warnings.push('Cette opération est antérieure à l’initialisation de la banque : elle n’est pas comptée dans le solde.');
  } else if (input.scope === 'BANK' && input.action === 'ADD') {
    return { ok: false, code: 'not_initialized' };
  }

  const verbs: Record<CorrectionAction, string> = {
    ADD: 'Ajout',
    REMOVE: 'Retrait partiel',
    CANCEL: 'Annulation complète',
    CORRECT: 'Correction',
    REDO: 'Reprise d’une écriture annulée',
  };
  const who = member ? ` pour ${member.name}` : input.scope === 'BANK' ? ' dans la banque du clan' : '';
  return {
    ok: true,
    preview: {
      scope: input.scope,
      action: input.action,
      member,
      target: target
        ? {
            id: target.id,
            kind: target.kind,
            amount: target.amount,
            occurredAt: target.occurredAt.toISOString(),
            status: target.status,
            version: target.version,
          }
        : null,
      effect,
      memberFigures,
      bank,
      summary: `${verbs[input.action]}${who} : ${fmt(effect.before)} → ${fmt(effect.after)} (${effect.delta}).`,
      warnings,
    },
  };
}

async function alreadyRedone(db: Pick<PrismaClient, 'financialCorrection'>, scope: 'MEMBER' | 'BANK', id: string): Promise<boolean> {
  const n = await db.financialCorrection.count({ where: scope === 'MEMBER' ? { redoOfContributionId: id } : { redoOfEntryId: id } });
  return n > 0;
}

function isUnique(e: unknown): boolean {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
}

/**
 * Applique la correction (l'appelant a vérifié permissions, hiérarchie et confirmation). Ne supprime et n'écrase jamais rien : les
 * valeurs précédentes restent dans les révisions. Idempotente par clé pour ADD et REDO ; REMOVE/CORRECT/CANCEL sont protégées par la
 * version attendue (une double annulation est refusée).
 */
export async function applyCorrection(
  prisma: PrismaClient,
  p: { actor: CorrectionActor; input: CorrectionInput; idempotencyKey: string; now: Date },
): Promise<CorrectionResult> {
  const { input } = p;
  const prep = prepare(input, p.now);
  if (!prep.ok) return prep.result;
  const reason = prep.reason;
  const by = { byDiscordId: p.actor.discordId, byName: p.actor.username.slice(0, 100), at: p.now, reason };
  const active = await resolveSessionId(prisma);

  let target: Loaded | null = null;
  if (input.targetId) {
    target = await loadTarget(prisma, input.scope, input.targetId);
    if (!target) return { ok: false, code: 'not_found' };
    if (target.entryKind === 'ADJUSTMENT') return { ok: false, code: 'adjustment_immutable' };
    if (target.sessionId !== active) return { ok: false, code: 'archived' };
  }
  const expectedVersion = input.expectedVersion ?? target?.version ?? 0;

  try {
    if (input.scope === 'MEMBER') {
      if (input.action === 'ADD' || input.action === 'REDO') {
        if (input.action === 'REDO') {
          if (!target) return { ok: false, code: 'not_found' };
          if (target.status !== 'CANCELLED') return { ok: false, code: 'not_cancelled' };
          if (await alreadyRedone(prisma, 'MEMBER', target.id)) return { ok: false, code: 'already_redone' };
        }
        const memberDiscordId = input.action === 'REDO' ? target!.memberDiscordId! : input.memberDiscordId!;
        const kind = input.action === 'REDO' ? (target!.kind as 'CONTRIBUTION' | 'EXPENSE') : (input.contributionKind ?? 'CONTRIBUTION');
        const r = await recordContribution(prisma, {
          actor: p.actor,
          memberDiscordId,
          kind,
          input: { amount: prep.amount, contributedAt: prep.occurredAt!, comment: prep.comment?.value ?? null },
          idempotencyKey: p.idempotencyKey,
          now: p.now,
          inTransaction: async (tx, row) => {
            await tx.financialCorrection.create({
              data: {
                scope: 'MEMBER',
                action: input.action as 'ADD' | 'REDO',
                memberDiscordId,
                contributionId: row.id,
                redoOfContributionId: input.action === 'REDO' ? target!.id : null,
                ...by,
              },
            });
          },
        });
        if (!r.ok) return r.code === 'invalid' ? r : { ok: false, code: r.code };
        return { ok: true, scope: 'MEMBER', action: input.action, contribution: r.contribution, duplicate: r.duplicate };
      }
      if (!target) return { ok: false, code: 'not_found' };
      const base = { actor: p.actor, contributionId: target.id, expectedVersion, reason, now: p.now };
      const r =
        input.action === 'CANCEL'
          ? await cancelContribution(prisma, base)
          : await correctContribution(prisma, {
              ...base,
              changes:
                input.action === 'REMOVE'
                  ? { amount: removeTo(target.amount, prep.amount) }
                  : {
                      amount: prep.amount ?? undefined,
                      contributedAt: prep.occurredAt ?? undefined,
                      comment: prep.comment ? prep.comment.value : undefined,
                    },
            });
      if (!r.ok) return r.code === 'invalid' ? r : { ok: false, code: r.code === 'conflict' ? 'conflict' : r.code };
      return { ok: true, scope: 'MEMBER', action: input.action, contribution: r.contribution, duplicate: false };
    }

    // ----------------------------------------------------------------------------------------------------- banque du clan
    if (input.action === 'ADD' || input.action === 'REDO') {
      if (input.action === 'REDO') {
        if (!target) return { ok: false, code: 'not_found' };
        if (target.status !== 'CANCELLED') return { ok: false, code: 'not_cancelled' };
        if (await alreadyRedone(prisma, 'BANK', target.id)) return { ok: false, code: 'already_redone' };
      }
      const kind = input.action === 'REDO' ? (target!.entryKind as 'INCOME' | 'EXPENSE') : (input.entryKind ?? 'EXPENSE');
      const categoryId = input.categoryId ?? target?.categoryId ?? '';
      const r = await recordTreasuryEntry(prisma, {
        actor: p.actor,
        kind,
        categoryId,
        input: { amount: prep.amount, occurredAt: prep.occurredAt!, comment: prep.comment?.value ?? null },
        idempotencyKey: p.idempotencyKey,
        now: p.now,
        inTransaction: async (tx, row) => {
          await tx.financialCorrection.create({
            data: {
              scope: 'BANK',
              action: input.action as 'ADD' | 'REDO',
              entryId: row.id,
              redoOfEntryId: input.action === 'REDO' ? target!.id : null,
              ...by,
            },
          });
        },
      });
      if (!r.ok) return r.code === 'invalid' ? r : { ok: false, code: r.code };
      return { ok: true, scope: 'BANK', action: input.action, entry: r.entry, duplicate: r.duplicate };
    }
    if (!target) return { ok: false, code: 'not_found' };
    const base = { actor: p.actor, entryId: target.id, expectedVersion, reason, now: p.now };
    const r =
      input.action === 'CANCEL'
        ? await cancelTreasuryEntry(prisma, base)
        : await correctTreasuryEntry(prisma, {
            ...base,
            changes:
              input.action === 'REMOVE'
                ? { amount: removeTo(target.amount, prep.amount) }
                : {
                    amount: prep.amount ?? undefined,
                    occurredAt: prep.occurredAt ?? undefined,
                    comment: prep.comment ? prep.comment.value : undefined,
                    categoryId: input.categoryId,
                  },
          });
    if (!r.ok) return r.code === 'invalid' ? r : { ok: false, code: r.code === 'category_invalid' ? 'category_invalid' : r.code };
    return { ok: true, scope: 'BANK', action: input.action, entry: r.entry, duplicate: false };
  } catch (e) {
    // Reprise simultanée de la même écriture annulée : l'index unique de la base départage, une seule passe.
    if (isUnique(e)) return { ok: false, code: 'already_redone' };
    throw e;
  }
}

/** Montant restant après retrait partiel (le retrait est strictement inférieur au montant, vérifié par l'aperçu et ici). */
function removeTo(current: string, remove: string | null): string {
  const r = remove ? big(remove) : 0n;
  const left = big(current) - r;
  return (left > 0n ? left : 0n).toString();
}
