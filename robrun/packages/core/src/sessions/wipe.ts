import { createHash } from 'node:crypto';
import { Prisma, type PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import type { TreasuryActor } from '../treasury/categories';
import { lockTreasury } from '../treasury/lock';
import { toSessionDto, type GameSessionDto } from './active';
import {
  SERVER_ID_MAX,
  SERVER_NAME_MAX,
  SESSION_NAME_MAX,
  WIPE_CONFIRMATION_WORD,
  WIPE_REASON_MAX,
  WIPE_REASON_MIN,
  WIPE_REQUEST_TTL_MS,
} from './constants';
import { computeSessionStats, type SessionStats } from './stats';

/**
 * WIPE (changement de serveur) : la session de jeu active est CLÔTURÉE (archivée, intégralement conservée, lecture seule) et une
 * nouvelle session s'ouvre à zéro, dans UNE transaction. Deux administrateurs principaux distincts sont nécessaires (règle portée
 * aussi par la base). Aucune écriture financière n'est supprimée ni modifiée : seul le rattachement à la session change de portée.
 *
 * Ordre des verrous (identique à celui des écritures de la banque, donc sans interblocage) : verrou consultatif de la trésorerie,
 * puis verrou EXCLUSIF de la ligne de la session active ; toute écriture financière prend un verrou PARTAGÉ sur cette ligne.
 */

export interface WipeActor extends TreasuryActor {
  /** Administrateur principal (liste d'environnement, membre du serveur) : seul à pouvoir proposer ou valider un Wipe. */
  isPrincipalAdmin: boolean;
}

export interface WipePreview {
  session: GameSessionDto;
  stats: SessionStats;
  /** Confirmations Discord financières en attente, qui seront refusées. */
  pendingDiscordConfirmations: number;
  /** Empreinte de l'état aperçu : toute écriture financière entre l'aperçu et l'exécution la change. */
  fingerprint: string;
}

export interface WipeRequestDto {
  id: string;
  status: 'PENDING' | 'EXECUTED' | 'CANCELLED' | 'REFUSED' | 'EXPIRED';
  sessionId: string;
  reason: string;
  newName: string;
  newServerName: string;
  newServerId: string | null;
  requestedBy: { id: string; name: string };
  requestedAt: string;
  expiresAt: string;
  resolvedBy: { id: string; name: string } | null;
  resolvedAt: string | null;
  resolutionNote: string | null;
  newSessionId: string | null;
}

type Row = Prisma.WipeRequestGetPayload<Record<string, never>>;
export const toWipeRequestDto = (r: Row): WipeRequestDto => ({
  id: r.id,
  status: r.status,
  sessionId: r.sessionId,
  reason: r.reason,
  newName: r.newName,
  newServerName: r.newServerName,
  newServerId: r.newServerId,
  requestedBy: { id: r.requestedById, name: r.requestedByName },
  requestedAt: r.requestedAt.toISOString(),
  expiresAt: r.expiresAt.toISOString(),
  resolvedBy: r.resolvedById ? { id: r.resolvedById, name: r.resolvedByName ?? '' } : null,
  resolvedAt: r.resolvedAt?.toISOString() ?? null,
  resolutionNote: r.resolutionNote,
  newSessionId: r.newSessionId,
});

type Tx = Prisma.TransactionClient;

const fingerprintOf = (sessionId: string, stats: SessionStats, pending: number, lastWriteAt: string): string =>
  createHash('sha256').update(JSON.stringify({ sessionId, stats, pending, lastWriteAt })).digest('hex').slice(0, 32);

async function buildPreview(db: Tx | PrismaClient): Promise<WipePreview | null> {
  const s = await db.gameSession.findFirst({ where: { status: 'ACTIVE' } });
  if (!s) return null;
  const [stats, pa, pt, lastC, lastE] = await Promise.all([
    computeSessionStats(db, s.id),
    db.discordPendingAction.count({ where: { status: 'pending' } }),
    db.discordTreasuryPending.count({ where: { status: 'pending' } }),
    db.contributionRevision.aggregate({ where: { contribution: { sessionId: s.id } }, _max: { at: true }, _count: { _all: true } }),
    db.treasuryEntryRevision.aggregate({ where: { entry: { sessionId: s.id } }, _max: { at: true }, _count: { _all: true } }),
  ]);
  const lastWriteAt = `${lastC._max.at?.toISOString() ?? ''}|${lastC._count._all}|${lastE._max.at?.toISOString() ?? ''}|${lastE._count._all}`;
  return {
    session: toSessionDto(s),
    stats,
    pendingDiscordConfirmations: pa + pt,
    fingerprint: fingerprintOf(s.id, stats, pa + pt, lastWriteAt),
  };
}

/** Aperçu des conséquences d'un Wipe (lecture seule, ne verrouille rien). */
export const previewWipe = (prisma: PrismaClient): Promise<WipePreview | null> => buildPreview(prisma);

export interface WipeTerms {
  reason: unknown;
  newName: unknown;
  newServerName: unknown;
  newServerId?: unknown;
}
export interface WipeIssue {
  field: string;
  message: string;
}

const text = (v: unknown): string => (typeof v === 'string' ? v.normalize('NFC').replace(/\s+/g, ' ').trim() : '');
// eslint-disable-next-line no-control-regex
const hasControl = (s: string) => /[\u0000-\u001f\u007f]/.test(s);

export function validateWipeTerms(
  t: WipeTerms,
):
  | { ok: true; value: { reason: string; newName: string; newServerName: string; newServerId: string | null } }
  | { ok: false; issues: WipeIssue[] } {
  const issues: WipeIssue[] = [];
  const reasonRaw = typeof t.reason === 'string' ? t.reason.normalize('NFC').trim() : '';
  if (reasonRaw.length < WIPE_REASON_MIN)
    issues.push({ field: 'reason', message: `Le motif est obligatoire (au moins ${WIPE_REASON_MIN} caractères).` });
  else if (reasonRaw.length > WIPE_REASON_MAX)
    issues.push({ field: 'reason', message: `Le motif est limité à ${WIPE_REASON_MAX} caractères.` });
  const newName = text(t.newName);
  if (!newName || newName.length > SESSION_NAME_MAX || hasControl(newName))
    issues.push({ field: 'newName', message: `Le nom de la nouvelle session est obligatoire (${SESSION_NAME_MAX} caractères maximum).` });
  const newServerName = text(t.newServerName);
  if (!newServerName || newServerName.length > SERVER_NAME_MAX || hasControl(newServerName))
    issues.push({ field: 'newServerName', message: `Le nom du serveur est obligatoire (${SERVER_NAME_MAX} caractères maximum).` });
  const sid = text(t.newServerId);
  if (sid.length > SERVER_ID_MAX || hasControl(sid))
    issues.push({ field: 'newServerId', message: `L’identifiant du serveur est limité à ${SERVER_ID_MAX} caractères.` });
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, value: { reason: reasonRaw, newName, newServerName, newServerId: sid || null } };
}

export type RequestWipeResult =
  | { ok: true; request: WipeRequestDto }
  | { ok: false; code: 'forbidden' | 'no_session' | 'confirmation' | 'pending_exists' | 'preview_changed'; preview?: WipePreview }
  | { ok: false; code: 'invalid'; issues: WipeIssue[] };

/** Proposition de Wipe (administrateur principal n°1). Rien n'est modifié dans les finances. */
export async function requestWipe(
  prisma: PrismaClient,
  p: { actor: WipeActor; terms: WipeTerms; confirmation: unknown; fingerprint: unknown; now: Date },
): Promise<RequestWipeResult> {
  if (!p.actor.isPrincipalAdmin) return { ok: false, code: 'forbidden' };
  if (p.confirmation !== WIPE_CONFIRMATION_WORD) return { ok: false, code: 'confirmation' };
  const terms = validateWipeTerms(p.terms);
  if (!terms.ok) return { ok: false, code: 'invalid', issues: terms.issues };
  try {
    return await prisma.$transaction(async (tx) => {
      await lockTreasury(tx);
      await tx.$queryRaw`SELECT "id" FROM "GameSession" WHERE "status" = 'ACTIVE' FOR UPDATE`;
      await expireStale(tx, p.now);
      const preview = await buildPreview(tx);
      if (!preview) return { ok: false, code: 'no_session' } as const;
      if (typeof p.fingerprint !== 'string' || p.fingerprint !== preview.fingerprint)
        return { ok: false, code: 'preview_changed', preview } as const;
      const open = await tx.wipeRequest.findFirst({ where: { status: 'PENDING' } });
      if (open) return { ok: false, code: 'pending_exists' } as const;
      const row = await tx.wipeRequest.create({
        data: {
          sessionId: preview.session.id,
          reason: terms.value.reason,
          newName: terms.value.newName,
          newServerName: terms.value.newServerName,
          newServerId: terms.value.newServerId,
          preview: {
            stats: preview.stats,
            pendingDiscordConfirmations: preview.pendingDiscordConfirmations,
          } as unknown as Prisma.InputJsonValue,
          fingerprint: preview.fingerprint,
          requestedById: p.actor.discordId,
          requestedByName: p.actor.username.slice(0, 100),
          requestedAt: p.now,
          expiresAt: new Date(p.now.getTime() + WIPE_REQUEST_TTL_MS),
        },
      });
      await writeAudit(tx, {
        category: 'SYSTEM',
        action: 'wipe.requested',
        actorDiscordId: p.actor.discordId,
        actorName: p.actor.username,
        targetType: 'wipe_request',
        targetId: row.id,
        details: { wipeRequestId: row.id, sessionId: preview.session.id },
        ip: p.actor.ip ?? null,
      });
      return { ok: true, request: toWipeRequestDto(row) } as const;
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return { ok: false, code: 'pending_exists' };
    throw e;
  }
}

/** Les demandes dont le délai est dépassé passent à EXPIRED (ajout de trace : la base impose un auteur, ici le demandeur). */
async function expireStale(tx: Tx, now: Date): Promise<void> {
  const stale = await tx.wipeRequest.findMany({ where: { status: 'PENDING', expiresAt: { lte: now } } });
  for (const r of stale)
    await tx.wipeRequest.update({
      where: { id: r.id },
      data: {
        status: 'EXPIRED',
        resolvedById: r.requestedById,
        resolvedByName: r.requestedByName,
        resolvedAt: now,
        resolutionNote: 'Délai dépassé',
      },
    });
}

export async function getPendingWipe(prisma: PrismaClient, now: Date): Promise<WipeRequestDto | null> {
  const r = await prisma.wipeRequest.findFirst({ where: { status: 'PENDING', expiresAt: { gt: now } } });
  return r ? toWipeRequestDto(r) : null;
}

export async function listWipeRequests(prisma: PrismaClient, take = 20): Promise<WipeRequestDto[]> {
  const rows = await prisma.wipeRequest.findMany({ orderBy: [{ requestedAt: 'desc' }, { id: 'desc' }], take });
  return rows.map(toWipeRequestDto);
}

export type ResolveWipeResult =
  | { ok: true; request: WipeRequestDto; newSession?: GameSessionDto }
  | {
      ok: false;
      code:
        | 'forbidden'
        | 'not_found'
        | 'not_pending'
        | 'expired'
        | 'same_admin'
        | 'stale_session'
        | 'confirmation'
        | 'preview_changed'
        | 'no_session';
      preview?: WipePreview;
    };

/**
 * VALIDATION par un SECOND administrateur principal : clôture atomique de la session et ouverture de la nouvelle. Le validateur doit
 * avoir vu l'aperçu ACTUEL (empreinte) et retaper WIPE. Aucune écriture financière n'est supprimée ni modifiée.
 */
export async function approveWipe(
  prisma: PrismaClient,
  p: { actor: WipeActor; requestId: string; confirmation: unknown; fingerprint: unknown; now: Date },
): Promise<ResolveWipeResult> {
  if (!p.actor.isPrincipalAdmin) return { ok: false, code: 'forbidden' };
  if (p.confirmation !== WIPE_CONFIRMATION_WORD) return { ok: false, code: 'confirmation' };
  return prisma.$transaction(async (tx) => {
    await lockTreasury(tx);
    await tx.$queryRaw`SELECT "id" FROM "GameSession" WHERE "status" = 'ACTIVE' FOR UPDATE`;
    const req = await tx.wipeRequest.findUnique({ where: { id: p.requestId } });
    if (!req) return { ok: false, code: 'not_found' } as const;
    if (req.status !== 'PENDING') return { ok: false, code: 'not_pending' } as const;
    if (req.requestedById === p.actor.discordId) return { ok: false, code: 'same_admin' } as const;
    if (req.expiresAt.getTime() <= p.now.getTime()) {
      await expireStale(tx, p.now);
      return { ok: false, code: 'expired' } as const;
    }
    const preview = await buildPreview(tx);
    if (!preview) return { ok: false, code: 'no_session' } as const;
    if (preview.session.id !== req.sessionId) return { ok: false, code: 'stale_session' } as const;
    if (typeof p.fingerprint !== 'string' || p.fingerprint !== preview.fingerprint)
      return { ok: false, code: 'preview_changed', preview } as const;

    await tx.wipeRequest.update({
      where: { id: req.id },
      data: { status: 'EXECUTED', resolvedById: p.actor.discordId, resolvedByName: p.actor.username.slice(0, 100), resolvedAt: p.now },
    });
    await tx.gameSession.update({
      where: { id: preview.session.id },
      data: {
        status: 'ARCHIVED',
        endedAt: p.now,
        endedById: p.actor.discordId,
        endedByName: p.actor.username.slice(0, 100),
        wipeRequestId: req.id,
        summary: preview.stats as unknown as Prisma.InputJsonValue,
      },
    });
    const last = await tx.gameSession.aggregate({ _max: { number: true } });
    const created = await tx.gameSession.create({
      data: {
        number: (last._max.number ?? 0) + 1,
        name: req.newName,
        serverName: req.newServerName,
        serverId: req.newServerId,
        status: 'ACTIVE',
        startedAt: p.now,
        createdById: p.actor.discordId,
        createdByName: p.actor.username.slice(0, 100),
      },
    });
    const done = await tx.wipeRequest.update({ where: { id: req.id }, data: { newSessionId: created.id } });
    // Les confirmations Discord financières encore en attente appartiennent à l'ancienne session : refusées.
    await tx.discordPendingAction.updateMany({ where: { status: 'pending' }, data: { status: 'refused', resolvedAt: p.now } });
    await tx.discordTreasuryPending.updateMany({ where: { status: 'pending' }, data: { status: 'refused', resolvedAt: p.now } });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'wipe.executed',
      actorDiscordId: p.actor.discordId,
      actorName: p.actor.username,
      targetType: 'wipe_request',
      targetId: req.id,
      details: { wipeRequestId: req.id, closedSessionId: preview.session.id, newSessionId: created.id, requestedById: req.requestedById },
      ip: p.actor.ip ?? null,
    });
    return { ok: true, request: toWipeRequestDto(done), newSession: toSessionDto(created) } as const;
  });
}

/** Annulation (par n'importe quel administrateur principal, dont le demandeur) ou refus (par un autre) : la session n'est pas touchée. */
export async function resolveWipeWithout(
  prisma: PrismaClient,
  p: { actor: WipeActor; requestId: string; outcome: 'CANCELLED' | 'REFUSED'; note?: unknown; now: Date },
): Promise<ResolveWipeResult> {
  if (!p.actor.isPrincipalAdmin) return { ok: false, code: 'forbidden' };
  const note = typeof p.note === 'string' ? p.note.trim().slice(0, 300) : '';
  return prisma.$transaction(async (tx) => {
    const req = await tx.wipeRequest.findUnique({ where: { id: p.requestId } });
    if (!req) return { ok: false, code: 'not_found' } as const;
    if (req.status !== 'PENDING') return { ok: false, code: 'not_pending' } as const;
    if (p.outcome === 'REFUSED' && req.requestedById === p.actor.discordId) return { ok: false, code: 'same_admin' } as const;
    const row = await tx.wipeRequest.update({
      where: { id: req.id },
      data: {
        status: p.outcome,
        resolvedById: p.actor.discordId,
        resolvedByName: p.actor.username.slice(0, 100),
        resolvedAt: p.now,
        resolutionNote: note || null,
      },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: p.outcome === 'CANCELLED' ? 'wipe.cancelled' : 'wipe.refused',
      actorDiscordId: p.actor.discordId,
      actorName: p.actor.username,
      targetType: 'wipe_request',
      targetId: req.id,
      details: { wipeRequestId: req.id, sessionId: req.sessionId },
      ip: p.actor.ip ?? null,
    });
    return { ok: true, request: toWipeRequestDto(row) } as const;
  });
}
