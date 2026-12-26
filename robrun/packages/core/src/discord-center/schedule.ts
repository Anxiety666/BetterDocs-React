import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { writeAudit } from '../audit';
import { centerRunKey } from '../automation/center-announcement';
import { MAX_ATTEMPTS } from '../automation/constants';
import { jumpUrl } from '../discord/message-data';
import { isSnowflake } from '../discord/snowflake';
import { COLLECTIVE_CONFIRMATION, composeSchema, pollSchema, type ComposeInput, type PollInput } from './compose';
import { buildViewer, discordFailure, failure, visibleChannels, type CenterActor, type CenterDeps, type CenterFailure } from './context';
import { previewMessage } from './service';

type Result<T> = ({ ok: true } & T) | CenterFailure;

const KEY = /^[A-Za-z0-9_-]{16,64}$/;
export const SCHEDULE_LIMITS = { maxPending: 50, maxPerChannel: 10, minLeadMs: 60_000, maxLeadMs: 90 * 86_400_000, titleMax: 80 } as const;

const actorAudit = (a: CenterActor) => ({ actorDiscordId: a.discordId, actorName: a.username, ip: a.ip ?? null });

export interface ScheduledView {
  id: string;
  title: string;
  channelId: string;
  channelName: string | null;
  scheduledFor: string;
  status: 'SCHEDULED' | 'PUBLISHING' | 'PUBLISHED' | 'CANCELLED' | 'FAILED';
  hasPoll: boolean;
  collectiveMention: boolean;
  actorUserId: string;
  errorCode: string | null;
  /** Reprises après une panne Discord : tentative en cours, plafond, prochaine tentative (file SMART AUTOMATION). */
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: string | null;
  publishedAt: string | null;
  cancelledAt: string | null;
  jump: string | null;
  /** Aperçu court du texte (jamais les pièces ni les identifiants de mention). */
  excerpt: string;
}

const scheduleInput = z.object({
  channelId: z.string().regex(/^\d{17,20}$/),
  title: z.string().trim().min(1).max(SCHEDULE_LIMITS.titleMax),
  idempotencyKey: z.string().regex(KEY),
  scheduledFor: z.string().datetime({ offset: true }),
});

export function scheduleAnnouncement(
  deps: CenterDeps,
  actor: CenterActor,
  input: {
    channelId: string;
    title: string;
    compose: ComposeInput;
    poll?: PollInput | null;
    scheduledFor: string;
    idempotencyKey: string;
    confirm: { collective?: string | null; sensitive?: boolean };
  },
): Promise<Result<{ announcement: ScheduledView; replay: boolean }>> {
  return (async () => {
    try {
      const head = scheduleInput.safeParse(input);
      if (!head.success) return failure(422, 'programmation_invalide', 'Titre, salon, date ou clé d’idempotence invalide.');
      const at = new Date(head.data.scheduledFor);
      const now = deps.now();
      if (at.getTime() < now.getTime() + SCHEDULE_LIMITS.minLeadMs)
        return failure(422, 'date_trop_proche', 'La publication doit être programmée au moins une minute à l’avance.');
      if (at.getTime() > now.getTime() + SCHEDULE_LIMITS.maxLeadMs)
        return failure(422, 'date_trop_lointaine', 'La publication ne peut pas être programmée à plus de 90 jours.');
      const parsed = composeSchema.safeParse({ ...input.compose, replyToId: null });
      if (!parsed.success) return failure(422, 'message_invalide', 'Message invalide.');
      const poll = input.poll ? pollSchema.safeParse(input.poll) : null;
      if (poll && !poll.success) return failure(422, 'sondage_invalide', 'Sondage invalide.');

      // Idempotence : même clé = même annonce (double clic, relance), jamais une seconde programmation.
      const existing = await deps.prisma.discordScheduledAnnouncement.findUnique({ where: { idempotencyKey: head.data.idempotencyKey } });
      if (existing) {
        if (existing.actorUserId !== actor.userId || existing.channelId !== head.data.channelId)
          return failure(409, 'cle_reutilisee', 'Cette clé d’idempotence est déjà utilisée pour une autre annonce.');
        return { ok: true, announcement: toView(deps, existing, null), replay: true };
      }

      const p = await previewMessage(deps, actor, {
        channelId: head.data.channelId,
        compose: parsed.data,
        files: [],
        poll: poll?.success ? poll.data : null,
      });
      if (!p.ok) return p;
      if (p.preview.channel.kind !== 'text' && p.preview.channel.kind !== 'announcement')
        return failure(422, 'salon_non_programmable', 'Seuls les salons textuels et d’annonces peuvent recevoir une annonce programmée.');
      // Confirmation renforcée : donnée MAINTENANT, relue par le bot à la publication.
      const collective = p.preview.needsCollectiveConfirmation.length > 0;
      if (collective && input.confirm.collective !== COLLECTIVE_CONFIRMATION)
        return failure(
          422,
          'confirmation_mention_collective',
          `Mention collective : recopiez « ${COLLECTIVE_CONFIRMATION} » pour confirmer la programmation.`,
          { mentions: p.preview.needsCollectiveConfirmation },
        );
      if (p.preview.needsSensitiveConfirmation.length > 0 && input.confirm.sensitive !== true)
        return failure(422, 'confirmation_requise', 'Confirmation explicite requise pour ce salon.', {
          reasons: p.preview.needsSensitiveConfirmation,
        });

      const created = await deps.prisma.$transaction(async (tx) => {
        // Plafonds sous verrou : jamais plus de N annonces en attente, quel que soit le nombre de requêtes simultanées.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('discord-center:schedule'))`;
        // Relecture sous verrou : deux requêtes simultanées avec la même clé ne créent jamais deux annonces.
        const dup = await tx.discordScheduledAnnouncement.findUnique({ where: { idempotencyKey: head.data.idempotencyKey } });
        if (dup) {
          if (dup.actorUserId !== actor.userId || dup.channelId !== head.data.channelId)
            return failure(409, 'cle_reutilisee', 'Cette clé d’idempotence est déjà utilisée pour une autre annonce.');
          return { ok: true as const, announcement: toView(deps, dup, null), replay: true };
        }
        const [pending, inChannel] = await Promise.all([
          tx.discordScheduledAnnouncement.count({ where: { status: { in: ['SCHEDULED', 'PUBLISHING'] } } }),
          tx.discordScheduledAnnouncement.count({
            where: { channelId: head.data.channelId, status: { in: ['SCHEDULED', 'PUBLISHING'] } },
          }),
        ]);
        if (pending >= SCHEDULE_LIMITS.maxPending) return failure(429, 'trop_d_annonces', 'Trop d’annonces en attente de publication.');
        if (inChannel >= SCHEDULE_LIMITS.maxPerChannel)
          return failure(429, 'trop_d_annonces_salon', 'Trop d’annonces en attente pour ce salon.');
        const row = await tx.discordScheduledAnnouncement.create({
          data: {
            channelId: head.data.channelId,
            actorUserId: actor.userId,
            title: head.data.title,
            compose: parsed.data,
            ...(poll?.success ? { poll: poll.data } : {}),
            scheduledFor: at,
            collectiveMention: collective,
            idempotencyKey: head.data.idempotencyKey,
          },
        });
        // La PLANIFICATION est une ligne de la file de SMART AUTOMATION : le bot la traite avec ses verrous, reprises et limites.
        const run = await tx.automationRun.create({
          data: {
            automationKey: 'center_announcement',
            runKey: centerRunKey(row.id),
            kind: 'SCHEDULED',
            scheduledFor: at,
            status: 'PENDING',
            nextAttemptAt: at,
            nonce: randomBytes(12).toString('hex'),
          },
        });
        const linked = await tx.discordScheduledAnnouncement.update({ where: { id: row.id }, data: { runId: run.id } });
        await writeAudit(tx, {
          category: 'SYSTEM',
          action: 'discord_center.announcement_scheduled',
          ...actorAudit(actor),
          targetType: 'discord_channel',
          targetId: head.data.channelId,
          details: { announcementId: row.id, at: at.toISOString(), poll: Boolean(poll), collective },
        });
        return linked;
      });
      if ('ok' in created) return created;
      return { ok: true, announcement: toView(deps, created, p.preview.channel.name), replay: false };
    } catch (e) {
      return discordFailure(e);
    }
  })();
}

type Row = NonNullable<Awaited<ReturnType<CenterDeps['prisma']['discordScheduledAnnouncement']['findUnique']>>>;

function toView(
  deps: CenterDeps,
  r: Row,
  channelName: string | null,
  run: { attempts: number; nextAttemptAt: Date | null } | null = null,
): ScheduledView {
  const compose = composeSchema.safeParse(r.compose);
  return {
    id: r.id,
    title: r.title,
    channelId: r.channelId,
    channelName,
    scheduledFor: r.scheduledFor.toISOString(),
    status: r.status as ScheduledView['status'],
    hasPoll: r.poll !== null,
    collectiveMention: r.collectiveMention,
    actorUserId: r.actorUserId,
    errorCode: r.errorCode,
    attempts: run?.attempts ?? 0,
    maxAttempts: MAX_ATTEMPTS,
    nextAttemptAt: run && run.attempts > 0 ? (run.nextAttemptAt?.toISOString() ?? null) : null,
    publishedAt: r.publishedAt?.toISOString() ?? null,
    cancelledAt: r.cancelledAt?.toISOString() ?? null,
    jump: r.messageId ? jumpUrl(deps.guildId, r.channelId, r.messageId) : null,
    excerpt: compose.success ? (compose.data.content || (compose.data.embeds[0]?.description ?? '')).slice(0, 160) : '',
  };
}

/**
 * Annonces programmées et historique des publications. CLOISONNEMENT : seules celles des salons que l'administrateur voit sur
 * Discord (et non exclus) sont listées ; une annonce d'un salon devenu invisible disparaît de sa liste.
 */
export function listScheduled(
  deps: CenterDeps,
  actor: CenterActor,
  opts: { status?: 'open' | 'history'; limit?: number } = {},
): Promise<Result<{ items: ScheduledView[] }>> {
  return (async () => {
    try {
      const viewer = await buildViewer(deps, actor);
      if ('ok' in viewer) return viewer;
      const visible = new Map(
        visibleChannels(viewer, actor.discordId)
          .filter((c) => !c.blocked)
          .map((c) => [c.id, c.name]),
      );
      const open = opts.status !== 'history';
      const rows = await deps.prisma.discordScheduledAnnouncement.findMany({
        where: { status: open ? { in: ['SCHEDULED', 'PUBLISHING'] } : { in: ['PUBLISHED', 'CANCELLED', 'FAILED'] } },
        orderBy: open ? { scheduledFor: 'asc' } : { updatedAt: 'desc' },
        take: Math.min(Math.max(opts.limit ?? 50, 1), 100) * 3,
      });
      const shown = rows.filter((r) => visible.has(r.channelId)).slice(0, Math.min(Math.max(opts.limit ?? 50, 1), 100));
      const runs = await deps.prisma.automationRun.findMany({
        where: { runKey: { in: shown.map((r) => centerRunKey(r.id)) } },
        select: { runKey: true, attempts: true, nextAttemptAt: true },
      });
      const byKey = new Map(runs.map((x) => [x.runKey, x]));
      const items = shown.map((r) => toView(deps, r, visible.get(r.channelId) ?? null, byKey.get(centerRunKey(r.id)) ?? null));
      return { ok: true, items };
    } catch (e) {
      return discordFailure(e);
    }
  })();
}

/**
 * Annule une annonce AVANT sa publication. Deux écritures conditionnelles dans une transaction : annonce SCHEDULED → CANCELLED
 * et exécution PENDING → SKIPPED. Si le bot a déjà pris l'annonce (PUBLISHING) ou l'a publiée, l'annulation est refusée (409).
 */
export function cancelScheduled(deps: CenterDeps, actor: CenterActor, id: string): Promise<Result<{ announcement: ScheduledView }>> {
  return (async () => {
    try {
      if (!/^[a-z0-9]{20,40}$/i.test(id)) return failure(404, 'annonce_introuvable', 'Annonce introuvable.');
      const row = await deps.prisma.discordScheduledAnnouncement.findUnique({ where: { id } });
      if (!row || !isSnowflake(row.channelId)) return failure(404, 'annonce_introuvable', 'Annonce introuvable.');
      const viewer = await buildViewer(deps, actor, { fresh: true });
      if ('ok' in viewer) return viewer;
      const ch = visibleChannels(viewer, actor.discordId).find((c) => c.id === row.channelId && !c.blocked);
      if (!ch) return failure(404, 'annonce_introuvable', 'Annonce introuvable.');
      const now = deps.now();
      const done = await deps.prisma.$transaction(async (tx) => {
        const u = await tx.discordScheduledAnnouncement.updateMany({
          where: { id, status: 'SCHEDULED' },
          data: { status: 'CANCELLED', cancelledAt: now, cancelledByUserId: actor.userId, updatedAt: now },
        });
        if (u.count !== 1) return false;
        await tx.automationRun.updateMany({
          where: { runKey: centerRunKey(id), status: 'PENDING' },
          data: { status: 'SKIPPED', lastError: 'cancelled', lockedUntil: null },
        });
        await writeAudit(tx, {
          category: 'SYSTEM',
          action: 'discord_center.announcement_cancelled',
          ...actorAudit(actor),
          targetType: 'discord_channel',
          targetId: row.channelId,
          details: { announcementId: id },
        });
        return true;
      });
      if (!done) return failure(409, 'annulation_impossible', 'Cette annonce est déjà en cours de publication, publiée ou annulée.');
      const fresh = await deps.prisma.discordScheduledAnnouncement.findUniqueOrThrow({ where: { id } });
      return { ok: true, announcement: toView(deps, fresh, ch.name) };
    } catch (e) {
      return discordFailure(e);
    }
  })();
}
