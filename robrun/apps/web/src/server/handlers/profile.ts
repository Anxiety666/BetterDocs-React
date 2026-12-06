import 'server-only';
import { updateOwnProfile, validateProfileInput } from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';
import { readJson, validationError } from './http';

const bodySchema = z
  .object({ robPseudo: z.string().max(200).nullable().optional(), bio: z.string().max(2000).nullable().optional() })
  .strict()
  .refine((b) => b.robPseudo !== undefined || b.bio !== undefined);

/**
 * PATCH /api/profile — modifie le profil de l'utilisateur AUTHENTIFIÉ, et lui seul : aucun identifiant de membre n'est accepté
 * (ni dans l'URL ni dans le corps), les champs Discord ne sont pas modifiables (schéma strict).
 */
export async function handleUpdateProfile(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['profile.update'],
    mutate: true,
    userLimit: { name: 'profile', limit: 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, bodySchema, 4 * 1024);
  if (!body.ok) return body.response;
  const checked = validateProfileInput(body.data);
  if (!checked.ok) return validationError(checked.issues);
  const profile = await updateOwnProfile(
    deps.prisma,
    { userId: g.ctx.user.id, discordId: g.ctx.user.discordId, username: g.ctx.user.username, ip: g.ip },
    checked.value,
  );
  if (!profile) return apiError(404, 'profil_introuvable', 'Profil introuvable.');
  return jsonResponse({ profile });
}
