import 'server-only';
import {
  COMMANDS,
  getCommandSettings,
  getPermissionDefinition,
  readCommandRegistration,
  requestCommandReinstall,
  updateCommandSetting,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';
import { readJson } from './http';

const patchSchema = z
  .object({
    enabled: z.boolean().optional(),
    allowPublic: z.boolean().optional(),
    // 0 = ligne jamais modifiée (valeurs par défaut du code).
    expectedVersion: z.number().int().min(0),
  })
  .strict();

const AREA = ['admin.access', 'settings.view'] as const;
const MANAGE = ['admin.access', 'settings.manage'] as const;

async function snapshot(deps: Deps, canManage: boolean) {
  const [settings, registration] = await Promise.all([getCommandSettings(deps.prisma), readCommandRegistration(deps.prisma)]);
  return {
    canManage,
    registration,
    commands: COMMANDS.map((c) => ({
      name: c.name,
      description: c.description,
      usage: c.usage,
      writes: c.writes,
      shareable: c.shareable,
      requires: c.required.map((k) => ({ key: k, label: getPermissionDefinition(k)?.label ?? k })),
      setting: settings[c.name],
    })),
  };
}

/** GET /api/admin/discord-commands — état des commandes (réglages, droits exigés, enregistrement sur le serveur). */
export async function handleGetDiscordCommands(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: AREA,
    consider: ['settings.manage'],
    userLimit: { name: 'discord-commands', limit: 60, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  return jsonResponse(await snapshot(deps, g.ctx.permissions.has('settings.manage')));
}

/** PATCH /api/admin/discord-commands/{command} — activer/désactiver, autoriser la publication (commandes publiables uniquement). */
export async function handleUpdateDiscordCommand(deps: Deps, req: Request, command: string): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: MANAGE,
    mutate: true,
    userLimit: { name: 'discord-commands-write', limit: 20, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, patchSchema, 2 * 1024);
  if (!body.ok) return body.response;
  if (body.data.enabled === undefined && body.data.allowPublic === undefined)
    return apiError(400, 'requete_invalide', 'Aucune modification demandée.');
  const result = await updateCommandSetting(deps.prisma, {
    command,
    enabled: body.data.enabled,
    allowPublic: body.data.allowPublic,
    expectedVersion: body.data.expectedVersion,
    actor: { discordId: g.ctx.user.discordId, username: g.ctx.user.username },
    ip: g.ip,
    now: deps.now(),
  });
  if (result.ok) return jsonResponse(await snapshot(deps, true));
  if (result.code === 'unknown_command') return apiError(404, 'commande_introuvable', result.message);
  if (result.code === 'conflict') return jsonResponse({ erreur: 'conflit_version', message: result.message }, 409);
  return apiError(422, 'publication_interdite', result.message);
}

/** POST /api/admin/discord-commands/reinstall — demande au bot de réenregistrer les commandes sur le serveur (moins d'une minute). */
export async function handleReinstallDiscordCommands(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: MANAGE,
    mutate: true,
    userLimit: { name: 'discord-commands-reinstall', limit: 6, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  await requestCommandReinstall(deps.prisma, {
    actor: { discordId: g.ctx.user.discordId, username: g.ctx.user.username },
    ip: g.ip,
    now: deps.now(),
  });
  return jsonResponse(await snapshot(deps, true));
}
