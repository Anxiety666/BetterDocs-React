import type { Db, PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { attestApproval } from './attest';
import {
  LEGAL_DEADLINE_DAYS,
  MESSAGE_MAX,
  NOTE_MAX,
  OPEN_STATUSES,
  SINGLE_APPROVAL_AFTER_DAYS,
  type PrivacyRequestStatusName,
  type PrivacyRequestTypeName,
} from './constants';
import { getPrivacySettings, type PrivacyActor } from './settings';

const DAY = 24 * 3_600_000;

export interface PrivacyRequestDto {
  id: string;
  type: PrivacyRequestTypeName;
  status: PrivacyRequestStatusName;
  message: string | null;
  receivedAt: string;
  dueAt: string;
  executeAfter: string | null;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  resolutionNote: string | null;
  approvals: number;
  overdue: boolean;
  daysLeft: number;
}

export interface AdminPrivacyRequestDto extends PrivacyRequestDto {
  subjectDiscordId: string;
  subjectName: string | null;
  stillInGuild: boolean | null;
  approverIds: string[];
  handledBy: string | null;
}

interface Row {
  id: string;
  type: string;
  status: string;
  message: string | null;
  receivedAt: Date;
  dueAt: Date;
  executeAfter: Date | null;
  acknowledgedAt: Date | null;
  resolvedAt: Date | null;
  resolutionNote: string | null;
  _count?: { approvals: number };
}

function toDto(r: Row, now: Date): PrivacyRequestDto {
  const open = (OPEN_STATUSES as readonly string[]).includes(r.status);
  const left = Math.ceil((r.dueAt.getTime() - now.getTime()) / DAY);
  return {
    id: r.id,
    type: r.type as PrivacyRequestTypeName,
    status: r.status as PrivacyRequestStatusName,
    message: r.message,
    receivedAt: r.receivedAt.toISOString(),
    dueAt: r.dueAt.toISOString(),
    executeAfter: r.executeAfter?.toISOString() ?? null,
    acknowledgedAt: r.acknowledgedAt?.toISOString() ?? null,
    resolvedAt: r.resolvedAt?.toISOString() ?? null,
    resolutionNote: r.resolutionNote,
    approvals: r._count?.approvals ?? 0,
    overdue: open && r.dueAt.getTime() < now.getTime(),
    daysLeft: open ? left : 0,
  };
}

export const cleanPrivacyText = (s: string | null | undefined, max: number): string | null => {
  // eslint-disable-next-line no-control-regex -- suppression volontaire des caractères de contrôle
  const t = (s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
  return t ? t.slice(0, max) : null;
};

export type CreateResult = { ok: true; request: PrivacyRequestDto } | { ok: false; code: 'already_open'; message: string };

/** Dépôt d'une demande PAR la personne concernée (identité = session, jamais le corps de la requête). Une seule demande ouverte par type. */
export async function createPrivacyRequest(
  prisma: PrismaClient,
  actor: PrivacyActor,
  input: { type: PrivacyRequestTypeName; message?: string | null },
  now: Date,
): Promise<CreateResult> {
  return prisma.$transaction(async (tx) => {
    const open = await tx.privacyRequest.findFirst({
      where: { subjectDiscordId: actor.discordId, type: input.type, status: { in: [...OPEN_STATUSES] } },
      select: { id: true },
    });
    if (open) return { ok: false, code: 'already_open', message: 'Une demande de ce type est déjà en cours de traitement.' } as const;
    const settings = await getPrivacySettings(tx);
    const row = await tx.privacyRequest.create({
      data: {
        subjectDiscordId: actor.discordId,
        type: input.type,
        message: cleanPrivacyText(input.message, MESSAGE_MAX),
        receivedAt: now,
        dueAt: new Date(now.getTime() + LEGAL_DEADLINE_DAYS * DAY),
        executeAfter: input.type === 'ERASURE' ? new Date(now.getTime() + settings.coolingOffDays * DAY) : null,
      },
      include: { _count: { select: { approvals: true } } },
    });
    await tx.privacyLog.create({
      data: { kind: 'request.received', requestId: row.id, actor: actor.discordId, details: { type: input.type } },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'privacy.request_received',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'privacy_request',
      targetId: row.id,
      details: { type: input.type },
      ip: actor.ip ?? null,
    });
    return { ok: true, request: toDto(row, now) } as const;
  });
}

export async function listOwnRequests(db: Db, discordId: string, now: Date): Promise<PrivacyRequestDto[]> {
  const rows = await db.privacyRequest.findMany({
    where: { subjectDiscordId: discordId },
    orderBy: { receivedAt: 'desc' },
    take: 50,
    include: { _count: { select: { approvals: true } } },
  });
  return rows.map((r) => toDto(r, now));
}

export type SimpleResult = { ok: true } | { ok: false; code: 'not_found' | 'closed' | 'forbidden' | 'invalid'; message: string };

/** Annulation par la personne elle-même (y compris pendant le délai de rétractation d'un effacement). */
export async function cancelOwnRequest(prisma: PrismaClient, actor: PrivacyActor, id: string, now: Date): Promise<SimpleResult> {
  return prisma.$transaction(async (tx) => {
    const r = await tx.privacyRequest.findFirst({ where: { id, subjectDiscordId: actor.discordId } });
    if (!r) return { ok: false, code: 'not_found', message: 'Demande introuvable.' } as const;
    if (!(OPEN_STATUSES as readonly string[]).includes(r.status))
      return { ok: false, code: 'closed', message: 'Cette demande est déjà close.' } as const;
    const { count } = await tx.privacyRequest.updateMany({
      where: { id, subjectDiscordId: actor.discordId, version: r.version, status: { in: [...OPEN_STATUSES] } },
      data: { status: 'CANCELLED', resolvedAt: now, version: { increment: 1 } },
    });
    if (count === 0) return { ok: false, code: 'closed', message: 'La demande vient d’être modifiée.' } as const;
    await tx.privacyLog.create({ data: { kind: 'request.cancelled', requestId: id, actor: actor.discordId } });
    return { ok: true } as const;
  });
}

// ------------------------------------------------------------------------------------------------------ côté administration

export async function listRequests(
  db: Db,
  now: Date,
  opts: { status?: PrivacyRequestStatusName | 'OPEN' | undefined } = {},
): Promise<AdminPrivacyRequestDto[]> {
  const where = opts.status === 'OPEN' ? { status: { in: [...OPEN_STATUSES] } } : opts.status ? { status: opts.status } : {};
  const rows = await db.privacyRequest.findMany({
    where,
    orderBy: [{ dueAt: 'asc' }, { receivedAt: 'desc' }],
    take: 200,
    include: { _count: { select: { approvals: true } }, approvals: { select: { approverDiscordId: true } } },
  });
  const ids = [...new Set(rows.map((r) => r.subjectDiscordId))];
  const users = await db.user.findMany({ where: { discordId: { in: ids } }, select: { discordId: true, username: true, inGuild: true } });
  const byId = new Map(users.map((u) => [u.discordId, u]));
  return rows.map((r) => ({
    ...toDto(r, now),
    subjectDiscordId: r.subjectDiscordId,
    subjectName: byId.get(r.subjectDiscordId)?.username ?? null,
    stillInGuild: byId.get(r.subjectDiscordId)?.inGuild ?? null,
    approverIds: r.approvals.map((a) => a.approverDiscordId),
    handledBy: r.handledBy,
  }));
}

/** Accusé de réception : la demande passe « en cours » (le délai légal court depuis la réception, pas depuis l'accusé). */
export async function acknowledgeRequest(prisma: PrismaClient, actor: PrivacyActor, id: string, now: Date): Promise<SimpleResult> {
  const { count } = await prisma.privacyRequest.updateMany({
    where: { id, status: 'RECEIVED' },
    data: { status: 'IN_PROGRESS', acknowledgedAt: now, handledBy: actor.discordId, version: { increment: 1 } },
  });
  if (count === 0) return { ok: false, code: 'closed', message: 'La demande n’est plus à l’état « reçue ».' };
  await prisma.privacyLog.create({ data: { kind: 'request.acknowledged', requestId: id, actor: actor.discordId } });
  return { ok: true };
}

/** Clôture d'une demande NON destructive (accès, rectification, limitation, opposition, portabilité) ou refus motivé de toute demande. */
export async function resolveRequest(
  prisma: PrismaClient,
  actor: PrivacyActor,
  id: string,
  input: { outcome: 'COMPLETED' | 'REJECTED'; note: string },
  now: Date,
): Promise<SimpleResult> {
  const note = cleanPrivacyText(input.note, NOTE_MAX);
  if (!note) return { ok: false, code: 'invalid', message: 'Une réponse à la personne est obligatoire.' };
  return prisma.$transaction(async (tx) => {
    const r = await tx.privacyRequest.findUnique({ where: { id } });
    if (!r) return { ok: false, code: 'not_found', message: 'Demande introuvable.' } as const;
    if (!(OPEN_STATUSES as readonly string[]).includes(r.status))
      return { ok: false, code: 'closed', message: 'Demande déjà close.' } as const;
    if (r.type === 'ERASURE' && input.outcome === 'COMPLETED')
      return { ok: false, code: 'forbidden', message: 'Un effacement ne se termine que par son exécution.' } as const;
    await tx.privacyRequest.update({
      where: { id },
      data: { status: input.outcome, resolvedAt: now, resolutionNote: note, handledBy: actor.discordId, version: { increment: 1 } },
    });
    await tx.privacyLog.create({
      data: { kind: `request.${input.outcome.toLowerCase()}`, requestId: id, actor: actor.discordId, details: { type: r.type } },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: `privacy.request_${input.outcome.toLowerCase()}`,
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'privacy_request',
      targetId: id,
      ip: actor.ip ?? null,
    });
    return { ok: true } as const;
  });
}

export type ApproveResult =
  | { ok: true; status: 'recorded' | 'approved'; approvals: number }
  | { ok: false; code: 'not_found' | 'closed' | 'forbidden' | 'duplicate' | 'invalid'; message: string };

/**
 * Validation d'un effacement par un administrateur. La demande passe à APPROUVÉE avec DEUX validations distinctes, ou UNE validation
 * justifiée une fois 20 jours écoulés (la double validation ne doit pas faire manquer l'échéance légale). Le demandeur ne peut pas valider
 * sa propre demande (contrôlé ici ET par la base).
 */
export async function approveErasure(
  prisma: PrismaClient,
  actor: PrivacyActor,
  id: string,
  input: { justification?: string | null },
  now: Date,
  attestKey: string | null,
): Promise<ApproveResult> {
  if (!attestKey)
    return { ok: false, code: 'invalid', message: 'Clé d’attestation non configurée (PRIVACY_ATTEST_KEY) : validation impossible.' };
  const justification = cleanPrivacyText(input.justification, 500);
  return prisma.$transaction(async (tx) => {
    const r = await tx.privacyRequest.findUnique({ where: { id } });
    if (r?.type !== 'ERASURE') return { ok: false, code: 'not_found', message: 'Demande d’effacement introuvable.' } as const;
    if (!(['RECEIVED', 'IN_PROGRESS', 'APPROVED'] as string[]).includes(r.status))
      return { ok: false, code: 'closed', message: 'Demande déjà close.' } as const;
    if (r.subjectDiscordId === actor.discordId)
      return { ok: false, code: 'forbidden', message: 'Vous ne pouvez pas valider votre propre demande.' } as const;
    if (justification !== null && justification.length < 10)
      return { ok: false, code: 'invalid', message: 'La justification doit comporter 10 caractères au moins.' } as const;
    try {
      await tx.privacyRequestApproval.create({
        data: {
          requestId: id,
          approverDiscordId: actor.discordId,
          at: now,
          justification,
          attestation: attestApproval(attestKey, id, actor.discordId, justification),
        },
      });
    } catch (e) {
      const code = typeof e === 'object' && e !== null && 'code' in e ? String(e.code) : '';
      if (code === 'P2002') return { ok: false, code: 'duplicate', message: 'Vous avez déjà validé cette demande.' } as const;
      return {
        ok: false,
        code: 'forbidden',
        message: 'Validation refusée par la base (clé d’attestation absente ou différente).',
      } as const;
    }
    const approvals = await tx.privacyRequestApproval.findMany({
      where: { requestId: id, approverDiscordId: { not: r.subjectDiscordId } },
    });
    const distinct = new Set(approvals.map((a) => a.approverDiscordId)).size;
    const justified = approvals.some((a) => (a.justification ?? '').trim().length >= 10);
    const lateException = distinct >= 1 && justified && now.getTime() >= r.receivedAt.getTime() + SINGLE_APPROVAL_AFTER_DAYS * DAY;
    const enough = distinct >= 2 || lateException;
    if (enough && r.status !== 'APPROVED')
      await tx.privacyRequest.update({
        where: { id },
        data: { status: 'APPROVED', handledBy: actor.discordId, version: { increment: 1 } },
      });
    await tx.privacyLog.create({
      data: {
        kind: 'request.approval',
        requestId: id,
        actor: actor.discordId,
        details: { distinct, exception: lateException && distinct < 2 },
      },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'privacy.erasure_approval',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'privacy_request',
      targetId: id,
      ip: actor.ip ?? null,
    });
    return { ok: true, status: enough ? 'approved' : 'recorded', approvals: distinct } as const;
  });
}

export type ExecuteResult =
  | { ok: true; pseudonym: string; counts: Record<string, number> }
  | { ok: false; code: 'not_found' | 'not_ready' | 'failed'; message: string };

/**
 * Exécution d'un effacement APPROUVÉ : appelle la fonction PostgreSQL gardée (qui re-vérifie en base l'approbation, le délai de
 * rétractation et les validations). Le rôle applicatif n'a aucun autre moyen de déclencher un effacement.
 */
export async function executeErasure(
  prisma: PrismaClient,
  actor: PrivacyActor,
  id: string,
  opts: { scrubMentions: boolean },
): Promise<ExecuteResult> {
  await writeAudit(prisma, {
    category: 'SYSTEM',
    action: 'privacy.erasure_execution_attempt',
    actorDiscordId: actor.discordId,
    actorName: actor.username,
    targetType: 'privacy_request',
    targetId: id,
    ip: actor.ip ?? null,
  });
  try {
    const rows = await prisma.$queryRaw<{ r: { pseudonym: string; counts: Record<string, number> } }[]>`
      SELECT public."robrun_privacy_erase_member"(${id}, ${opts.scrubMentions}) AS r`;
    const r = rows[0]?.r;
    if (!r) return { ok: false, code: 'failed', message: 'Exécution impossible.' };
    await prisma.privacyLog.create({
      data: { kind: 'erasure.triggered', requestId: id, actor: actor.discordId, details: { scrubMentions: opts.scrubMentions } },
    });
    return { ok: true, pseudonym: r.pseudonym, counts: r.counts };
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    if (/introuvable/i.test(msg)) return { ok: false, code: 'not_found', message: 'Demande introuvable.' };
    if (/rétractation/i.test(msg)) return { ok: false, code: 'not_ready', message: 'Le délai de rétractation n’est pas écoulé.' };
    if (/Validations insuffisantes/i.test(msg))
      return {
        ok: false,
        code: 'not_ready',
        message: 'Validations insuffisantes (deux administrateurs distincts, ou une validation justifiée après 20 jours).',
      };
    if (/approuvée|effacement/i.test(msg))
      return { ok: false, code: 'not_ready', message: 'La demande n’est pas une demande d’effacement approuvée.' };
    return { ok: false, code: 'failed', message: 'L’exécution a échoué ; rien n’a été modifié.' };
  }
}

export async function isExcluded(db: Db, discordId: string): Promise<boolean> {
  return (await db.privacyExclusion.findUnique({ where: { discordId }, select: { discordId: true } })) !== null;
}

/** Retire l'exclusion (reprise d'accès, à la demande expresse de la personne). Journalisé. */
export async function liftExclusion(prisma: PrismaClient, actor: PrivacyActor, discordId: string): Promise<boolean> {
  const { count } = await prisma.privacyExclusion.deleteMany({ where: { discordId } });
  if (count > 0) {
    await prisma.privacyLog.create({ data: { kind: 'exclusion.lifted', actor: actor.discordId } });
    await writeAudit(prisma, {
      category: 'SYSTEM',
      action: 'privacy.exclusion_lifted',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      ip: actor.ip ?? null,
    });
  }
  return count > 0;
}
