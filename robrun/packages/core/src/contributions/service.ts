import { resolveSessionId } from '../sessions/active';
import { enqueueFinancialNotification } from '../finance-notifications/enqueue';
import { Prisma, type PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { avatarUrl } from '../discord/snowflake';
import { cleanText, hasForbiddenChars } from '../text';
import { EARLIEST_CONTRIBUTION, MAX_COMMENT_LENGTH, MAX_FUTURE_SKEW_MS, MAX_REASON_LENGTH, MIN_REASON_LENGTH, parseAmount } from './amount';
import { getMemberFinance, type FinanceFigures, type RankingSort } from './finance';
import { resolvePeriod, type ResolvedPeriod } from './period';

export interface Issue {
  field: string;
  message: string;
}

export interface ContributionActor {
  discordId: string;
  username: string;
  ip?: string | null;
  /** Canal de l'action quand ce n'est pas le site (tracé dans le journal d'audit). */
  via?: 'discord';
}

// ------------------------------------------------------------------------------------------------------------------- DTO

export interface RevisionDto {
  kind: 'CORRECTED' | 'CANCELLED';
  version: number;
  previousAmount: string;
  newAmount: string | null;
  previousContributedAt: string;
  newContributedAt: string | null;
  previousComment: string | null;
  newComment: string | null;
  reason: string;
  by: string;
  at: string;
}

/** Une contribution telle que la voit un détenteur de `contributions.history.view`. */
export type TransactionKindName = 'CONTRIBUTION' | 'EXPENSE';

export interface ContributionDto {
  id: string;
  /** Catégorie : `CONTRIBUTION` = argent rapporté, `EXPENSE` = argent dépensé (fourni par le clan au joueur). */
  kind: TransactionKindName;
  /** Montant actuel (chaîne d'entiers : jamais un flottant). */
  amount: string;
  /** Montant saisi à l'origine, conservé quoi qu'il arrive. */
  originalAmount: string;
  contributedAt: string;
  comment: string | null;
  status: 'ACTIVE' | 'CANCELLED';
  version: number;
  recordedAt: string;
  recordedBy: string;
  lastModifiedAt: string | null;
  lastModifiedBy: string | null;
  revisions: RevisionDto[];
}

type RevisionRow = Prisma.ContributionRevisionGetPayload<Record<string, never>>;
type ContributionRow = Prisma.ContributionGetPayload<Record<string, never>> & { revisions?: RevisionRow[] };

const dec = (v: Prisma.Decimal): string => v.toFixed(0);

function toRevisionDto(r: RevisionRow): RevisionDto {
  return {
    kind: r.kind,
    version: r.version,
    previousAmount: dec(r.previousAmount),
    newAmount: r.newAmount ? dec(r.newAmount) : null,
    previousContributedAt: r.previousContributedAt.toISOString(),
    newContributedAt: r.newContributedAt?.toISOString() ?? null,
    previousComment: r.previousComment,
    newComment: r.newComment,
    reason: r.reason,
    by: r.byName,
    at: r.at.toISOString(),
  };
}

export function toContributionDto(c: ContributionRow): ContributionDto {
  return {
    id: c.id,
    kind: c.kind,
    amount: dec(c.amount),
    originalAmount: dec(c.originalAmount),
    contributedAt: c.contributedAt.toISOString(),
    comment: c.comment,
    status: c.status,
    version: c.version,
    recordedAt: c.recordedAt.toISOString(),
    recordedBy: c.recordedByName,
    lastModifiedAt: c.lastModifiedAt?.toISOString() ?? null,
    lastModifiedBy: c.lastModifiedBy,
    revisions: (c.revisions ?? [])
      .slice()
      .sort((a, b) => a.version - b.version)
      .map(toRevisionDto),
  };
}

// ------------------------------------------------------------------------------------------------------------ validation

export interface ContributionFields {
  amount: string;
  contributedAt: Date;
  comment: string | null;
}

export function validateComment(value: string | null | undefined): { value: string | null; issue?: Issue } {
  if (value === null || value === undefined) return { value: null };
  if (hasForbiddenChars(value)) {
    return {
      value: null,
      issue: { field: 'comment', message: 'Le commentaire contient des caractères interdits (invisibles ou de contrôle).' },
    };
  }
  const cleaned = cleanText(value, { multiline: false });
  if (cleaned.length > MAX_COMMENT_LENGTH) {
    return {
      value: null,
      issue: { field: 'comment', message: `Le commentaire est trop long (${MAX_COMMENT_LENGTH} caractères au maximum).` },
    };
  }
  return { value: cleaned.length ? cleaned : null };
}

export function validateReason(value: string): { value: string; issue?: Issue } {
  if (hasForbiddenChars(value)) return { value: '', issue: { field: 'reason', message: 'Le motif contient des caractères interdits.' } };
  const cleaned = cleanText(value, { multiline: false });
  if (cleaned.length < MIN_REASON_LENGTH || cleaned.length > MAX_REASON_LENGTH) {
    return {
      value: '',
      issue: { field: 'reason', message: `Le motif est obligatoire (${MIN_REASON_LENGTH} à ${MAX_REASON_LENGTH} caractères).` },
    };
  }
  return { value: cleaned };
}

export function validateContributionDate(date: Date, now: Date): Issue | null {
  if (Number.isNaN(date.getTime())) return { field: 'contributedAt', message: 'Date invalide.' };
  if (date.getTime() > now.getTime() + MAX_FUTURE_SKEW_MS)
    return { field: 'contributedAt', message: 'La date de la transaction ne peut pas être dans le futur.' };
  if (date < EARLIEST_CONTRIBUTION) return { field: 'contributedAt', message: 'La date de la transaction est trop ancienne.' };
  return null;
}

// ----------------------------------------------------------------------------------------------------------- écritures

export type RecordResult =
  | { ok: true; contribution: ContributionDto; duplicate: boolean }
  | { ok: false; code: 'member_not_found' | 'member_left' | 'key_conflict' }
  | { ok: false; code: 'invalid'; issues: Issue[] };

const sameFields = (c: ContributionRow, memberDiscordId: string, kind: TransactionKindName, f: ContributionFields) =>
  c.memberDiscordId === memberDiscordId &&
  c.kind === kind &&
  dec(c.originalAmount) === f.amount &&
  c.contributedAt.getTime() === f.contributedAt.getTime() &&
  (c.comment ?? null) === f.comment;

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

/**
 * Enregistre un don. L'AUTORISATION (permission + hiérarchie) est vérifiée par l'appelant avant cet appel.
 *
 * Anti-doublon : `idempotencyKey` (une par ouverture du formulaire) est unique par auteur. Un double clic ou deux requêtes
 * simultanées avec la même clé n'écrivent qu'UNE ligne ; la seconde reçoit la contribution existante (`duplicate: true`).
 * Une clé réutilisée avec des données différentes est refusée (`key_conflict`).
 */
export async function recordContribution(
  prisma: PrismaClient,
  p: {
    actor: ContributionActor;
    memberDiscordId: string;
    input: { amount: unknown; contributedAt: Date; comment?: string | null | undefined };
    /** Catégorie ; `CONTRIBUTION` par défaut. */
    kind?: TransactionKindName;
    idempotencyKey: string;
    now: Date;
    /** Exécuté DANS la transaction, juste après la création (ex. trace d'un ajout ou d'une reprise) : tout échec annule l'écriture. */
    inTransaction?: (tx: Prisma.TransactionClient, row: { id: string; sessionId: string | null }) => Promise<void>;
  },
): Promise<RecordResult> {
  const issues: Issue[] = [];
  const amount = parseAmount(p.input.amount);
  if (!amount.ok) issues.push({ field: 'amount', message: amount.message });
  const dateIssue = validateContributionDate(p.input.contributedAt, p.now);
  if (dateIssue) issues.push(dateIssue);
  const comment = validateComment(p.input.comment);
  if (comment.issue) issues.push(comment.issue);
  if (issues.length > 0 || !amount.ok) return { ok: false, code: 'invalid', issues };
  const kind: TransactionKindName = p.kind ?? 'CONTRIBUTION';
  const fields: ContributionFields = { amount: amount.value, contributedAt: p.input.contributedAt, comment: comment.value };

  const replay = async (): Promise<RecordResult | null> => {
    const existing = await prisma.contribution.findUnique({
      where: { recordedByDiscordId_idempotencyKey: { recordedByDiscordId: p.actor.discordId, idempotencyKey: p.idempotencyKey } },
      include: { revisions: true },
    });
    if (!existing) return null;
    return sameFields(existing, p.memberDiscordId, kind, fields)
      ? { ok: true, contribution: toContributionDto(existing), duplicate: true }
      : { ok: false, code: 'key_conflict' };
  };

  const already = await replay();
  if (already) return already;

  try {
    return await prisma.$transaction(async (tx) => {
      const donor = await tx.user.findUnique({ where: { discordId: p.memberDiscordId }, select: { discordId: true, inGuild: true } });
      if (!donor) return { ok: false, code: 'member_not_found' } as const;
      if (!donor.inGuild) return { ok: false, code: 'member_left' } as const;
      const row = await tx.contribution.create({
        data: {
          memberDiscordId: donor.discordId,
          kind,
          amount: fields.amount,
          originalAmount: fields.amount,
          contributedAt: fields.contributedAt,
          comment: fields.comment,
          idempotencyKey: p.idempotencyKey,
          recordedByDiscordId: p.actor.discordId,
          recordedByName: p.actor.username.slice(0, 100),
          recordedAt: p.now,
        },
      });
      if (p.inTransaction) await p.inTransaction(tx, { id: row.id, sessionId: row.sessionId });
      // Notification Discord en file DANS la transaction (idempotente ; jamais d'appel à Discord ici).
      await enqueueFinancialNotification(tx, {
        sourceType: 'CONTRIBUTION',
        sourceId: row.id,
        eventKey: `C:${row.id}`,
        eventKind: 'CREATED',
        kind,
        sessionId: row.sessionId,
      });
      // Journal d'audit : identifiants uniquement (les montants vivent dans l'historique, visible selon les permissions).
      await writeAudit(tx, {
        category: 'SYSTEM',
        action: 'contribution.created',
        actorDiscordId: p.actor.discordId,
        actorName: p.actor.username,
        targetType: 'member',
        targetId: donor.discordId,
        details: p.actor.via ? { contributionId: row.id, kind, via: p.actor.via } : { contributionId: row.id, kind },
        ip: p.actor.ip ?? null,
      });
      return { ok: true, contribution: toContributionDto({ ...row, revisions: [] }), duplicate: false } as const;
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      // Requête simultanée avec la même clé : l'autre transaction a gagné ; on renvoie son résultat.
      const raced = await replay();
      if (raced) return raced;
    }
    throw err;
  }
}

export type ReviseResult =
  | { ok: true; contribution: ContributionDto }
  | { ok: false; code: 'not_found' | 'cancelled' | 'archived' }
  | { ok: false; code: 'conflict'; current: ContributionDto | null }
  | { ok: false; code: 'invalid'; issues: Issue[] };

class RollbackConflict extends Error {}

interface ReviseParams {
  actor: ContributionActor;
  contributionId: string;
  expectedVersion: number;
  reason: string;
  now: Date;
}

async function revise(
  prisma: PrismaClient,
  p: ReviseParams,
  kind: 'CORRECTED' | 'CANCELLED',
  changes: { amount?: unknown; contributedAt?: Date | undefined; comment?: string | null | undefined },
): Promise<ReviseResult> {
  const reason = validateReason(p.reason);
  const issues: Issue[] = [];
  if (reason.issue) issues.push(reason.issue);

  let amount: string | undefined;
  if (kind === 'CORRECTED' && changes.amount !== undefined) {
    const a = parseAmount(changes.amount);
    if (!a.ok) issues.push({ field: 'amount', message: a.message });
    else amount = a.value;
  }
  if (kind === 'CORRECTED' && changes.contributedAt !== undefined) {
    const d = validateContributionDate(changes.contributedAt, p.now);
    if (d) issues.push(d);
  }
  let comment: { value: string | null } | undefined;
  if (kind === 'CORRECTED' && changes.comment !== undefined) {
    const c = validateComment(changes.comment);
    if (c.issue) issues.push(c.issue);
    else comment = { value: c.value };
  }
  if (issues.length > 0) return { ok: false, code: 'invalid', issues };

  const current = () =>
    prisma.contribution
      .findUnique({ where: { id: p.contributionId }, include: { revisions: true } })
      .then((r) => (r ? toContributionDto(r) : null));

  try {
    return await prisma.$transaction(async (tx) => {
      const row = await tx.contribution.findUnique({ where: { id: p.contributionId } });
      if (!row) return { ok: false, code: 'not_found' } as const;
      if (row.status === 'CANCELLED') return { ok: false, code: 'cancelled' } as const;
      // Archives en lecture seule (la base les protège aussi : déclencheur de session).
      if (
        !row.sessionId ||
        (await tx.gameSession.findUnique({ where: { id: row.sessionId }, select: { status: true } }))?.status !== 'ACTIVE'
      )
        return { ok: false, code: 'archived' } as const;
      if (row.version !== p.expectedVersion) throw new RollbackConflict();

      const next = {
        amount: amount ?? dec(row.amount),
        contributedAt: changes.contributedAt ?? row.contributedAt,
        comment: comment ? comment.value : row.comment,
      };
      const changedFields: string[] = [];
      if (kind === 'CORRECTED') {
        if (next.amount !== dec(row.amount)) changedFields.push('amount');
        if (next.contributedAt.getTime() !== row.contributedAt.getTime()) changedFields.push('contributedAt');
        if ((next.comment ?? null) !== (row.comment ?? null)) changedFields.push('comment');
        if (changedFields.length === 0) {
          return {
            ok: false,
            code: 'invalid',
            issues: [{ field: 'amount', message: 'Aucune modification : changez au moins un champ.' }],
          } as const;
        }
      }

      const version = row.version + 1;
      // La révision d'abord (la base refuse toute modification d'une contribution sans révision correspondante) ; la clé unique
      // (contributionId, version) départage deux corrections simultanées de la même version.
      const revision = await tx.contributionRevision.create({
        data: {
          contributionId: row.id,
          kind,
          version,
          previousAmount: row.amount,
          newAmount: kind === 'CORRECTED' ? next.amount : null,
          previousContributedAt: row.contributedAt,
          newContributedAt: kind === 'CORRECTED' ? next.contributedAt : null,
          previousComment: row.comment,
          newComment: kind === 'CORRECTED' ? next.comment : null,
          reason: reason.value,
          byDiscordId: p.actor.discordId,
          byName: p.actor.username.slice(0, 100),
          at: p.now,
        },
      });
      const { count } = await tx.contribution.updateMany({
        where: { id: row.id, version: row.version, status: 'ACTIVE' },
        data:
          kind === 'CORRECTED'
            ? {
                amount: next.amount,
                contributedAt: next.contributedAt,
                comment: next.comment,
                version,
                lastModifiedAt: p.now,
                lastModifiedBy: p.actor.username.slice(0, 100),
              }
            : { status: 'CANCELLED', version, lastModifiedAt: p.now, lastModifiedBy: p.actor.username.slice(0, 100) },
      });
      if (count !== 1) throw new RollbackConflict();
      await enqueueFinancialNotification(tx, {
        sourceType: 'CONTRIBUTION',
        sourceId: row.id,
        eventKey: `R:${revision.id}`,
        eventKind: kind,
        kind: row.kind,
        sessionId: row.sessionId,
      });

      await writeAudit(tx, {
        category: 'SYSTEM',
        action: kind === 'CORRECTED' ? 'contribution.corrected' : 'contribution.cancelled',
        actorDiscordId: p.actor.discordId,
        actorName: p.actor.username,
        targetType: 'member',
        targetId: row.memberDiscordId,
        details: { contributionId: row.id, ...(kind === 'CORRECTED' ? { fields: changedFields } : {}) },
        ip: p.actor.ip ?? null,
      });
      const fresh = await tx.contribution.findUniqueOrThrow({ where: { id: row.id }, include: { revisions: true } });
      return { ok: true, contribution: toContributionDto(fresh) } as const;
    });
  } catch (err) {
    if (err instanceof RollbackConflict || isUniqueViolation(err)) return { ok: false, code: 'conflict', current: await current() };
    throw err;
  }
}

/** Corrige montant, date et/ou commentaire (au moins un) avec un motif obligatoire. L'original reste dans `originalAmount` et la révision. */
export function correctContribution(
  prisma: PrismaClient,
  p: ReviseParams & { changes: { amount?: unknown; contributedAt?: Date | undefined; comment?: string | null | undefined } },
): Promise<ReviseResult> {
  return revise(prisma, p, 'CORRECTED', p.changes);
}

/** Annule une contribution (définitif, tracé) : elle n'est plus comptée mais reste visible dans l'historique. */
export function cancelContribution(prisma: PrismaClient, p: ReviseParams): Promise<ReviseResult> {
  return revise(prisma, p, 'CANCELLED', {});
}

// ------------------------------------------------------------------------------------------------------------ lectures

/** Données minimales pour décider d'une autorisation (hiérarchie) avant une écriture. */
export async function findContributionTarget(prisma: PrismaClient, id: string) {
  return prisma.contribution.findUnique({
    where: { id },
    select: { id: true, memberDiscordId: true, status: true, version: true, member: { select: { roleIds: true, inGuild: true } } },
  });
}

export async function findMemberTarget(prisma: PrismaClient, userId: string) {
  return prisma.user.findUnique({ where: { id: userId }, select: { id: true, discordId: true, inGuild: true, roleIds: true } });
}

export interface ContributionSummaryDto {
  /** Somme des contributions (argent rapporté) ACTIVES (annulées exclues). */
  total: string;
  count: number;
  last: { amount: string; contributedAt: string } | null;
  /** Argent dépensé (fourni au joueur par le clan), bénéfice net, ratio de rentabilité, statut : voir `FinanceFigures`. */
  finance: FinanceFigures;
  lastExpense: { amount: string; contributedAt: string } | null;
}

async function rankOf(prisma: PrismaClient, discordId: string, sessionId: string): Promise<number | null> {
  const rows = await prisma.$queryRaw<{ rank: bigint }[]>(Prisma.sql`
    SELECT t.rank FROM (
      SELECT c."memberDiscordId" AS did, RANK() OVER (ORDER BY SUM(c."amount") DESC) AS rank
      FROM "Contribution" c WHERE c."sessionId" = ${sessionId} AND c."status" = 'ACTIVE' AND c."kind" = 'CONTRIBUTION' GROUP BY c."memberDiscordId"
    ) t WHERE t.did = ${discordId}`);
  const first = rows[0];
  return first ? Number(first.rank) : null;
}

export interface MemberContributionView {
  summary?: ContributionSummaryDto;
  /** Classement général des contributeurs (rang ex æquo : 1, 2, 2, 4…) ; null si le membre n'a aucune contribution active. */
  rank?: number | null;
  /** Rang de rentabilité (ratio puis bénéfice net) sur toute la période ; null si le joueur est non classé. */
  profitRank?: number | null;
  /** Rang pour chacun des classements alternatifs (net, rapporté, dépensé, nombre de contributions). */
  ranks?: Record<RankingSort, number | null>;
  history?: { items: ContributionDto[]; total: number; page: number; pageSize: number; pageCount: number; cancelledCount: number };
}

/** Lecture d'un membre, section par section : l'appelant n'active que celles que ses permissions autorisent. */
export async function getMemberContributionView(
  prisma: PrismaClient,
  discordId: string,
  sections: {
    summary: boolean;
    rank: boolean;
    history: { page: number; pageSize: number; kind?: 'all' | TransactionKindName } | false;
  },
  sessionId?: string,
): Promise<MemberContributionView> {
  const out: MemberContributionView = {};
  const sid = await resolveSessionId(prisma, sessionId);
  const all = resolvePeriod({ kind: 'all', now: new Date() });
  const allPeriod = all.ok ? all.period : { kind: 'all' as const, from: null, to: null };
  const fin = sections.summary || sections.rank ? await getMemberFinance(prisma, discordId, allPeriod, sid) : null;
  if (sections.summary && fin) {
    const [agg, last] = await Promise.all([
      prisma.contribution.aggregate({
        where: { sessionId: sid, memberDiscordId: discordId, status: 'ACTIVE', kind: 'CONTRIBUTION' },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      prisma.contribution.findFirst({
        where: { sessionId: sid, memberDiscordId: discordId, status: 'ACTIVE', kind: 'CONTRIBUTION' },
        orderBy: [{ contributedAt: 'desc' }, { id: 'desc' }],
        select: { amount: true, contributedAt: true },
      }),
    ]);
    out.summary = {
      total: agg._sum.amount ? dec(agg._sum.amount) : '0',
      count: agg._count._all,
      last: last ? { amount: dec(last.amount), contributedAt: last.contributedAt.toISOString() } : null,
      finance: fin.figures,
      lastExpense: fin.lastExpense,
    };
  }
  if (sections.rank && fin) {
    out.rank = await rankOf(prisma, discordId, sid);
    out.profitRank = fin.ranks.ratio;
    out.ranks = fin.ranks;
  }
  if (sections.history) {
    const { page, pageSize } = sections.history;
    const where = {
      sessionId: sid,
      memberDiscordId: discordId,
      ...(sections.history.kind && sections.history.kind !== 'all' ? { kind: sections.history.kind } : {}),
    };
    const [total, cancelledCount, rows] = await Promise.all([
      prisma.contribution.count({ where }),
      prisma.contribution.count({ where: { ...where, status: 'CANCELLED' } }),
      prisma.contribution.findMany({
        where,
        orderBy: [{ contributedAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { revisions: true },
      }),
    ]);
    out.history = {
      items: rows.map(toContributionDto),
      total,
      page,
      pageSize,
      pageCount: Math.max(1, Math.ceil(total / pageSize)),
      cancelledCount,
    };
  }
  return out;
}

// ----------------------------------------------------------------------------------------------------------- classement

export interface LeaderboardEntry {
  rank: number;
  /** Identifiant du membre sur le site (même identifiant que la liste des membres), jamais l'ID Discord. */
  memberId: string;
  displayName: string;
  username: string;
  avatarUrl: string;
  robPseudo: string | null;
  inGuild: boolean;
  total: string;
  count: number;
  lastContributionAt: string;
}

export interface LeaderboardPage {
  entries: LeaderboardEntry[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  /** Totaux de la période, indépendants de la recherche. */
  summary: { total: string; contributors: number; count: number };
  period: { kind: ResolvedPeriod['kind']; from: string | null; to: string | null };
}

export const MAX_LEADERBOARD_PAGE_SIZE = 100;

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

interface LeaderboardRow {
  rank: bigint;
  total: string;
  cnt: number;
  last: Date;
  id: string;
  discordId: string;
  username: string;
  globalName: string | null;
  avatar: string | null;
  robPseudo: string | null;
  inGuild: boolean;
  rows: bigint;
}

/**
 * Classement des contributeurs sur une période : somme EXACTE (NUMERIC) des contributions actives, rang ex æquo
 * (RANK) calculé AVANT la recherche (chercher un membre ne change pas son rang). Seules les contributions dont la date
 * de don est dans [from, to[ comptent. Ce n'est qu'une mesure de la contribution financière enregistrée.
 */
export async function getLeaderboard(
  prisma: PrismaClient,
  p: { period: ResolvedPeriod; q?: string | undefined; page: number; pageSize: number; sessionId?: string },
): Promise<LeaderboardPage> {
  const { from, to } = p.period;
  const sid = await resolveSessionId(prisma, p.sessionId);
  const range = Prisma.sql`${from ? Prisma.sql`AND c."contributedAt" >= ${from}` : Prisma.empty} ${to ? Prisma.sql`AND c."contributedAt" < ${to}` : Prisma.empty}`;
  const q = p.q?.trim();
  const search = q
    ? Prisma.sql`WHERE (u."username" ILIKE ${`%${escapeLike(q)}%`} OR u."globalName" ILIKE ${`%${escapeLike(q)}%`} OR u."robPseudo" ILIKE ${`%${escapeLike(q)}%`})`
    : Prisma.empty;
  const offset = (p.page - 1) * p.pageSize;

  const [rows, totals] = await Promise.all([
    prisma.$queryRaw<LeaderboardRow[]>(Prisma.sql`
      WITH agg AS (
        SELECT c."memberDiscordId" AS did, SUM(c."amount") AS total, COUNT(*)::int AS cnt, MAX(c."contributedAt") AS last
        FROM "Contribution" c WHERE c."sessionId" = ${sid} AND c."status" = 'ACTIVE' AND c."kind" = 'CONTRIBUTION' ${range} GROUP BY c."memberDiscordId"
      ), ranked AS (
        SELECT agg.*, RANK() OVER (ORDER BY agg.total DESC) AS rank FROM agg
      )
      SELECT r.rank, r.total::text AS total, r.cnt, r.last, u."id", u."discordId", u."username", u."globalName", u."avatar",
             u."robPseudo", u."inGuild", COUNT(*) OVER() AS rows
      FROM ranked r JOIN "User" u ON u."discordId" = r.did
      ${search}
      ORDER BY r.rank ASC, r.cnt DESC, lower(u."username") ASC, u."id" ASC
      LIMIT ${p.pageSize} OFFSET ${offset}`),
    prisma.$queryRaw<{ total: string | null; contributors: bigint; cnt: bigint }[]>(Prisma.sql`
      SELECT COALESCE(SUM(c."amount"), 0)::text AS total, COUNT(DISTINCT c."memberDiscordId") AS contributors, COUNT(*) AS cnt
      FROM "Contribution" c WHERE c."sessionId" = ${sid} AND c."status" = 'ACTIVE' AND c."kind" = 'CONTRIBUTION' ${range}`),
  ]);
  const t = totals[0];
  const total = Number(rows[0]?.rows ?? 0);
  return {
    entries: rows.map((r) => ({
      rank: Number(r.rank),
      memberId: r.id,
      displayName: r.globalName?.trim() ? r.globalName : r.username,
      username: r.username,
      avatarUrl: avatarUrl(r.discordId, r.avatar, 64),
      robPseudo: r.robPseudo,
      inGuild: r.inGuild,
      total: r.total,
      count: r.cnt,
      lastContributionAt: r.last.toISOString(),
    })),
    total,
    page: p.page,
    pageSize: p.pageSize,
    pageCount: Math.max(1, Math.ceil(total / p.pageSize)),
    summary: { total: t?.total ?? '0', contributors: Number(t?.contributors ?? 0), count: Number(t?.cnt ?? 0) },
    period: { kind: p.period.kind, from: from?.toISOString() ?? null, to: to?.toISOString() ?? null },
  };
}
