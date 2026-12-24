/**
 * Centre de notifications du SITE (phase 13.7) : notifications par membre, lues/non lues, catégories, priorités, regroupement des
 * notifications similaires, prévention des doublons, préférences et horaires silencieux (heure du clan).
 *
 * Règles :
 * - Aucun envoi réel ici : ni Discord, ni Web Push (voir `shouldDeliverOutward`, seule porte prévue pour ces canaux, désactivés).
 * - Les producteurs n'écrivent JAMAIS de montant, de solde ni de donnée financière (le texte est visible dans la liste et la cloche).
 * - Un membre ne lit, ne modifie et ne supprime que SES notifications (toutes les requêtes filtrent sur `userId`).
 * - Le lien est toujours un chemin interne (« /… »), jamais une URL externe.
 */
import type { PrismaClient } from '@robrun/db';
import { toParisLocal } from '../events/time';

export const NOTIFICATION_CATEGORIES = ['SYSTEM', 'EVENTS', 'PROGRESSION', 'REMINDERS', 'AUTOMATION', 'ANNOUNCEMENTS'] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];
export const NOTIFICATION_PRIORITIES = ['LOW', 'NORMAL', 'HIGH'] as const;
export type NotificationPriority = (typeof NOTIFICATION_PRIORITIES)[number];

export const CATEGORY_LABELS: Record<NotificationCategory, string> = {
  SYSTEM: 'Système',
  EVENTS: 'Opérations',
  PROGRESSION: 'Progression',
  REMINDERS: 'Rappels',
  AUTOMATION: 'Automatisations',
  ANNOUNCEMENTS: 'Annonces',
};
export const PRIORITY_LABELS: Record<NotificationPriority, string> = { LOW: 'Faible', NORMAL: 'Normale', HIGH: 'Importante' };

export class NotificationError extends Error {
  constructor(
    readonly code: 'invalid' | 'not_found',
    message: string,
  ) {
    super(message);
  }
}

export interface NotifyInput {
  userId: string;
  category: NotificationCategory;
  priority?: NotificationPriority;
  title: string;
  body?: string;
  href?: string | null;
  /** Clé d'idempotence par membre : la même clé ne crée jamais deux notifications. */
  dedupeKey: string;
  /** Notifications similaires NON LUES : regroupées en une seule ligne avec un compteur. */
  groupKey?: string | null;
}
export interface NotifyResult {
  status: 'created' | 'grouped' | 'duplicate' | 'muted';
  id?: string;
}

export function isCategory(v: unknown): v is NotificationCategory {
  return typeof v === 'string' && (NOTIFICATION_CATEGORIES as readonly string[]).includes(v);
}
export function isPriority(v: unknown): v is NotificationPriority {
  return typeof v === 'string' && (NOTIFICATION_PRIORITIES as readonly string[]).includes(v);
}

/** Texte brut : caractères de contrôle, invisibles et de direction retirés, espaces normalisés. */
export function cleanText(v: string, max: number): string {
  return v
    .replace(/[\p{Cc}\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Chemin interne sûr (« /page?x=y »), sinon `null`. */
export function safeHref(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  return /^\/[A-Za-z0-9/_\-?=&%.]{0,200}$/.test(v) && !v.startsWith('//') ? v : null;
}

export async function notify(db: PrismaClient, input: NotifyInput): Promise<NotifyResult> {
  if (!isCategory(input.category)) throw new NotificationError('invalid', 'Catégorie inconnue.');
  const priority = input.priority ?? 'NORMAL';
  if (!isPriority(priority)) throw new NotificationError('invalid', 'Priorité inconnue.');
  const title = cleanText(input.title, 120);
  if (!title) throw new NotificationError('invalid', 'Titre obligatoire.');
  const body = cleanText(input.body ?? '', 400);
  const dedupeKey = cleanText(input.dedupeKey, 120);
  if (!dedupeKey) throw new NotificationError('invalid', 'Clé de doublon obligatoire.');
  if (input.href !== undefined && input.href !== null && safeHref(input.href) === null)
    throw new NotificationError('invalid', 'Lien interne invalide.');
  const href = input.href === undefined || input.href === null ? null : safeHref(input.href);
  const groupKey = input.groupKey ? cleanText(input.groupKey, 120) : null;

  const prefs = await db.notificationPrefs.findUnique({ where: { userId: input.userId } });
  if (prefs?.mutedCategories.includes(input.category)) return { status: 'muted' };

  if (await db.userNotification.findUnique({ where: { userId_dedupeKey: { userId: input.userId, dedupeKey } }, select: { id: true } }))
    return { status: 'duplicate' };

  if (groupKey) {
    const open = await db.userNotification.findFirst({
      where: { userId: input.userId, groupKey, readAt: null },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    if (open) {
      await db.userNotification.update({
        where: { id: open.id },
        data: { count: { increment: 1 }, title, body, href, priority, updatedAt: new Date() },
      });
      return { status: 'grouped', id: open.id };
    }
  }
  try {
    const row = await db.userNotification.create({
      data: { userId: input.userId, category: input.category, priority, title, body, href, dedupeKey, groupKey },
      select: { id: true },
    });
    return { status: 'created', id: row.id };
  } catch (e) {
    // Course entre deux producteurs : la contrainte unique (membre, clé) garantit l'absence de doublon.
    if ((e as { code?: string }).code === 'P2002') return { status: 'duplicate' };
    throw e;
  }
}

export interface NotificationDto {
  id: string;
  category: NotificationCategory;
  categoryLabel: string;
  priority: NotificationPriority;
  title: string;
  body: string;
  href: string | null;
  count: number;
  read: boolean;
  createdAt: string;
  updatedAt: string;
}
export interface NotificationList {
  items: NotificationDto[];
  unread: number;
  byCategory: Record<NotificationCategory, number>;
  nextCursor: string | null;
}

export async function listNotifications(
  db: PrismaClient,
  userId: string,
  opts: { category?: NotificationCategory; unreadOnly?: boolean; limit?: number; cursor?: string | null } = {},
): Promise<NotificationList> {
  const limit = Math.max(1, Math.min(50, opts.limit ?? 20));
  const rows = await db.userNotification.findMany({
    where: {
      userId,
      ...(opts.category ? { category: opts.category } : {}),
      ...(opts.unreadOnly ? { readAt: null } : {}),
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
  });
  const page = rows.slice(0, limit);
  const unreadRows = await db.userNotification.groupBy({ by: ['category'], where: { userId, readAt: null }, _count: { _all: true } });
  const byCategory = Object.fromEntries(NOTIFICATION_CATEGORIES.map((c) => [c, 0])) as Record<NotificationCategory, number>;
  for (const r of unreadRows) if (isCategory(r.category)) byCategory[r.category] = r._count._all;
  return {
    items: page.map((r) => ({
      id: r.id,
      category: r.category as NotificationCategory,
      categoryLabel: CATEGORY_LABELS[r.category as NotificationCategory],
      priority: r.priority as NotificationPriority,
      title: r.title,
      body: r.body,
      href: safeHref(r.href),
      count: r.count,
      read: r.readAt !== null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    })),
    unread: Object.values(byCategory).reduce((a, b) => a + b, 0),
    byCategory,
    nextCursor: rows.length > limit ? page[page.length - 1]!.id : null,
  };
}

export async function unreadCount(db: PrismaClient, userId: string): Promise<number> {
  return db.userNotification.count({ where: { userId, readAt: null } });
}

/** Marque une notification comme lue (la sienne uniquement ; inconnue ou d'un autre membre = « introuvable »). */
export async function markRead(db: PrismaClient, userId: string, id: string): Promise<void> {
  const r = await db.userNotification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
  if (r.count === 0 && !(await db.userNotification.findFirst({ where: { id, userId }, select: { id: true } })))
    throw new NotificationError('not_found', 'Notification introuvable.');
}

export async function markAllRead(db: PrismaClient, userId: string, category?: NotificationCategory): Promise<number> {
  const r = await db.userNotification.updateMany({
    where: { userId, readAt: null, ...(category ? { category } : {}) },
    data: { readAt: new Date() },
  });
  return r.count;
}

export async function removeNotification(db: PrismaClient, userId: string, id: string): Promise<void> {
  const r = await db.userNotification.deleteMany({ where: { id, userId } });
  if (r.count === 0) throw new NotificationError('not_found', 'Notification introuvable.');
}

export interface NotificationPrefsDto {
  mutedCategories: NotificationCategory[];
  quietStart: string | null;
  quietEnd: string | null;
}

export async function getPrefs(db: PrismaClient, userId: string): Promise<NotificationPrefsDto> {
  const p = await db.notificationPrefs.findUnique({ where: { userId } });
  return {
    mutedCategories: (p?.mutedCategories ?? []).filter(isCategory),
    quietStart: p?.quietStart ?? null,
    quietEnd: p?.quietEnd ?? null,
  };
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export async function savePrefs(db: PrismaClient, userId: string, input: NotificationPrefsDto): Promise<NotificationPrefsDto> {
  const muted = [...new Set(input.mutedCategories)];
  if (!muted.every(isCategory)) throw new NotificationError('invalid', 'Catégorie inconnue.');
  const qs = input.quietStart ?? null;
  const qe = input.quietEnd ?? null;
  if ((qs === null) !== (qe === null)) throw new NotificationError('invalid', 'Indiquez le début ET la fin des horaires silencieux.');
  if ((qs && !HHMM.test(qs)) || (qe && !HHMM.test(qe))) throw new NotificationError('invalid', 'Heure invalide (HH:MM).');
  await db.notificationPrefs.upsert({
    where: { userId },
    create: { userId, mutedCategories: muted, quietStart: qs, quietEnd: qe },
    update: { mutedCategories: muted, quietStart: qs, quietEnd: qe },
  });
  return { mutedCategories: muted, quietStart: qs, quietEnd: qe };
}

/** Vrai pendant les horaires silencieux (heure du clan ; la plage peut passer minuit). */
export function isQuietNow(prefs: Pick<NotificationPrefsDto, 'quietStart' | 'quietEnd'>, now: Date): boolean {
  if (!prefs.quietStart || !prefs.quietEnd) return false;
  const local = toParisLocal(now); // YYYY-MM-DDTHH:mm, heure du clan
  const cur = Number(local.slice(11, 13)) * 60 + Number(local.slice(14, 16));
  const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  const a = toMin(prefs.quietStart);
  const b = toMin(prefs.quietEnd);
  if (a === b) return false;
  return a < b ? cur >= a && cur < b : cur >= a || cur < b;
}

/**
 * Porte unique des canaux EXTERNES (Discord, Web Push) : toujours `false` tant que ces canaux ne sont pas autorisés.
 * Elle existe pour que la compatibilité (catégorie coupée, horaires silencieux, priorité) soit déjà testée.
 */
export function shouldDeliverOutward(
  prefs: NotificationPrefsDto,
  category: NotificationCategory,
  priority: NotificationPriority,
  now: Date,
  channelEnabled = false,
): boolean {
  if (!channelEnabled) return false;
  if (prefs.mutedCategories.includes(category)) return false;
  if (isQuietNow(prefs, now) && priority !== 'HIGH') return false;
  return true;
}
