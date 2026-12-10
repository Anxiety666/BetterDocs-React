import { randomBytes } from 'node:crypto';
import type { Db, PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { isSnowflake } from '../discord/snowflake';
import type { EventActor } from '../events/service';
import type { PermissionKey } from '../permissions';

/**
 * Annonce collective du départ sur Discord. Un départ planifié SANS salon configuré n'a aucune ligne de publication : ce service la crée
 * (ou relance une publication en erreur) pour un départ DÉJÀ créé, sans l'annuler ni toucher aux inscriptions. Aucune écriture financière.
 * Anti-doublon : une seule ligne `ClanEventDiscord` par opération (clé primaire), verrou advisory, un message publié n'est jamais republié.
 */
export type PublicationState = 'NOT_PUBLISHED' | 'PENDING' | 'PUBLISHED' | 'ERROR';

export const PUBLICATION_LABELS: Record<PublicationState, string> = {
  NOT_PUBLISHED: 'Non publié',
  PENDING: 'En attente',
  PUBLISHED: 'Publié',
  ERROR: 'En erreur',
};

/** Causes d'échec (codes stables posés par la synchronisation) en français. */
export const PUBLICATION_ERRORS: Record<string, string> = {
  channel_not_found: 'Salon introuvable ou inaccessible au bot.',
  missing_permissions: 'Le bot n’a pas les droits nécessaires dans ce salon.',
  channel_not_private: 'Ce salon n’est pas autorisé pour la publication.',
  mention_not_allowed: 'Le rôle à notifier ne peut pas être mentionné.',
  message_missing: 'Le message a été supprimé sur Discord.',
  discord_unavailable: 'Discord était injoignable.',
  rejected: 'Discord a refusé le message.',
  unknown: 'Erreur inattendue.',
};

export interface PublicationDto {
  state: PublicationState;
  label: string;
  channelId: string | null;
  messageId: string | null;
  lastError: string | null;
  lastErrorLabel: string | null;
  publishedAt: string | null;
}

export const discordMessageLink = (guildId: string | null, channelId: string | null, messageId: string | null): string | null =>
  guildId && channelId && messageId && isSnowflake(guildId) && isSnowflake(channelId) && isSnowflake(messageId)
    ? `https://discord.com/channels/${guildId}/${channelId}/${messageId}`
    : null;

type Row = {
  status: string;
  channelId: string;
  messageId: string | null;
  lastError: string | null;
  publishedAt: Date | null;
  deleteRequested: boolean;
} | null;

export function publicationOf(row: Row): PublicationDto {
  if (!row || row.status === 'DELETED' || row.deleteRequested)
    return {
      state: 'NOT_PUBLISHED',
      label: PUBLICATION_LABELS.NOT_PUBLISHED,
      channelId: null,
      messageId: null,
      lastError: null,
      lastErrorLabel: null,
      publishedAt: null,
    };
  const state: PublicationState = row.status === 'PUBLISHED' ? 'PUBLISHED' : row.status === 'ERROR' ? 'ERROR' : 'PENDING';
  return {
    state,
    label: PUBLICATION_LABELS[state],
    channelId: row.channelId,
    messageId: row.messageId,
    lastError: state === 'ERROR' ? row.lastError : null,
    lastErrorLabel: state === 'ERROR' ? (PUBLICATION_ERRORS[row.lastError ?? ''] ?? PUBLICATION_ERRORS.unknown ?? null) : null,
    publishedAt: row.publishedAt?.toISOString() ?? null,
  };
}

export async function getPublication(db: Db, eventId: string): Promise<PublicationDto> {
  return publicationOf(
    await db.clanEventDiscord.findUnique({
      where: { eventId },
      select: { status: true, channelId: true, messageId: true, lastError: true, publishedAt: true, deleteRequested: true },
    }),
  );
}

export type AnnounceAction = 'queued' | 'retried' | 'already_pending' | 'already_published';
export type AnnounceResult =
  | { ok: true; action: AnnounceAction; publication: PublicationDto }
  | {
      ok: false;
      code: 'forbidden' | 'not_found' | 'cancelled' | 'started' | 'invalid_channel' | 'channel_conflict' | 'conflict';
      publication?: PublicationDto;
    };

export interface AnnounceCtx {
  perms: ReadonlySet<PermissionKey>;
}

const newNonce = () => randomBytes(18).toString('base64url');

/**
 * Met le départ en file de publication dans `channelId` (déjà contrôlé par l'appelant : droits du bot, confidentialité, rôle mentionnable ;
 * contrôle refait par le bot à CHAQUE envoi). `expectedVersion` (facultatif) protège contre une modification concurrente pendant l'aperçu.
 */
export async function announceDeparture(
  prisma: PrismaClient,
  actor: EventActor,
  eventId: string,
  opts: { channelId: string; expectedVersion?: number },
  now: Date,
  ctx: AnnounceCtx,
): Promise<AnnounceResult> {
  if (!ctx.perms.has('departures.plan')) return { ok: false, code: 'forbidden' };
  if (!isSnowflake(opts.channelId)) return { ok: false, code: 'invalid_channel' };
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'clanevent:' + eventId}, 0))`;
    const dep = await tx.wipeDeparture.findUnique({ where: { eventId }, include: { event: true } });
    if (!dep) return { ok: false, code: 'not_found' } as const;
    if (dep.status === 'CANCELLED' || dep.event.status === 'CANCELLED') return { ok: false, code: 'cancelled' } as const;
    if (dep.status !== 'SCHEDULED' || dep.event.startsAt <= now) return { ok: false, code: 'started' } as const;
    if (opts.expectedVersion !== undefined && dep.event.version !== opts.expectedVersion) return { ok: false, code: 'conflict' } as const;

    const row = await tx.clanEventDiscord.findUnique({ where: { eventId } });
    const audit = async (retry: boolean) =>
      writeAudit(tx, {
        category: 'SYSTEM',
        action: 'departure.announced',
        actorDiscordId: actor.discordId,
        actorName: actor.username,
        targetType: 'event',
        targetId: eventId,
        details: { retry },
        ip: actor.ip ?? null,
      });
    const view = async () => getPublication(tx, eventId);

    if (!row) {
      await tx.clanEventDiscord.create({ data: { eventId, channelId: opts.channelId, nonce: newNonce(), requestedBy: actor.discordId } });
      await audit(false);
      return { ok: true, action: 'queued', publication: await view() } as const;
    }
    const gone = row.status === 'DELETED' || row.deleteRequested;
    if (!gone && row.status === 'PUBLISHED') {
      // Déjà publié : jamais de second message (doublon). Un autre salon est refusé ; le même renvoie simplement le lien existant.
      if (row.channelId !== opts.channelId) return { ok: false, code: 'channel_conflict', publication: await view() } as const;
      return { ok: true, action: 'already_published', publication: await view() } as const;
    }
    if (!gone && row.status === 'PENDING') return { ok: true, action: 'already_pending', publication: await view() } as const;

    // ERROR ou ancien message supprimé : relance. Un message existant dans un autre salon n'est jamais abandonné en silence.
    const messageGone = gone || row.lastError === 'message_missing';
    if (!messageGone && row.messageId && row.channelId !== opts.channelId)
      return { ok: false, code: 'channel_conflict', publication: await view() } as const;
    await tx.clanEventDiscord.update({
      where: { eventId },
      data: {
        status: 'PENDING',
        channelId: messageGone || !row.messageId ? opts.channelId : row.channelId,
        ...(messageGone ? { messageId: null, nonce: newNonce(), publishedAt: null } : !row.messageId ? { nonce: newNonce() } : {}),
        deleteRequested: false,
        desiredVersion: { increment: 1 },
        attempts: 0,
        lastError: null,
        nextAttemptAt: new Date(0),
        lockedUntil: null,
        requestedBy: actor.discordId,
      },
    });
    await audit(true);
    return { ok: true, action: 'retried', publication: await view() } as const;
  });
}
