import type { Db } from '@robrun/db';
import { evaluateChannelPrivacy } from '../announcements/discord-permissions';
import type { ChannelContext } from '../announcements/discord-sync';
import type { ChannelKind, SourceType } from './constants';

/**
 * Qui peut LIRE le détail d'une opération (joueur, montant) sur le site ? Les détenteurs de l'historique correspondant. Un message
 * Discord n'est publié que dans un salon que ces rôles seuls peuvent voir (règle prudente, la même que les annonces ciblées).
 */
export const AUDIENCE_PERMISSION: Record<SourceType, string> = {
  CONTRIBUTION: 'contributions.history.view',
  TREASURY: 'treasury.history.view',
};

/** Sources dont un salon reçoit des messages : les ajouts regroupent contributions et recettes, les retraits seulement la banque. */
export const SOURCES_OF: Record<ChannelKind, readonly SourceType[]> = {
  ADDITIONS: ['CONTRIBUTION', 'TREASURY'],
  WITHDRAWALS: ['TREASURY'],
};

export type AudienceVerdict =
  { ok: true } | { ok: false; code: 'channel_not_found' | 'broadcast_channel' | 'not_restricted'; leaks: string[] };

export async function authorizedRoleIds(db: Db, sourceType: SourceType): Promise<string[]> {
  const rows = await db.rolePermission.findMany({ where: { permission: AUDIENCE_PERMISSION[sourceType] }, select: { roleId: true } });
  return rows.map((r) => r.roleId);
}

/**
 * Le salon est-il RÉSERVÉ aux rôles autorisés ? (@everyone, tout autre rôle non autorisé et toute surcharge de membre ne doivent
 * pas voir le salon ; un salon d'annonces diffusable est refusé.) Fermé par défaut : sans rôle autorisé, tout salon visible est refusé.
 */
export function channelAudienceVerdict(ctx: ChannelContext, channelId: string, authorized: readonly string[]): AudienceVerdict {
  const channel = ctx.channels.find((c) => c.id === channelId);
  if (!channel) return { ok: false, code: 'channel_not_found', leaks: [] };
  if (channel.type === 5) return { ok: false, code: 'broadcast_channel', leaks: ["salon d'annonces (diffusable)"] };
  const verdict = evaluateChannelPrivacy(ctx.perm, channel, authorized, { ignoreMemberIds: [ctx.botId] });
  return verdict.private ? { ok: true } : { ok: false, code: 'not_restricted', leaks: verdict.leaks.map((l) => l.name) };
}

/** Verdict pour un salon et une nature de notification (toutes les sources qu'il reçoit). */
export async function channelAudienceForKind(db: Db, ctx: ChannelContext, channelId: string, kind: ChannelKind): Promise<AudienceVerdict> {
  for (const source of SOURCES_OF[kind]) {
    const verdict = channelAudienceVerdict(ctx, channelId, await authorizedRoleIds(db, source));
    if (!verdict.ok) return verdict;
  }
  return { ok: true };
}
