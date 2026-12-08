import type { PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { parseAmount } from '../contributions/amount';
import { isSnowflake } from '../discord/snowflake';

export const GOAL_SCOPES = ['ROLE', 'COLLECTIVE'] as const;
export const GOAL_PERIODS = ['WEEK', 'MONTH', 'SESSION'] as const;
export type GoalScope = (typeof GOAL_SCOPES)[number];
export type GoalPeriod = (typeof GOAL_PERIODS)[number];

export interface GoalDto {
  id: string;
  scope: GoalScope;
  roleId: string | null;
  period: GoalPeriod;
  targetAmount: string;
  active: boolean;
  updatedAt: string;
}

export async function listGoals(prisma: PrismaClient): Promise<GoalDto[]> {
  const rows = await prisma.contributionGoal.findMany({ orderBy: [{ active: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }] });
  return rows.map((g) => ({
    id: g.id,
    scope: g.scope as GoalScope,
    roleId: g.roleId,
    period: g.period as GoalPeriod,
    targetAmount: g.targetAmount.toFixed(0),
    active: g.active,
    updatedAt: g.updatedAt.toISOString(),
  }));
}

export type SaveGoalResult =
  | { ok: true; goal: GoalDto }
  | { ok: false; code: 'invalid_scope' | 'invalid_role' | 'invalid_period' | 'invalid_amount' | 'not_found'; message?: string };

/**
 * Fixe (ou met à jour) l'objectif ACTIF d'une portée et d'une période. Un objectif est un repère de suivi : il ne déclenche ni sanction,
 * ni retrait, ni changement de rôle. Montant exact (chaîne, BigInt), borné comme toute somme de l'application. Audit sans montant.
 */
export async function saveGoal(
  prisma: PrismaClient,
  actor: { discordId: string; username: string; ip?: string | null },
  input: { scope: unknown; roleId?: unknown; period: unknown; targetAmount: unknown },
): Promise<SaveGoalResult> {
  if (!GOAL_SCOPES.includes(input.scope as GoalScope)) return { ok: false, code: 'invalid_scope' };
  if (!GOAL_PERIODS.includes(input.period as GoalPeriod)) return { ok: false, code: 'invalid_period' };
  const scope = input.scope as GoalScope;
  const period = input.period as GoalPeriod;
  const roleId = scope === 'ROLE' ? input.roleId : null;
  if (scope === 'ROLE' && !(typeof roleId === 'string' && isSnowflake(roleId))) return { ok: false, code: 'invalid_role' };
  const amount = parseAmount(input.targetAmount);
  if (!amount.ok) return { ok: false, code: 'invalid_amount', message: amount.message };
  return prisma.$transaction(async (tx) => {
    const current = await tx.contributionGoal.findFirst({
      where: { scope, roleId: (roleId as string | null) ?? null, period, active: true },
    });
    const row = current
      ? await tx.contributionGoal.update({ where: { id: current.id }, data: { targetAmount: amount.value, updatedBy: actor.discordId } })
      : await tx.contributionGoal.create({
          data: {
            scope,
            roleId: (roleId as string | null) ?? null,
            period,
            targetAmount: amount.value,
            createdBy: actor.discordId,
            updatedBy: actor.discordId,
          },
        });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: current ? 'automation.goal_updated' : 'automation.goal_created',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'contribution_goal',
      targetId: row.id,
      details: { scope, period },
      ip: actor.ip ?? null,
    });
    return {
      ok: true as const,
      goal: {
        id: row.id,
        scope,
        roleId: row.roleId,
        period,
        targetAmount: row.targetAmount.toFixed(0),
        active: row.active,
        updatedAt: row.updatedAt.toISOString(),
      },
    };
  });
}

/** Désactive un objectif (jamais supprimé : l'historique des rappels s'y réfère). */
export async function deactivateGoal(
  prisma: PrismaClient,
  actor: { discordId: string; username: string; ip?: string | null },
  goalId: string,
): Promise<{ ok: boolean }> {
  return prisma.$transaction(async (tx) => {
    const done = await tx.contributionGoal.updateMany({
      where: { id: goalId, active: true },
      data: { active: false, updatedBy: actor.discordId },
    });
    if (done.count !== 1) return { ok: false };
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'automation.goal_deactivated',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'contribution_goal',
      targetId: goalId,
      ip: actor.ip ?? null,
    });
    return { ok: true };
  });
}
