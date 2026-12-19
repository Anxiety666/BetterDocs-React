/**
 * Points d'accroche après une réconciliation d'expérience (phase 13.5.1). Permet à IDENTITY de retirer un cosmétique équipé devenu
 * indisponible (accomplissement corrigé ou révoqué) sans que PROGRESSION dépende d'IDENTITY (pas de cycle d'import).
 * Un échec d'un point d'accroche n'annule JAMAIS la réconciliation : il est seulement ignoré (la vérification à l'affichage reste le filet de sécurité).
 */
import type { PrismaClient } from '@robrun/db';

export type UserReconciledHook = (prisma: PrismaClient, userId: string) => Promise<void>;
const hooks = new Set<UserReconciledHook>();

export function onUserReconciled(hook: UserReconciledHook): void {
  hooks.add(hook);
}

export async function runUserReconciledHooks(prisma: PrismaClient, userId: string): Promise<void> {
  for (const h of hooks) {
    try {
      await h(prisma, userId);
    } catch {
      /* ignoré : voir l'en-tête du fichier */
    }
  }
}
