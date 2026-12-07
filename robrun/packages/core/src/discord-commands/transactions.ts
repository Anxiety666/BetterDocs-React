import { parseAmount } from '../contributions/amount';
import { AUTHORITY_MESSAGES, decideContributionAuthority, recordContributionDenial } from '../contributions/authority';
import {
  recordContribution,
  toContributionDto,
  validateComment,
  type ContributionDto,
  type TransactionKindName,
} from '../contributions/service';
import { getActiveSession } from '../sessions/active';
import { authorizeCommand, type CommandActor, type CommandEnv } from './authorize';
import type { CommandName } from './catalog';
import { findPlayer, type PlayerIdentity } from './views';

/**
 * Écriture financière via Discord : PRÉPARATION (validation, permission, hiérarchie en direct, aperçu) puis CONFIRMATION par
 * bouton. L'identifiant de l'interaction d'origine sert de clé d'anti-doublon : un double clic, un rejeu ou deux boutons
 * affichés ne produisent JAMAIS deux enregistrements. L'écriture elle-même est `recordContribution`, la même fonction que le site.
 */

export const CONFIRMATION_TTL_MS = 2 * 60_000;
const commandOf = (kind: TransactionKindName): CommandName => (kind === 'CONTRIBUTION' ? 'rapporte' : 'depense');
const keyOf = (pendingId: string) => `dc-${pendingId}`;

export type RefusalCode =
  | 'invalid'
  | 'member_not_found'
  | 'member_left'
  | 'self'
  | 'hierarchy'
  | 'unverifiable'
  | 'denied'
  | 'not_yours'
  | 'not_found'
  | 'expired'
  | 'cancelled'
  | 'refused'
  | 'not_initialized'
  | 'category_invalid';

export interface Refusal {
  ok: false;
  code: RefusalCode;
  message: string;
  /** Messages de validation par champ (code `invalid`). */
  issues?: { field: string; message: string }[];
}

export const refuse = (code: RefusalCode, message: string, issues?: Refusal['issues']): Refusal => ({
  ok: false,
  code,
  message,
  ...(issues ? { issues } : {}),
});

export interface PendingPreview {
  ok: true;
  pendingId: string;
  kind: TransactionKindName;
  player: PlayerIdentity;
  amount: string;
  comment: string | null;
  contributedAt: string;
  expiresAt: string;
}

export async function prepareTransaction(
  env: CommandEnv,
  actor: CommandActor,
  p: { interactionId: string; kind: TransactionKindName; targetDiscordId: string; amountText: string; comment: string | null | undefined },
): Promise<PendingPreview | Refusal> {
  const issues: { field: string; message: string }[] = [];
  const amount = parseAmount(p.amountText);
  if (!amount.ok) issues.push({ field: 'montant', message: amount.message });
  const comment = validateComment(p.comment);
  if (comment.issue) issues.push({ field: 'commentaire', message: comment.issue.message });
  if (issues.length > 0 || !amount.ok) return refuse('invalid', 'Certaines informations sont invalides.', issues);

  const player = await findPlayer(env, p.targetDiscordId);
  if (!player) return refuse('member_not_found', 'Ce membre est introuvable.');
  if (!player.inGuild)
    return refuse('member_left', 'Ce membre a quitté le serveur : aucune nouvelle transaction ne peut être enregistrée.');

  const verdict = await authoritativeCheck(env, actor, p.targetDiscordId, 'create');
  if (verdict) return verdict;

  const now = env.now();
  const contributedAt = now;
  const expiresAt = new Date(now.getTime() + CONFIRMATION_TTL_MS);
  await env.prisma.discordPendingAction.create({
    data: {
      id: p.interactionId,
      actorDiscordId: actor.discordId,
      kind: p.kind,
      targetDiscordId: p.targetDiscordId,
      amount: amount.value,
      comment: comment.value,
      contributedAt,
      expiresAt,
    },
  });
  return {
    ok: true,
    pendingId: p.interactionId,
    kind: p.kind,
    player,
    amount: amount.value,
    comment: comment.value,
    contributedAt: contributedAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
  };
}

/** Hiérarchie EN DIRECT (même décision que le site). Retourne un refus (et l'audite), ou `null` si l'action est autorisée. */
async function authoritativeCheck(env: CommandEnv, actor: CommandActor, targetDiscordId: string, verb: string): Promise<Refusal | null> {
  const target = await env.prisma.user.findUnique({ where: { discordId: targetDiscordId }, select: { roleIds: true, inGuild: true } });
  if (!target) return refuse('member_not_found', 'Ce membre est introuvable.');
  const result = await decideContributionAuthority(
    { prisma: env.prisma, discord: env.discord, guildId: env.guildId, logger: env.logger },
    { discordId: actor.discordId, roleIds: actor.roleIds, isOwner: actor.isOwner },
    { discordId: targetDiscordId, roleIds: target.roleIds, inGuild: target.inGuild },
  );
  if (!result.ok) return refuse('unverifiable', AUTHORITY_MESSAGES.unverifiable);
  if (result.decision.allowed) return null;
  await recordContributionDenial(env.prisma, {
    actor: { discordId: actor.discordId, username: actor.username },
    targetDiscordId,
    decision: result.decision,
    verb,
    via: 'discord',
  });
  return result.decision.reason === 'self' ? refuse('self', AUTHORITY_MESSAGES.self) : refuse('hierarchy', AUTHORITY_MESSAGES.hierarchy);
}

export interface Recorded {
  ok: true;
  /** Vrai si l'enregistrement existait déjà (double clic, rejeu) : rien n'a été écrit une seconde fois. */
  duplicate: boolean;
  kind: TransactionKindName;
  player: PlayerIdentity;
  contribution: ContributionDto;
}

async function resultFor(env: CommandEnv, pendingId: string, duplicate: boolean): Promise<Recorded | Refusal> {
  const row = await env.prisma.discordPendingAction.findUnique({ where: { id: pendingId } });
  if (!row?.contributionId) return refuse('not_found', 'Cette demande est introuvable.');
  const c = await env.prisma.contribution.findUnique({ where: { id: row.contributionId }, include: { revisions: true } });
  const player = await findPlayer(env, row.targetDiscordId);
  if (!c || !player) return refuse('not_found', 'Cette demande est introuvable.');
  return { ok: true, duplicate, kind: row.kind, player, contribution: toContributionDto(c) };
}

const SESSION_CHANGED_MESSAGE = 'Cette demande date d’une session de jeu précédente : rien n’a été enregistré. Relancez la commande.';
const FINAL_MESSAGES = {
  expired: 'Cette confirmation a expiré. Relancez la commande.',
  cancelled: 'Cette demande a été annulée : rien n’a été enregistré.',
  refused: 'Cette demande a été refusée : rien n’a été enregistré.',
} as const;

export async function confirmTransaction(env: CommandEnv, p: { pendingId: string; actorDiscordId: string }): Promise<Recorded | Refusal> {
  let row = await env.prisma.discordPendingAction.findUnique({ where: { id: p.pendingId } });
  if (!row) return refuse('not_found', 'Cette demande est introuvable ou trop ancienne. Relancez la commande.');
  // Seul l'auteur de la commande peut confirmer (les réponses privées ne sont visibles que de lui, mais on ne s'y fie pas).
  if (row.actorDiscordId !== p.actorDiscordId) return refuse('not_yours', 'Seul l’auteur de la commande peut confirmer cette demande.');

  if (row.status === 'confirmed' && row.contributionId) return resultFor(env, row.id, true);
  if (row.status === 'cancelled' || row.status === 'expired' || row.status === 'refused')
    return refuse(row.status, FINAL_MESSAGES[row.status]);

  const now = env.now();
  if (row.status === 'pending' && row.expiresAt.getTime() <= now.getTime()) {
    await env.prisma.discordPendingAction.updateMany({
      where: { id: row.id, status: 'pending' },
      data: { status: 'expired', resolvedAt: now },
    });
    return refuse('expired', FINAL_MESSAGES.expired);
  }

  // Une confirmation créée avant le début de la session de jeu active (Wipe intervenu entre-temps) n'est plus valable.
  const activeSession = await getActiveSession(env.prisma);
  if (row.status === 'pending' && activeSession && row.createdAt.getTime() < new Date(activeSession.startedAt).getTime()) {
    await env.prisma.discordPendingAction.updateMany({
      where: { id: row.id, status: 'pending' },
      data: { status: 'refused', resolvedAt: now },
    });
    return refuse('refused', SESSION_CHANGED_MESSAGE);
  }

  // Revérification COMPLÈTE au moment de confirmer : droits en direct, commande active, hiérarchie en direct, membre toujours présent.
  const auth = await authorizeCommand(env, commandOf(row.kind), p.actorDiscordId, { fresh: true, countRate: false });
  if (!auth.ok) {
    // Vérification impossible (Discord injoignable) : refus TEMPORAIRE, la demande reste valable jusqu'à son expiration.
    if (auth.code !== 'unverifiable') await closeAs(env, row.id, 'refused', now);
    return refuse(auth.code === 'unverifiable' ? 'unverifiable' : 'denied', auth.message);
  }
  const target = await findPlayer(env, row.targetDiscordId);
  if (!target?.inGuild) {
    await closeAs(env, row.id, 'refused', now);
    return refuse('member_left', 'Ce membre a quitté le serveur : aucune nouvelle transaction ne peut être enregistrée.');
  }
  const verdict = await authoritativeCheck(env, auth.actor, row.targetDiscordId, 'create');
  if (verdict) {
    if (verdict.code !== 'unverifiable') await closeAs(env, row.id, 'refused', now);
    return verdict;
  }

  // Réservation atomique : un seul clic « gagne » ; un second clic voit l'état confirmé (et l'idempotence fait le reste).
  if (row.status === 'pending') {
    const claim = await env.prisma.discordPendingAction.updateMany({
      where: { id: row.id, status: 'pending', expiresAt: { gt: now } },
      data: { status: 'confirmed', resolvedAt: now },
    });
    if (claim.count === 0) {
      const fresh = await env.prisma.discordPendingAction.findUnique({ where: { id: row.id } });
      if (!fresh) return refuse('not_found', 'Cette demande est introuvable.');
      if (fresh.status === 'cancelled' || fresh.status === 'expired' || fresh.status === 'refused')
        return refuse(fresh.status, FINAL_MESSAGES[fresh.status]);
      row = fresh; // confirmé par un autre clic : on poursuit de façon idempotente
    }
  }

  const result = await recordContribution(env.prisma, {
    actor: { discordId: auth.actor.discordId, username: auth.actor.username, via: 'discord' },
    memberDiscordId: row.targetDiscordId,
    kind: row.kind,
    input: { amount: row.amount.toFixed(0), contributedAt: row.contributedAt, comment: row.comment },
    idempotencyKey: keyOf(row.id),
    now,
  });
  if (!result.ok) {
    await closeAs(env, row.id, 'refused', now);
    if (result.code === 'member_left')
      return refuse('member_left', 'Ce membre a quitté le serveur : aucune nouvelle transaction ne peut être enregistrée.');
    if (result.code === 'member_not_found') return refuse('member_not_found', 'Ce membre est introuvable.');
    return refuse('invalid', 'La demande ne peut pas être enregistrée.', result.code === 'invalid' ? result.issues : undefined);
  }
  await env.prisma.discordPendingAction.updateMany({
    where: { id: row.id, contributionId: null },
    data: { contributionId: result.contribution.id, status: 'confirmed' },
  });
  return { ok: true, duplicate: result.duplicate, kind: row.kind, player: target, contribution: result.contribution };
}

export async function cancelTransaction(
  env: CommandEnv,
  p: { pendingId: string; actorDiscordId: string },
): Promise<{ ok: true; alreadyRecorded: boolean } | Refusal> {
  const row = await env.prisma.discordPendingAction.findUnique({ where: { id: p.pendingId } });
  if (!row) return refuse('not_found', 'Cette demande est introuvable ou trop ancienne.');
  if (row.actorDiscordId !== p.actorDiscordId) return refuse('not_yours', 'Seul l’auteur de la commande peut annuler cette demande.');
  const done = await env.prisma.discordPendingAction.updateMany({
    where: { id: row.id, status: 'pending' },
    data: { status: 'cancelled', resolvedAt: env.now() },
  });
  if (done.count === 1) return { ok: true, alreadyRecorded: false };
  const fresh = await env.prisma.discordPendingAction.findUnique({ where: { id: row.id } });
  return { ok: true, alreadyRecorded: fresh?.status === 'confirmed' };
}

async function closeAs(env: CommandEnv, id: string, status: 'refused' | 'expired', now: Date): Promise<void> {
  await env.prisma.discordPendingAction.updateMany({
    where: { id, status: { in: ['pending', 'confirmed'] }, contributionId: null },
    data: { status, resolvedAt: now },
  });
}

/** Supprime les demandes en attente anciennes (entretien : appelé par la boucle du bot). Jamais une contribution. */
export async function purgePendingActions(env: Pick<CommandEnv, 'prisma' | 'now'>, olderThanMs = 7 * 24 * 3_600_000): Promise<number> {
  const cutoff = new Date(env.now().getTime() - olderThanMs);
  const { count } = await env.prisma.discordPendingAction.deleteMany({ where: { createdAt: { lt: cutoff } } });
  const treasury = await env.prisma.discordTreasuryPending.deleteMany({ where: { createdAt: { lt: cutoff } } });
  return count + treasury.count;
}
