import type { PrismaClient } from '@robrun/db';

/**
 * Rôles qu'une attribution AUTOMATIQUE (libre-service, règlement, acceptation) ne doit jamais donner : ceux qui portent une permission du SITE
 * (sinon un gestionnaire d'accueil contournerait `setRolePermissions`) et ceux qui gèrent une catégorie de tickets (accès aux tickets
 * confidentiels). Lecture en base à chaque contrôle : une permission accordée plus tard ferme aussitôt l'attribution.
 */
export async function blockedAutoRoles(
  prisma: Pick<PrismaClient, 'rolePermission' | 'ticketCategory'>,
  ids: readonly string[],
): Promise<Set<string>> {
  const wanted = [...new Set(ids)];
  if (wanted.length === 0) return new Set();
  const [perms, cats] = await Promise.all([
    prisma.rolePermission.findMany({ where: { roleId: { in: wanted } }, select: { roleId: true }, distinct: ['roleId'] }),
    prisma.ticketCategory.findMany({ select: { handlerRoleIds: true } }),
  ]);
  const blocked = new Set(perms.map((p) => p.roleId));
  for (const c of cats) for (const r of c.handlerRoleIds) if (wanted.includes(r)) blocked.add(r);
  return blocked;
}

export const AUTO_ROLE_REFUSAL =
  'Ce rôle porte des permissions du site ou gère des tickets : il ne peut pas être attribué automatiquement.';
