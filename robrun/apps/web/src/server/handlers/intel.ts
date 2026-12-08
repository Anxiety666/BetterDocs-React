import 'server-only';
import {
  INTEL_ERROR_LABELS,
  SOURCE_LINKS,
  buildOverview,
  getIntel,
  listServers,
  loadHeists,
  loadItems,
  loadWeapons,
  selectClanServer,
  fetchServerHistory,
  peekIntel,
  REGION_RE,
  SERVER_TYPE_RE,
  type IntelResult,
  type SourceInfo,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';
import { readJson } from './http';

const VIEW = ['intel.view'] as const;
const MANAGE = ['intel.view', 'intel.manage'] as const;
const dateOf = (d: Date | null) => d?.toISOString() ?? null;
const sourceDto = (s: SourceInfo) => ({
  provider: s.provider,
  status: s.status,
  fetchedAt: dateOf(s.fetchedAt),
  error: s.error ? { code: s.error, label: INTEL_ERROR_LABELS[s.error] } : null,
  link: SOURCE_LINKS[s.provider],
});
const infoOf = (provider: 'metaforge' | 'steam', r: IntelResult<unknown>): SourceInfo => ({
  provider,
  status: r.status,
  fetchedAt: r.fetchedAt,
  error: r.error,
});
const toMs = (v: number | null) => v;

/** GET — vue d'ensemble : joueurs, serveurs, actualités, serveur du clan, historique 7 jours. Aucune donnée de membre. */
export async function handleIntelOverview(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: VIEW,
    consider: ['intel.manage'],
    userLimit: { name: 'intel', limit: 60, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const o = await buildOverview({ prisma: deps.prisma, now: deps.now }, { live: true, newsCount: 8 });
  const clan = o.clan;
  return jsonResponse({
    canManage: g.ctx.permissions.has('intel.manage'),
    players: { ...o.players, source: sourceDto(o.players.source) },
    servers: {
      regions: o.servers.regions.map((r) => ({ ...r, nextOpeningAt: toMs(r.nextOpeningAt) })),
      types: o.servers.types,
      source: sourceDto(o.servers.source),
    },
    news: { items: o.news.items, source: sourceDto(o.news.source) },
    clan: clan && {
      ...clan,
      startedAt: dateOf(clan.startedAt),
      closedDetectedAt: dateOf(clan.closedDetectedAt),
      wipe: clan.wipe && {
        basedOn: clan.wipe.basedOn,
        medianDays: clan.wipe.medianDays,
        earliest: clan.wipe.earliest.toISOString(),
        likely: clan.wipe.likely.toISOString(),
        latest: clan.wipe.latest.toISOString(),
      },
    },
    history: o.history.players.map((p) => ({ at: p.at.toISOString(), players: p.players })),
  });
}

const serversQuery = z.object({
  region: z.string().regex(REGION_RE).optional(),
  type: z.string().regex(SERVER_TYPE_RE).optional(),
  q: z.string().trim().max(40).optional(),
  occupancy: z.coerce.number().int().min(0).max(10).optional(),
  state: z.enum(['open', 'closed']).optional(),
  page: z.coerce.number().int().min(1).max(500).default(1),
});

/** GET — explorateur : lecture de la base (relevés du bot, aucune requête vers le fournisseur) ; recherche et filtres côté serveur. */
export async function handleIntelServers(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: VIEW, userLimit: { name: 'intel-servers', limit: 120, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const q = serversQuery.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return apiError(400, 'requete_invalide', 'Filtres invalides.');
  const pageSize = 20;
  const { rows, total } = await listServers(deps.prisma, { ...q.data, pageSize });
  const summary = await peekIntel({ prisma: deps.prisma, now: deps.now }, 'mf:servers:eu:first-timers:1', 180_000);
  return jsonResponse({
    total,
    page: q.data.page,
    pages: Math.max(1, Math.ceil(total / pageSize)),
    items: rows.map((r) => ({
      region: r.region,
      serverId: r.serverId,
      name: r.name,
      type: r.type,
      startedAt: dateOf(r.startedAt),
      closedAt: dateOf(r.closedAt),
      peak: r.peak,
      occupancy: r.occupancy,
      wipes: r.wipes,
      scheduled: r.scheduled,
    })),
    source: sourceDto(infoOf('metaforge', summary)),
  });
}

const kindQuery = z.object({
  kind: z.enum(['items', 'weapons', 'heists']),
  q: z.string().trim().max(40).optional(),
  category: z
    .string()
    .regex(/^[a-z-]{1,30}$/)
    .optional(),
});

/** GET — base de connaissances (objets, armes, braquages) : catalogue MetaForge en cache partagé (6 h), filtré côté serveur. */
export async function handleIntelKnowledge(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: VIEW, userLimit: { name: 'intel-knowledge', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const q = kindQuery.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return apiError(400, 'requete_invalide', 'Requête invalide.');
  const d = { prisma: deps.prisma, now: deps.now };
  const needle = q.data.q?.toLowerCase();
  if (q.data.kind === 'items') {
    const r = await loadItems(d, deps.intelFetch);
    const items = (r.data?.items ?? []).filter(
      (i) => (!q.data.category || i.category === q.data.category) && (!needle || i.name.toLowerCase().includes(needle)),
    );
    return jsonResponse({
      categories: r.data?.categories ?? {},
      total: items.length,
      items: items.slice(0, 60),
      source: sourceDto(infoOf('metaforge', r)),
    });
  }
  if (q.data.kind === 'weapons') {
    const r = await loadWeapons(d, deps.intelFetch);
    return jsonResponse({ weapons: r.data?.weapons ?? [], source: sourceDto(infoOf('metaforge', r)) });
  }
  const r = await loadHeists(d, deps.intelFetch);
  const heists = (r.data?.heists ?? []).filter((h) => !needle || h.name.toLowerCase().includes(needle));
  return jsonResponse({ heists, source: sourceDto(infoOf('metaforge', r)) });
}

const historyQuery = z.object({ region: z.string().regex(REGION_RE), id: z.coerce.number().int().min(0).max(1e9) });

/** GET — courbe de population d'un serveur (MetaForge : serveurs suivis uniquement ; sinon « indisponible », jamais inventée). */
export async function handleIntelServerHistory(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: VIEW, userLimit: { name: 'intel-history', limit: 30, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const q = historyQuery.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return apiError(400, 'requete_invalide', 'Requête invalide.');
  // Seuls les serveurs déjà relevés peuvent être interrogés : pas de relais ouvert vers le fournisseur.
  const known = await deps.prisma.intelServer.findUnique({
    where: { region_serverId: { region: q.data.region, serverId: q.data.id } },
    select: { serverId: true },
  });
  if (!known) return apiError(404, 'introuvable', 'Serveur inconnu.');
  const r = await getIntel(
    { prisma: deps.prisma, now: deps.now },
    {
      cacheKey: `mf:history:${q.data.region}:${q.data.id}`,
      provider: 'metaforge',
      ttlMs: 30 * 60_000,
      fetch: async () => (await fetchServerHistory(q.data.region, q.data.id, deps.intelFetch)).points,
    },
  );
  return jsonResponse({ points: r.data ?? [], source: sourceDto(infoOf('metaforge', r)) });
}

const selectSchema = z
  .object({
    region: z.string().regex(REGION_RE),
    serverId: z.number().int().min(0).max(1e9),
  })
  .strict();

/**
 * POST — choisir le serveur du clan (administrateur : `intel.manage`, sensible, vérifié en direct). Le serveur doit figurer dans la liste du
 * fournisseur ; l'association est faite avec la session ACTIVE. Ne lance aucun Wipe et ne touche à aucune donnée financière.
 */
export async function handleSelectClanServer(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: MANAGE,
    mutate: true,
    userLimit: { name: 'intel-clan-server', limit: 10, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, selectSchema, 1024);
  if (!body.ok) return body.response;
  const r = await selectClanServer(
    { prisma: deps.prisma, now: deps.now },
    { discordId: g.ctx.user.discordId, username: g.ctx.user.username },
    body.data,
  );
  if (r.ok) return jsonResponse({ ok: true });
  const map = {
    no_session: [409, 'aucune_session', 'Aucune session de jeu active.'],
    not_found: [404, 'introuvable', 'Ce serveur ne figure plus dans la liste : actualisez la page.'],
    closed: [409, 'serveur_ferme', 'Ce serveur est fermé : choisissez un serveur ouvert.'],
  } as const;
  const [status, code, message] = map[r.code];
  return apiError(status, code, message);
}
