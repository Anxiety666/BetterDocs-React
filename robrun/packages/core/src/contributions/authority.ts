import type { PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { DiscordApiError, DiscordUnavailableError, type DiscordClient } from '../discord/client';
import type { Logger } from '../logger';
import { evaluateContributionActor, type ContributionActorDecision } from './access';

/**
 * Décision de hiérarchie FAISANT FOI pour une écriture financière, partagée par le site et par les commandes Discord
 * (une seule implémentation : jamais de règle dupliquée). Les positions des rôles ET les rôles du membre concerné sont lus EN
 * DIRECT sur Discord ; les rôles de l'acteur viennent de la vérification en direct déjà faite par l'appelant.
 * Discord injoignable = `unverifiable` (l'appelant REFUSE l'écriture).
 */
export interface AuthorityDeps {
  prisma: PrismaClient;
  discord: DiscordClient;
  guildId: string;
  logger?: Logger | undefined;
}

export type AuthorityResult = { ok: true; decision: ContributionActorDecision } | { ok: false; reason: 'unverifiable' };

export async function decideContributionAuthority(
  deps: AuthorityDeps,
  actor: { discordId: string; roleIds: readonly string[]; isOwner: boolean },
  target: { discordId: string; roleIds: readonly string[]; inGuild: boolean },
): Promise<AuthorityResult> {
  try {
    const liveRoles = await deps.discord.getGuildRoles(deps.guildId);
    let targetRoleIds = target.roleIds;
    if (target.inGuild) {
      const live = await deps.discord.getGuildMember(deps.guildId, target.discordId);
      if (live) targetRoleIds = live.roles;
    }
    return {
      ok: true,
      decision: evaluateContributionActor({
        actorIsOwner: actor.isOwner,
        actorDiscordId: actor.discordId,
        targetDiscordId: target.discordId,
        actorRoleIds: actor.roleIds,
        targetRoleIds,
        positions: new Map(liveRoles.map((r) => [r.id, r.position])),
      }),
    };
  } catch (err) {
    if (err instanceof DiscordUnavailableError || err instanceof DiscordApiError) {
      deps.logger?.warn('Hiérarchie des contributions non vérifiable', { error: err });
      return { ok: false, reason: 'unverifiable' };
    }
    throw err;
  }
}

/** Messages communs (site et Discord) : refus de hiérarchie et vérification impossible. */
export const AUTHORITY_MESSAGES = {
  self: 'Vous ne pouvez pas enregistrer ni corriger vos propres contributions : demandez à un membre de rang supérieur.',
  hierarchy: 'Vous ne pouvez agir que sur les membres dont le rôle le plus élevé est strictement inférieur au vôtre.',
  unverifiable: 'La hiérarchie des rôles ne peut pas être vérifiée pour le moment. Aucune modification n’a été faite.',
} as const;

/** Trace un refus de hiérarchie dans le journal d'audit (même action que sur le site ; `via` précise le canal quand ce n'est pas le site). */
export async function recordContributionDenial(
  prisma: PrismaClient,
  p: {
    actor: { discordId: string; username: string };
    targetDiscordId: string;
    decision: Extract<ContributionActorDecision, { allowed: false }>;
    verb: string;
    ip?: string | null;
    via?: 'discord';
  },
): Promise<void> {
  await writeAudit(prisma, {
    category: 'SYSTEM',
    action: p.decision.reason === 'self' ? 'contribution.self_blocked' : 'contribution.hierarchy_blocked',
    actorDiscordId: p.actor.discordId,
    actorName: p.actor.username,
    targetType: 'member',
    targetId: p.targetDiscordId,
    details: p.via ? { attempted: p.verb, via: p.via } : { attempted: p.verb },
    ip: p.ip ?? null,
  });
}
