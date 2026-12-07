import { Prisma, type PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { validateContributionDate, validateReason, type Issue } from '../contributions/service';
import { parseDeclaredAmount } from './amount';
import type { TreasuryActor } from './categories';
import { lockTreasury } from './lock';
import { resolveSessionId } from '../sessions/active';

export interface InitializationDto {
  id: string;
  amount: string;
  /** Date précise à partir de laquelle les opérations sont comptées (les opérations antérieures ne le sont JAMAIS). */
  effectiveAt: string;
  note: string;
  recordedAt: string;
  recordedBy: string;
}

type Row = Prisma.TreasuryInitializationGetPayload<Record<string, never>>;

export const toInitializationDto = (r: Row): InitializationDto => ({
  id: r.id,
  amount: r.amount.toFixed(0),
  effectiveAt: r.effectiveAt.toISOString(),
  note: r.note,
  recordedAt: r.createdAt.toISOString(),
  recordedBy: r.createdByName,
});

/** L'initialisation qui fait foi DANS LA SESSION (active par défaut) : la plus récente (les précédentes restent consultables, jamais effacées). */
export async function getCurrentInitialization(
  prisma: Pick<PrismaClient, 'treasuryInitialization' | 'gameSession'>,
  sessionId?: string,
): Promise<Row | null> {
  return prisma.treasuryInitialization.findFirst({
    where: { sessionId: await resolveSessionId(prisma, sessionId) },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
}

export async function listInitializations(prisma: PrismaClient, sessionId?: string): Promise<InitializationDto[]> {
  const rows = await prisma.treasuryInitialization.findMany({
    where: { sessionId: await resolveSessionId(prisma, sessionId) },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 50,
  });
  return rows.map(toInitializationDto);
}

export type InitializeResult =
  | { ok: true; initialization: InitializationDto; duplicate: boolean; replaced: boolean }
  | { ok: false; code: 'key_conflict' }
  | { ok: false; code: 'invalid'; issues: Issue[] };

/**
 * Initialise la caisse avec le montant RÉELLEMENT disponible en jeu à une date précise (autorité de la caisse : `treasury.reconcile`).
 * Les contributions et opérations datées AVANT cette date ne sont jamais comptées : le montant déclaré les contient déjà.
 * Ajout seul : une nouvelle initialisation remplace la précédente pour le calcul mais ne l'efface pas (l'audit la signale).
 * Idempotente (une clé = un clic).
 */
export async function initializeTreasury(
  prisma: PrismaClient,
  p: { actor: TreasuryActor; amount: unknown; effectiveAt: Date; note: string; idempotencyKey: string; now: Date },
): Promise<InitializeResult> {
  const issues: Issue[] = [];
  const amount = parseDeclaredAmount(p.amount);
  if (!amount.ok) issues.push({ field: 'amount', message: amount.message });
  const date = validateContributionDate(p.effectiveAt, p.now);
  if (date) issues.push({ field: 'effectiveAt', message: date.message.replace('de la transaction', 'd’initialisation') });
  const note = validateReason(p.note);
  if (note.issue) issues.push({ field: 'note', message: note.issue.message.replace('Le motif', 'La note') });
  if (issues.length > 0 || !amount.ok) return { ok: false, code: 'invalid', issues };

  const replay = async (): Promise<InitializeResult | null> => {
    const ex = await prisma.treasuryInitialization.findUnique({
      where: { createdByDiscordId_idempotencyKey: { createdByDiscordId: p.actor.discordId, idempotencyKey: p.idempotencyKey } },
    });
    if (!ex) return null;
    const same = ex.amount.toFixed(0) === amount.value && ex.effectiveAt.getTime() === p.effectiveAt.getTime() && ex.note === note.value;
    return same
      ? { ok: true, initialization: toInitializationDto(ex), duplicate: true, replaced: false }
      : { ok: false, code: 'key_conflict' };
  };
  const already = await replay();
  if (already) return already;

  try {
    return await prisma.$transaction(async (tx) => {
      await lockTreasury(tx);
      const previous = await getCurrentInitialization(tx);
      const row = await tx.treasuryInitialization.create({
        data: {
          amount: amount.value,
          effectiveAt: p.effectiveAt,
          note: note.value,
          idempotencyKey: p.idempotencyKey,
          createdByDiscordId: p.actor.discordId,
          createdByName: p.actor.username.slice(0, 100),
          createdAt: p.now,
        },
      });
      await writeAudit(tx, {
        category: 'SYSTEM',
        action: previous ? 'treasury.reinitialized' : 'treasury.initialized',
        actorDiscordId: p.actor.discordId,
        actorName: p.actor.username,
        targetType: 'treasury_initialization',
        targetId: row.id,
        details: previous ? { initializationId: row.id, replaces: previous.id } : { initializationId: row.id },
        ip: p.actor.ip ?? null,
      });
      return { ok: true, initialization: toInitializationDto(row), duplicate: false, replaced: previous !== null } as const;
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      const raced = await replay();
      if (raced) return raced;
    }
    throw e;
  }
}
