import {
  TREASURY_MANAGER_PERMISSIONS,
  initializeTreasury,
  recordContribution,
  recordTreasuryEntry,
  type TreasuryActor,
} from '@robrun/core';
import { testPrisma } from '../../../test-support/db';
import { OWNER_ID } from '../../../test-support/fake-discord';
import { login } from './helpers';
import { CAPITAINE, OFFICIER, RECRUE, person, setupCommands, type Ctx } from './phase4-helpers';
import { call, iso, member, newKey, type LoginResult } from './phase3-helpers';

export { CAPITAINE, OFFICIER, RECRUE, OWNER_ID, call, iso, member, newKey, person };
export type { Ctx, LoginResult };

export const DAY = 86_400_000;
export const FOUNDER: TreasuryActor = { discordId: OWNER_ID, username: 'fondateur' };
export const CAP_ACTOR: TreasuryActor = { discordId: '830000000000555501', username: 'capitaine' };

/**
 * Contexte de la phase 5 : les trois rôles réels (Capitaine, Officier, Recrue) comme en phase 4, PLUS les droits de trésorerie
 * accordés à Capitaine et Officier (ce que fait le panneau d'administration après confirmation). La Recrue n'en reçoit aucun.
 */
export async function setupTreasury(opts: { grantManagers?: boolean } = {}): Promise<Ctx> {
  const c = await setupCommands();
  if (opts.grantManagers !== false) {
    const db = testPrisma();
    for (const roleId of [CAPITAINE, OFFICIER])
      await db.rolePermission.createMany({
        data: TREASURY_MANAGER_PERMISSIONS.map((permission) => ({ roleId, permission })),
        skipDuplicates: true,
      });
  }
  return c;
}

/** Le fondateur (administrateur principal) connu du faux Discord et connecté par le vrai flux OAuth2. */
export async function founderSession(c: Ctx): Promise<LoginResult> {
  c.env.fake.addMember({ id: OWNER_ID, username: 'fondateur', roles: [], global_name: 'Fondateur' });
  const s = await login(c.env, OWNER_ID);
  if (!s.cookie) throw new Error('connexion du fondateur impossible');
  return s;
}

export const t0 = (c: Ctx) => c.env.deps.now();
export const ago = (c: Ctx, ms: number) => new Date(c.env.deps.now().getTime() - ms);

/** Initialise la caisse (même fonction que le site). */
export async function initCaisse(c: Ctx, amount: string, effectiveAt: Date, actor: TreasuryActor = FOUNDER) {
  const r = await initializeTreasury(c.env.deps.prisma, {
    actor,
    amount,
    effectiveAt,
    note: 'Montant lu dans le jeu',
    idempotencyKey: newKey(),
    now: c.env.deps.now(),
  });
  if (!r.ok) throw new Error(`initialisation impossible: ${JSON.stringify(r)}`);
  return r.initialization;
}

export async function contrib(c: Ctx, memberId: string, kind: 'CONTRIBUTION' | 'EXPENSE', amount: string, contributedAt: Date) {
  const r = await recordContribution(c.env.deps.prisma, {
    actor: CAP_ACTOR,
    memberDiscordId: memberId,
    kind,
    input: { amount, contributedAt, comment: null },
    idempotencyKey: newKey(),
    now: c.env.deps.now(),
  });
  if (!r.ok) throw new Error(`contribution impossible: ${JSON.stringify(r)}`);
  return r.contribution;
}

export async function entry(
  c: Ctx,
  kind: 'INCOME' | 'EXPENSE',
  amount: string,
  occurredAt: Date,
  categoryId = kind === 'INCOME' ? 'tcat-recettes' : 'tcat-armes',
  actor: TreasuryActor = CAP_ACTOR,
) {
  const r = await recordTreasuryEntry(c.env.deps.prisma, {
    actor,
    kind,
    categoryId,
    input: { amount, occurredAt, comment: null },
    idempotencyKey: newKey(),
    now: c.env.deps.now(),
  });
  if (!r.ok) throw new Error(`opération impossible: ${JSON.stringify(r)}`);
  return r.entry;
}

/**
 * ORACLE INDÉPENDANT du solde : relit les lignes brutes en SQL (propriétaire de la base) et additionne en BigInt, sans réutiliser
 * aucune fonction de `@robrun/core/treasury`.
 */
export async function oracleBalance(): Promise<bigint | null> {
  const db = testPrisma();
  const init = await db.$queryRaw<{ amount: string; at: Date }[]>`
    SELECT "amount"::text AS amount, "effectiveAt" AS at FROM "TreasuryInitialization" ORDER BY "createdAt" DESC, "id" DESC LIMIT 1`;
  if (!init[0]) return null;
  const { amount, at } = init[0];
  const rows = await db.$queryRaw<{ s: string | null }[]>`
    SELECT (
      COALESCE((SELECT SUM("amount") FROM "Contribution" WHERE "status" = 'ACTIVE' AND "kind" = 'CONTRIBUTION' AND "contributedAt" >= ${at}), 0)
      - COALESCE((SELECT SUM("amount") FROM "Contribution" WHERE "status" = 'ACTIVE' AND "kind" = 'EXPENSE' AND "contributedAt" >= ${at}), 0)
      + COALESCE((SELECT SUM("amount") FROM "TreasuryEntry" WHERE "status" = 'ACTIVE' AND "direction" = 'IN' AND "occurredAt" >= ${at}), 0)
      - COALESCE((SELECT SUM("amount") FROM "TreasuryEntry" WHERE "status" = 'ACTIVE' AND "direction" = 'OUT' AND "occurredAt" >= ${at}), 0)
    )::text AS s`;
  return BigInt(amount) + BigInt(rows[0]!.s ?? '0');
}
