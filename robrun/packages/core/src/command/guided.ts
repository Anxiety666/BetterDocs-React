import type { PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { createEventInTx, type EventActor, type EventCtx, type EventInput } from '../events/service';
import { lockOpenSignups, openSignupsFull, precheckPlan, savePlanInTx, signupsFullMessage, type PlanInput, type PlanResult } from './plan';
import type { Lifecycle } from './templates';

/** État initial d'une opération créée par le parcours guidé : brouillon (invisible des membres) ou inscriptions ouvertes. */
export type InitialState = 'DRAFT' | 'PLANNED' | 'REGISTRATION';

export type CreateOperationResult =
  PlanResult<{ eventId: string; lifecycle: Lifecycle; replayed?: boolean }> | { ok: false; code: 'event_invalid'; reason: string };

/**
 * Création en UN SEUL bloc : opération + plan + état initial (jamais d'opération sans plan, jamais de brouillon visible un instant).
 * Un brouillon ne peut pas être publié sur Discord (`discordChannelId` ignoré) et n'est visible que des gestionnaires.
 */
export async function createOperation(
  prisma: PrismaClient,
  actor: EventActor,
  event: EventInput,
  plan: PlanInput,
  state: InitialState,
  now: Date,
  ctx: EventCtx,
  /** Clé d'idempotence (16–64 caractères) : un double envoi du formulaire renvoie l'opération déjà créée au lieu d'en créer une seconde. */
  creationKey?: string | null,
): Promise<CreateOperationResult> {
  if (!ctx.perms.has('events.create')) return { ok: false, code: 'not_found' };
  const bad = precheckPlan(plan);
  if (bad) return bad as CreateOperationResult;
  return prisma
    .$transaction(async (tx) => {
      if (creationKey) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'op-create:' + creationKey}, 0))`;
        const prior = await tx.operationPlan.findUnique({ where: { creationKey }, select: { eventId: true, lifecycle: true } });
        if (prior) return { ok: true, eventId: prior.eventId, lifecycle: prior.lifecycle, replayed: true } as const;
      }
      if (state === 'REGISTRATION') {
        await lockOpenSignups(tx);
        const cap = await openSignupsFull(tx, now);
        if (cap.full) return { ok: false, code: 'too_many', message: signupsFullMessage(cap.max) } as const;
      }
      const created = await createEventInTx(tx, actor, event, now, {
        ...ctx,
        discordChannelId: state === 'DRAFT' ? null : (ctx.discordChannelId ?? null),
      });
      if (created === 'forbidden' || created === 'unknown')
        return {
          ok: false,
          code: 'event_invalid',
          reason: created === 'unknown' ? 'Organisateur inconnu.' : 'Droit insuffisant.',
        } as const;
      const saved = await savePlanInTx(tx, actor, ctx.perms, created, plan, null, 'PLANNED');
      if (!saved.ok) throw new RollbackPlan(saved);
      if (state !== 'PLANNED')
        await tx.operationPlan.update({ where: { eventId: created }, data: { lifecycle: state, version: { increment: 1 } } });
      if (creationKey) await tx.operationPlan.update({ where: { eventId: created }, data: { creationKey } });
      await writeAudit(tx, {
        category: 'SYSTEM',
        action: 'operation.created_guided',
        actorDiscordId: actor.discordId,
        actorName: actor.username,
        targetType: 'event',
        targetId: created,
        details: { state, discord: state !== 'DRAFT' && Boolean(ctx.discordChannelId) },
        ip: actor.ip ?? null,
      });
      return { ok: true, eventId: created, lifecycle: state } as const;
    })
    .catch((e: unknown) => {
      if (e instanceof RollbackPlan) return e.result as CreateOperationResult;
      throw e;
    });
}

class RollbackPlan extends Error {
  constructor(readonly result: PlanResult<{ version: number }>) {
    super('plan_refused');
  }
}
