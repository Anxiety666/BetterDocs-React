import 'server-only';
import {
  MEMBER_SORTS,
  MEMBER_STATUSES,
  MEMBER_USAGES,
  MAX_PAGE_SIZE,
  MAX_SEARCH_LENGTH,
  getMember,
  isSnowflake,
  listFilterRoles,
  listMembers,
  identity,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';
import { parseQuery } from './http';

const querySchema = z
  .object({
    q: z.string().max(MAX_SEARCH_LENGTH).optional(),
    role: z.string().refine(isSnowflake).optional(),
    status: z.enum(MEMBER_STATUSES).default('present'),
    usage: z.enum(MEMBER_USAGES).default('all'),
    sort: z.enum(MEMBER_SORTS).default('discord'),
    dir: z.enum(['asc', 'desc']).default('asc'),
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(25),
  })
  .strict();

const LIST = {
  required: ['members.view'],
  consider: ['members.details.view'],
  userLimit: { name: 'members', limit: 120, windowMs: 60_000 },
} as const;

/** GET /api/members — les champs détaillés ne sont calculés ni renvoyés sans `members.details.view` (vérifié à chaque appel). */
export async function handleListMembers(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, LIST);
  if (!g.ok) return g.response;
  const q = parseQuery(req, querySchema);
  if (!q.ok) return q.response;
  const details = g.ctx.permissions.has('members.details.view');
  const { role, ...rest } = q.data;
  const [page, roles] = await Promise.all([listMembers(deps.prisma, { ...rest, roleId: role }, details), listFilterRoles(deps.prisma)]);
  // Cartes compactes : seulement avec `profile.view`, et seulement pour les fiches que ce lecteur a le droit de voir.
  const cards: Record<string, identity.MiniCard> = {};
  if (g.ctx.permissions.has('profile.view')) {
    const m = await identity.miniCardsFor(
      deps.prisma,
      { userId: g.ctx.user.id, canFinance: g.ctx.permissions.has('contributions.view') },
      page.members.map((x) => x.id),
    );
    for (const [id, c] of m) cards[id] = c;
  }
  return jsonResponse({ ...page, roles, details, cards });
}

/** GET /api/members/{id} */
export async function handleGetMember(deps: Deps, req: Request, id: string): Promise<Response> {
  const g = await guardApi(deps, req, LIST);
  if (!g.ok) return g.response;
  if (!/^[a-z0-9]{20,32}$/.test(id)) return apiError(400, 'requete_invalide', 'Identifiant de membre invalide.');
  const details = g.ctx.permissions.has('members.details.view');
  const member = await getMember(deps.prisma, id, { detail: details, ownerDiscordIds: deps.config.adminDiscordUserIds });
  if (!member) return apiError(404, 'membre_introuvable', 'Ce membre est introuvable.');
  return jsonResponse({ member, details });
}
