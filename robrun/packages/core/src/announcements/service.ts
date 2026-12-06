import type { AnnouncementImportance, Prisma, PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { isSnowflake } from '../discord/snowflake';
import { cleanText, hasForbiddenChars } from '../text';

export const IMPORTANCES = ['INFO', 'IMPORTANT', 'URGENT'] as const satisfies readonly AnnouncementImportance[];
export const ANNOUNCEMENT_LIMITS = { title: 120, content: 5000, roles: 25 } as const;
export const ANNOUNCEMENT_STATUSES = ['active', 'scheduled', 'expired', 'archived', 'all'] as const;
export type AnnouncementStatus = (typeof ANNOUNCEMENT_STATUSES)[number];
const MAX_FUTURE_MS = 2 * 365 * 24 * 3600 * 1000;

/** Annonce telle que la voit un MEMBRE : jamais la liste des rôles visés ni l'historique de gestion. */
export interface AnnouncementDto {
  id: string;
  title: string;
  content: string;
  importance: AnnouncementImportance;
  pinned: boolean;
  publishAt: string;
  expiresAt: string | null;
  author: string;
}

export interface ManagedAnnouncementDto extends AnnouncementDto {
  status: Exclude<AnnouncementStatus, 'all'>;
  archivedAt: string | null;
  version: number;
  /** Rôles visés (vide = tous les détenteurs de `announcements.view`). `missing` : rôle supprimé du serveur. */
  roles: { id: string; name: string; missing: boolean }[];
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

type Row = Prisma.AnnouncementGetPayload<{ include: { roles: true } }>;

export interface AnnouncementInput {
  title: string;
  content: string;
  importance: AnnouncementImportance;
  pinned: boolean;
  publishAt: Date | null;
  expiresAt: Date | null;
  roleIds: string[];
}
export interface AnnouncementIssue {
  field: string;
  message: string;
}

export function validateAnnouncementInput(
  input: Partial<AnnouncementInput>,
  now: Date,
  opts: { partial: boolean },
): { ok: true; value: Partial<AnnouncementInput> } | { ok: false; issues: AnnouncementIssue[] } {
  const issues: AnnouncementIssue[] = [];
  const value: Partial<AnnouncementInput> = {};
  if (input.title !== undefined) {
    const t = cleanText(input.title);
    if (hasForbiddenChars(input.title) || t.length < 1 || t.length > ANNOUNCEMENT_LIMITS.title)
      issues.push({ field: 'title', message: `Le titre doit comporter 1 à ${ANNOUNCEMENT_LIMITS.title} caractères.` });
    else value.title = t;
  } else if (!opts.partial) issues.push({ field: 'title', message: 'Le titre est obligatoire.' });
  if (input.content !== undefined) {
    const c = cleanText(input.content, { multiline: true });
    if (c.length < 1 || [...c].length > ANNOUNCEMENT_LIMITS.content)
      issues.push({ field: 'content', message: `Le contenu doit comporter 1 à ${ANNOUNCEMENT_LIMITS.content} caractères.` });
    else value.content = c;
  } else if (!opts.partial) issues.push({ field: 'content', message: 'Le contenu est obligatoire.' });
  if (input.importance !== undefined) value.importance = input.importance;
  if (input.pinned !== undefined) value.pinned = input.pinned;
  if (input.roleIds !== undefined) {
    const ids = [...new Set(input.roleIds)];
    if (ids.length > ANNOUNCEMENT_LIMITS.roles) issues.push({ field: 'roleIds', message: `Au plus ${ANNOUNCEMENT_LIMITS.roles} rôles.` });
    else if (!ids.every(isSnowflake)) issues.push({ field: 'roleIds', message: 'Identifiant de rôle invalide.' });
    else value.roleIds = ids;
  }
  if (input.publishAt !== undefined) {
    if (input.publishAt && input.publishAt.getTime() > now.getTime() + MAX_FUTURE_MS)
      issues.push({ field: 'publishAt', message: 'Date de publication trop lointaine (2 ans maximum).' });
    else value.publishAt = input.publishAt;
  }
  if (input.expiresAt !== undefined) {
    if (input.expiresAt && input.expiresAt.getTime() > now.getTime() + 5 * MAX_FUTURE_MS)
      issues.push({ field: 'expiresAt', message: "Date d'expiration trop lointaine." });
    else if (input.expiresAt && input.expiresAt.getTime() <= now.getTime())
      issues.push({ field: 'expiresAt', message: "La date d'expiration est déjà passée." });
    else value.expiresAt = input.expiresAt;
  }
  return issues.length ? { ok: false, issues } : { ok: true, value };
}

function statusOf(row: Pick<Row, 'archivedAt' | 'publishAt' | 'expiresAt'>, now: Date): Exclude<AnnouncementStatus, 'all'> {
  if (row.archivedAt) return 'archived';
  if (row.publishAt > now) return 'scheduled';
  if (row.expiresAt && row.expiresAt <= now) return 'expired';
  return 'active';
}

const toDto = (r: Row): AnnouncementDto => ({
  id: r.id,
  title: r.title,
  content: r.content,
  importance: r.importance,
  pinned: r.pinned,
  publishAt: r.publishAt.toISOString(),
  expiresAt: r.expiresAt?.toISOString() ?? null,
  author: r.createdBy,
});

async function toManaged(prisma: PrismaClient, rows: Row[], now: Date): Promise<ManagedAnnouncementDto[]> {
  const ids = [...new Set(rows.flatMap((r) => r.roles.map((x) => x.roleId)))];
  const known = ids.length
    ? await prisma.discordRole.findMany({ where: { id: { in: ids }, deletedAt: null }, select: { id: true, name: true } })
    : [];
  const names = new Map(known.map((r) => [r.id, r.name]));
  return rows.map((r) => ({
    ...toDto(r),
    status: statusOf(r, now),
    archivedAt: r.archivedAt?.toISOString() ?? null,
    version: r.version,
    roles: r.roles.map((x) => ({ id: x.roleId, name: names.get(x.roleId) ?? 'Rôle supprimé', missing: !names.has(x.roleId) })),
    updatedBy: r.updatedBy,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));
}

/**
 * Annonces VISIBLES par un membre, d'après ses rôles ACTUELS (fournis par la garde, jamais par le client) : publiées, non
 * expirées, non archivées, et soit sans ciblage, soit ciblant au moins un de ses rôles. Épinglées d'abord.
 */
export async function listVisibleAnnouncements(
  prisma: PrismaClient,
  p: { roleIds: readonly string[]; now: Date; limit?: number },
): Promise<AnnouncementDto[]> {
  const rows = await prisma.announcement.findMany({
    where: {
      archivedAt: null,
      publishAt: { lte: p.now },
      AND: [
        { OR: [{ expiresAt: null }, { expiresAt: { gt: p.now } }] },
        { OR: [{ roles: { none: {} } }, ...(p.roleIds.length ? [{ roles: { some: { roleId: { in: [...p.roleIds] } } } }] : [])] },
      ],
    },
    include: { roles: true },
    orderBy: [{ pinned: 'desc' }, { publishAt: 'desc' }, { id: 'asc' }],
    take: Math.min(p.limit ?? 50, 100),
  });
  return rows.map(toDto);
}

/** Vue de GESTION : toutes les annonces, quel que soit leur état ou leur ciblage. Réservée aux gestionnaires (contrôlé par l'appelant). */
export async function listManagedAnnouncements(
  prisma: PrismaClient,
  p: { status: AnnouncementStatus; now: Date; page: number; pageSize: number },
): Promise<{ announcements: ManagedAnnouncementDto[]; total: number; page: number; pageSize: number; pageCount: number }> {
  const { now } = p;
  const where: Prisma.AnnouncementWhereInput =
    p.status === 'archived'
      ? { archivedAt: { not: null } }
      : p.status === 'scheduled'
        ? { archivedAt: null, publishAt: { gt: now } }
        : p.status === 'expired'
          ? { archivedAt: null, publishAt: { lte: now }, expiresAt: { lte: now } }
          : p.status === 'active'
            ? { archivedAt: null, publishAt: { lte: now }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }
            : {};
  const pageSize = Math.min(Math.max(1, p.pageSize), 50);
  const page = Math.max(1, p.page);
  const [total, rows] = await Promise.all([
    prisma.announcement.count({ where }),
    prisma.announcement.findMany({
      where,
      include: { roles: true },
      orderBy: [{ pinned: 'desc' }, { publishAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  return { announcements: await toManaged(prisma, rows, now), total, page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}

export interface AnnouncementActor {
  discordId: string;
  username: string;
  ip?: string | null;
}

export type AnnouncementResult =
  | { ok: true; announcement: ManagedAnnouncementDto }
  | { ok: false; code: 'not_found' }
  | { ok: false; code: 'conflict'; current: ManagedAnnouncementDto }
  | { ok: false; code: 'archived' }
  | { ok: false; code: 'invalid'; issues: AnnouncementIssue[] };

async function unknownRoles(tx: Prisma.TransactionClient, roleIds: readonly string[]): Promise<string[]> {
  if (roleIds.length === 0) return [];
  const found = await tx.discordRole.findMany({ where: { id: { in: [...roleIds] }, deletedAt: null }, select: { id: true } });
  const ok = new Set(found.map((r) => r.id));
  return roleIds.filter((r) => !ok.has(r));
}

export async function createAnnouncement(
  prisma: PrismaClient,
  actor: AnnouncementActor,
  input: AnnouncementInput,
  now: Date,
): Promise<AnnouncementResult> {
  const publishAt = input.publishAt ?? now;
  if (input.expiresAt && input.expiresAt <= publishAt)
    return {
      ok: false,
      code: 'invalid',
      issues: [{ field: 'expiresAt', message: "L'expiration doit être postérieure à la publication." }],
    };
  return prisma.$transaction(async (tx) => {
    const bad = await unknownRoles(tx, input.roleIds);
    if (bad.length)
      return {
        ok: false as const,
        code: 'invalid' as const,
        issues: [{ field: 'roleIds', message: 'Un des rôles visés n’existe pas (ou plus) sur le serveur.' }],
      };
    const row = await tx.announcement.create({
      data: {
        title: input.title,
        content: input.content,
        importance: input.importance,
        pinned: input.pinned,
        publishAt,
        expiresAt: input.expiresAt,
        createdById: actor.discordId,
        createdBy: actor.username.slice(0, 100),
        roles: { create: input.roleIds.map((roleId) => ({ roleId })) },
      },
      include: { roles: true },
    });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'announcement.created',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'announcement',
      targetId: row.id,
      details: { importance: row.importance, pinned: row.pinned, roles: input.roleIds.length },
      ip: actor.ip ?? null,
    });
    return { ok: true as const, announcement: (await toManaged(prisma, [row], now))[0]! };
  });
}

async function loadManaged(prisma: PrismaClient, id: string, now: Date): Promise<ManagedAnnouncementDto | null> {
  const row = await prisma.announcement.findUnique({ where: { id }, include: { roles: true } });
  return row ? (await toManaged(prisma, [row], now))[0]! : null;
}

/** Modification avec concurrence optimiste (`expectedVersion`). Une annonce archivée doit d'abord être restaurée. */
export async function updateAnnouncement(
  prisma: PrismaClient,
  actor: AnnouncementActor,
  id: string,
  expectedVersion: number,
  patch: Partial<AnnouncementInput>,
  now: Date,
): Promise<AnnouncementResult> {
  const result = await prisma.$transaction(async (tx): Promise<AnnouncementResult | 'retry-read'> => {
    const current = await tx.announcement.findUnique({ where: { id }, include: { roles: true } });
    if (!current) return { ok: false, code: 'not_found' };
    if (current.archivedAt) return { ok: false, code: 'archived' };
    if (patch.roleIds) {
      const bad = await unknownRoles(tx, patch.roleIds);
      if (bad.length)
        return {
          ok: false,
          code: 'invalid',
          issues: [{ field: 'roleIds', message: 'Un des rôles visés n’existe pas (ou plus) sur le serveur.' }],
        };
    }
    const publishAt = patch.publishAt ?? current.publishAt;
    const expiresAt = patch.expiresAt === undefined ? current.expiresAt : patch.expiresAt;
    if (expiresAt && expiresAt <= publishAt)
      return {
        ok: false,
        code: 'invalid',
        issues: [{ field: 'expiresAt', message: "L'expiration doit être postérieure à la publication." }],
      };
    const { roleIds } = patch;
    const { count } = await tx.announcement.updateMany({
      where: { id, version: expectedVersion, archivedAt: null },
      data: {
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.content !== undefined ? { content: patch.content } : {}),
        ...(patch.importance !== undefined ? { importance: patch.importance } : {}),
        ...(patch.pinned !== undefined ? { pinned: patch.pinned } : {}),
        ...(patch.publishAt ? { publishAt: patch.publishAt } : {}),
        ...(patch.expiresAt !== undefined ? { expiresAt: patch.expiresAt } : {}),
        version: { increment: 1 },
        updatedBy: actor.username.slice(0, 100),
      },
    });
    if (count === 0) return 'retry-read';
    if (roleIds) {
      await tx.announcementRole.deleteMany({ where: { announcementId: id } });
      if (roleIds.length) await tx.announcementRole.createMany({ data: roleIds.map((roleId) => ({ announcementId: id, roleId })) });
    }
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'announcement.updated',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'announcement',
      targetId: id,
      details: { fields: Object.keys(patch) },
      ip: actor.ip ?? null,
    });
    return { ok: true, announcement: (await loadManaged(tx as unknown as PrismaClient, id, now))! };
  });
  if (result !== 'retry-read') return result;
  const latest = await loadManaged(prisma, id, now);
  if (!latest) return { ok: false, code: 'not_found' };
  if (latest.archivedAt) return { ok: false, code: 'archived' };
  return { ok: false, code: 'conflict', current: latest };
}

/** Archivage / restauration (jamais de suppression). Même concurrence optimiste. */
export async function setAnnouncementArchived(
  prisma: PrismaClient,
  actor: AnnouncementActor,
  id: string,
  expectedVersion: number,
  archived: boolean,
  now: Date,
): Promise<AnnouncementResult> {
  const done = await prisma.$transaction(async (tx) => {
    const { count } = await tx.announcement.updateMany({
      where: { id, version: expectedVersion },
      data: { archivedAt: archived ? now : null, version: { increment: 1 }, updatedBy: actor.username.slice(0, 100) },
    });
    if (count === 0) return false;
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: archived ? 'announcement.archived' : 'announcement.restored',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'announcement',
      targetId: id,
      ip: actor.ip ?? null,
    });
    return true;
  });
  const latest = await loadManaged(prisma, id, now);
  if (!latest) return { ok: false, code: 'not_found' };
  return done ? { ok: true, announcement: latest } : { ok: false, code: 'conflict', current: latest };
}
