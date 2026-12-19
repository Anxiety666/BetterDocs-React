import 'server-only';
import { identity as idy } from '@robrun/core';
import type { Deps } from '../deps';
import type { AuthContext } from '../guard';

/**
 * Cartes d'identité pour les listes (phase 13.5.1). Une seule règle pour tous les écrans : mêmes visibilité (membres « Clan », présents sur
 * le serveur, ou soi-même) et même règle financière que la fiche de joueur. Le lecteur doit avoir été évalué avec
 * `consider: ['contributions.view', 'members.view']` pour que ces droits soient pris en compte.
 */
export const CARD_PERMISSIONS = ['contributions.view', 'members.view'] as const;

export async function cardsOf(deps: Deps, ctx: AuthContext, userIds: string[]): Promise<idy.CardMap> {
  const ids = [...new Set(userIds.filter((x) => typeof x === 'string' && x.length > 0))].slice(0, 300);
  if (!ids.length) return {};
  return idy.cardsFor(deps.prisma, { userId: ctx.user.id, canFinance: ctx.permissions.has('contributions.view') }, ids, {
    withAvatars: ctx.permissions.has('members.view'),
  });
}
