import 'server-only';
import {
  DiscordApiError,
  DiscordUnavailableError,
  TEMPLATE_KEYS,
  applyTemplateToRole,
  isSnowflake,
  isTemplateKey,
  listTemplates,
  updateTemplate,
  type PermissionKey,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';
import { readJson, validationError } from './http';

const AREA = ['admin.access', 'permissions.manage'] as const satisfies readonly PermissionKey[];

const updateSchema = z.object({ expectedVersion: z.number().int().min(0), permissions: z.array(z.string().max(64)).max(200) }).strict();
const applySchema = z.object({ template: z.enum(TEMPLATE_KEYS), mode: z.enum(['merge', 'replace']) }).strict();

/** GET /api/admin/templates */
export async function handleListTemplates(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: AREA, userLimit: { name: 'templates', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  return jsonResponse({ templates: await listTemplates(deps.prisma) });
}

/** PUT /api/admin/templates/{key} — personnalise un modèle (n'accorde rien à aucun rôle). */
export async function handleUpdateTemplate(deps: Deps, req: Request, key: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: AREA, mutate: true, userLimit: { name: 'template-write', limit: 20, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  if (!isTemplateKey(key)) return apiError(404, 'modele_introuvable', 'Ce modèle n’existe pas.');
  const body = await readJson(req, updateSchema, 8 * 1024);
  if (!body.ok) return body.response;
  const result = await updateTemplate(deps.prisma, {
    actor: { discordId: g.ctx.user.discordId, username: g.ctx.user.username, roleIds: g.ctx.roleIds, isOwner: g.ctx.isOwner },
    key,
    expectedVersion: body.data.expectedVersion,
    requested: body.data.permissions,
    ip: g.ip,
  });
  if (result.ok) return jsonResponse({ templates: await listTemplates(deps.prisma) });
  switch (result.code) {
    case 'invalid':
      return validationError(result.issues.map((message) => ({ field: 'permissions', message })));
    case 'conflict':
      return apiError(409, 'conflit_version', 'Ce modèle a été modifié entre-temps. Rechargez-le avant de réessayer.');
    case 'elevation':
      return apiError(403, 'elevation_interdite', 'Vous ne pouvez accorder ou retirer que des permissions que vous détenez vous-même.');
  }
}

/** POST /api/admin/roles/{roleId}/template — applique un modèle à un rôle Discord existant (toutes les règles de hiérarchie s'appliquent). */
export async function handleApplyTemplate(deps: Deps, req: Request, roleId: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: AREA, mutate: true, userLimit: { name: 'template-apply', limit: 20, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  if (!isSnowflake(roleId)) return apiError(400, 'requete_invalide', 'Identifiant de rôle invalide.');
  const body = await readJson(req, applySchema, 1024);
  if (!body.ok) return body.response;

  let liveRoles;
  try {
    liveRoles = await deps.discord.getGuildRoles(deps.config.guildId);
  } catch (err) {
    if (err instanceof DiscordUnavailableError || err instanceof DiscordApiError) {
      deps.logger.warn('Hiérarchie des rôles non vérifiable', { error: err });
      return apiError(
        503,
        'verification_impossible',
        'La hiérarchie des rôles ne peut pas être vérifiée pour le moment. Aucune modification n’a été faite.',
        {
          'retry-after': '30',
        },
      );
    }
    throw err;
  }
  const result = await applyTemplateToRole(deps.prisma, {
    actor: { discordId: g.ctx.user.discordId, username: g.ctx.user.username, roleIds: g.ctx.roleIds, isOwner: g.ctx.isOwner },
    key: body.data.template,
    roleId,
    mode: body.data.mode,
    liveRoles,
    ip: g.ip,
  });
  if (result.ok) return jsonResponse({ role: result.role, changes: result.change, templates: await listTemplates(deps.prisma) });
  switch (result.code) {
    case 'role_not_found':
      return apiError(404, 'role_introuvable', 'Ce rôle n’existe pas (ou plus) sur le serveur Discord.');
    case 'hierarchy':
      return apiError(
        403,
        'hierarchie_interdite',
        'Vous ne pouvez modifier que les rôles situés strictement sous votre rôle le plus élevé.',
      );
    case 'elevation':
      return apiError(403, 'elevation_interdite', 'Vous ne pouvez accorder ou retirer que des permissions que vous détenez vous-même.');
    case 'self_impact':
      return apiError(
        403,
        'auto_modification_interdite',
        'Cette modification retirerait des privilèges que vous détenez vous-même : elle est refusée.',
      );
  }
}
