import type { PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { createEventInTx, type EventActor, type EventCtx, type EventInput } from '../events/service';
import { lockOpenSignups, openSignupsFull, precheckPlan, savePlanInTx, signupsFullMessage, type PlanInput, type PlanResult } from './plan';
import type { Lifecycle } from './templates';

/** État initial d'une opération créée par le parcours guidé : brouillon (invisible des membres) ou inscriptions ouvertes. */
export type InitialState = 'DRAFT' | 'PLANNED' | 'REGISTRATION';

export type CreateOperationResult =
  PlanResult<{ eventId: string; lifecycle: Lifecycle }> | { ok: false; code: 'event_invalid'; reason: string };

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
): Promise<CreateOperationResult> {
  if (!ctx.perms.has('events.create')) return { ok: false, code: 'not_found' };
  const bad = precheckPlan(plan);
  if (bad) return bad as CreateOperationResult;
  return prisma
    .$transaction(async (tx) => {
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
