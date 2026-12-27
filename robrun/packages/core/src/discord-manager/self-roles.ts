import type { PrismaClient } from '@robrun/db';

/**
 * Rôles qu'une attribution AUTOMATIQUE (libre-service, règlement, acceptation) ne doit jamais donner : ceux qui portent une permission du SITE
 * (sinon un gestionnaire d'accueil contournerait `setRolePermissions`) et ceux qui gèrent une catégorie de tickets (accès aux tickets
 * confidentiels). Lecture en base à chaque contrôle : une permission accordée plus tard ferme aussitôt l'attribution.
 */
export async function blockedAutoRoles(
  prisma: Pick<PrismaClient, 'rolePermission' | 'ticketCategory' | 'managerSettings'>,
  ids: readonly string[],
): Promise<Set<string>> {
  const wanted = [...new Set(ids)];
  if (wanted.length === 0) return new Set();
  const [perms, cats, settings] = await Promise.all([
    prisma.rolePermission.findMany({ where: { roleId: { in: wanted } }, select: { roleId: true }, distinct: ['roleId'] }),
    prisma.ticketCategory.findMany({ select: { handlerRoleIds: true } }),
    prisma.managerSettings.findFirst({ select: { protectedRoleIds: true } }),
  ]);
  const blocked = new Set(perms.map((p) => p.roleId));
  for (const c of cats) for (const r of c.handlerRoleIds) if (wanted.includes(r)) blocked.add(r);
  // Les rôles PROTÉGÉS du SERVER MANAGER ne s'attribuent jamais automatiquement (relu à chaque attribution).
  for (const r of settings?.protectedRoleIds ?? []) if (wanted.includes(r)) blocked.add(r);
  return blocked;
}

export const AUTO_ROLE_REFUSAL =
  'Ce rôle porte des permissions du site ou gère des tickets : il ne peut pas être attribué automatiquement.';

/**
 * À l'ENREGISTREMENT d'une configuration d'accueil ou de recrutement : un gestionnaire (hors administrateur principal) ne peut choisir
 * pour l'auto-attribution qu'un rôle STRICTEMENT inférieur à son propre rôle le plus haut (même règle que `checkRoleAssign`).
 */
export function autoRolesAboveActor(
  ctx: { roleActor: { isOwner: boolean; topPosition: number }; roles: readonly { id: string; position: number }[] },
  ids: readonly string[],
): boolean {
  if (ctx.roleActor.isOwner) return false;
  return ids.some((id) => {
    const r = ctx.roles.find((x) => x.id === id);
    return !r || r.position >= ctx.roleActor.topPosition;
  });
}
