import type { PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { cleanText, hasForbiddenChars } from '../text';

export const ROB_PSEUDO_MAX = 32;
export const BIO_MAX = 500;

/** Lettres/chiffres (Unicode) puis lettres, chiffres, espace et quelques séparateurs usuels. */
const ROB_PSEUDO_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} _.\-[\]()']{0,31}$/u;

export interface ValidationIssue {
  field: string;
  message: string;
}

export interface ProfileInput {
  /** `null` ou chaîne vide : efface le pseudo. `undefined` : inchangé. */
  robPseudo?: string | null;
  bio?: string | null;
}

export interface CleanProfile {
  robPseudo?: string | null;
  bio?: string | null;
}

export function validateProfileInput(input: ProfileInput): { ok: true; value: CleanProfile } | { ok: false; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  const value: CleanProfile = {};
  if (input.robPseudo !== undefined) {
    if (input.robPseudo === null || input.robPseudo.trim() === '') value.robPseudo = null;
    else if (hasForbiddenChars(input.robPseudo))
      issues.push({ field: 'robPseudo', message: 'Le pseudo contient des caractères interdits.' });
    else {
      const v = cleanText(input.robPseudo);
      if (v.length > ROB_PSEUDO_MAX)
        issues.push({ field: 'robPseudo', message: `Le pseudo ne peut dépasser ${ROB_PSEUDO_MAX} caractères.` });
      else if (!ROB_PSEUDO_PATTERN.test(v))
        issues.push({
          field: 'robPseudo',
          message: "Le pseudo doit commencer par une lettre ou un chiffre (lettres, chiffres, espaces, . _ - ( ) [ ] ' autorisés).",
        });
      else value.robPseudo = v;
    }
  }
  if (input.bio !== undefined) {
    if (input.bio === null || input.bio.trim() === '') value.bio = null;
    else {
      const v = cleanText(input.bio, { multiline: true });
      if ([...v].length > BIO_MAX) issues.push({ field: 'bio', message: `La présentation ne peut dépasser ${BIO_MAX} caractères.` });
      else value.bio = v;
    }
  }
  return issues.length ? { ok: false, issues } : { ok: true, value };
}

export interface OwnProfile {
  robPseudo: string | null;
  bio: string | null;
  joinedGuildAt: string | null;
  firstLoginAt: string | null;
  lastLoginAt: string | null;
}

export async function getOwnProfile(prisma: PrismaClient, userId: string): Promise<OwnProfile | null> {
  const u = await prisma.user.findUnique({ where: { id: userId } });
  if (!u) return null;
  return {
    robPseudo: u.robPseudo,
    bio: u.bio,
    joinedGuildAt: u.joinedGuildAt?.toISOString() ?? null,
    firstLoginAt: u.firstLoginAt?.toISOString() ?? null,
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
  };
}

/**
 * Met à jour UNIQUEMENT le profil de l'utilisateur authentifié (le seul identifiant accepté est celui de la session : aucune
 * route ne permet de viser un autre membre). Les champs Discord (pseudo, avatar, rôles) ne sont jamais modifiables ici.
 * Le journal d'audit ne contient que les NOMS des champs modifiés, jamais leur contenu.
 */
export async function updateOwnProfile(
  prisma: PrismaClient,
  actor: { userId: string; discordId: string; username: string; ip?: string | null },
  value: CleanProfile,
): Promise<OwnProfile | null> {
  const fields = Object.keys(value);
  if (fields.length === 0) return getOwnProfile(prisma, actor.userId);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: actor.userId }, data: value });
    await writeAudit(tx, {
      category: 'SYSTEM',
      action: 'profile.updated',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'user',
      targetId: actor.discordId,
      details: { fields },
      ip: actor.ip ?? null,
    });
  });
  return getOwnProfile(prisma, actor.userId);
}
