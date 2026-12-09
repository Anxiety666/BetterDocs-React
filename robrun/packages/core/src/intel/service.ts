import type { PrismaClient } from '@robrun/db';
import { writeAudit } from '../audit';
import { getActiveSession } from '../sessions/active';
import { getIntel, peekIntel, type IntelDeps, type IntelResult } from './cache';
import { SAMPLE_BUCKET_MS, TTL } from './constants';
import type { FetchLike } from './http';
import { fetchHeists, fetchItems, fetchSteamNews, fetchSteamPlayers, fetchWeapons } from './providers';
import type { z } from 'zod';
import type { heistsSchema, itemsSchema, steamNewsSchema, weaponsSchema } from './schemas';
import { estimateWipe, peekServerSummary, refreshServerList, serversKey, type WipeEstimate } from './servers';
import { listSamples, purgeIntel, recordSample, type SamplePoint } from './samples';

export type Items = z.infer<typeof itemsSchema>;
export type Weapons = z.infer<typeof weaponsSchema>;
export type Heists = z.infer<typeof heistsSchema>;

// ------------------------------------------------------------------------------------------------------------ Steam
export interface PlayersNow {
  count: number;
}
export const loadSteamPlayers = async (deps: IntelDeps, f?: FetchLike): Promise<IntelResult<PlayersNow>> => {
  const res = await getIntel<PlayersNow>(deps, {
    cacheKey: 'steam:players',
    provider: 'steam',
    ttlMs: TTL.steamPlayers,
    fetch: async () => ({ count: (await fetchSteamPlayers(f)).response.player_count }),
  });
  if (res.fetched && res.data) await recordSample(deps.prisma, 'steam', res.data.count, res.fetchedAt ?? deps.now());
  return res;
};

export interface NewsItem {
  id: string;
  title: string;
  url: string | null;
  external: boolean;
  author: string;
  feed: string;
  at: number;
  summary: string;
  /** Mise à jour ou notes de version (déduit du titre, jamais inventé). */
  isUpdate: boolean;
}

/** BBCode Steam → texte brut court : aucune balise ni lien n'est conservé (seul le lien de l'article original est proposé). */
const isInvisible = (c: number) =>
  c < 32 ||
  (c >= 127 && c <= 159) ||
  (c >= 0x200b && c <= 0x200f) ||
  (c >= 0x202a && c <= 0x202e) ||
  (c >= 0x2066 && c <= 0x2069) ||
  c === 0xfeff;

export function plainText(raw: string, max = 360): string {
  const text = raw
    .replace(/\[img\][\s\S]*?\[\/img\]/gi, ' ')
    .replace(/\[url=[^\]]*\]([\s\S]*?)\[\/url\]/gi, '$1')
    .replace(/\[\/?[a-z0-9*]+(?:=[^\]]*)?\]/gi, ' ')
    .replace(/\{STEAM_CLAN_IMAGE\}\S*/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .split('')
    .map((c) => (isInvisible(c.charCodeAt(0)) ? ' ' : c))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}
const UPDATE_RE = /\b(patch|update|mise à jour|hotfix|notes? de version|release notes?|v\d+(\.\d+)+|wipe)\b/i;
/** Lien conservé seulement s'il est en https (affiché avec rel=noopener ; jamais ouvert côté serveur). */
const safeLink = (u: string): string | null => {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' && !url.username && !url.password ? url.toString() : null;
  } catch {
    return null;
  }
};
export const loadSteamNews = (deps: IntelDeps, f?: FetchLike): Promise<IntelResult<NewsItem[]>> =>
  getIntel<NewsItem[]>(deps, {
    cacheKey: 'steam:news',
    provider: 'steam',
    ttlMs: TTL.steamNews,
    fetch: async (): Promise<NewsItem[]> => {
      const data: z.infer<typeof steamNewsSchema> = await fetchSteamNews(12, f);
      return data.appnews.newsitems.map((n) => ({
        id: n.gid,
        title: n.title,
        url: safeLink(n.url),
        external: n.is_external_url,
        author: n.author,
        feed: n.feedlabel,
        at: n.date * 1000,
        summary: plainText(n.contents),
        isUpdate: UPDATE_RE.test(n.title),
      }));
    },
  });

// ------------------------------------------------------------------------------------------------------------ catalogue
export const loadItems = (deps: IntelDeps, f?: FetchLike) =>
  getIntel<Items>(deps, { cacheKey: 'mf:items', provider: 'metaforge', ttlMs: TTL.catalog, fetch: () => fetchItems(f) });
export const loadWeapons = (deps: IntelDeps, f?: FetchLike) =>
  getIntel<Weapons>(deps, { cacheKey: 'mf:weapons', provider: 'metaforge', ttlMs: TTL.catalog, fetch: () => fetchWeapons(f) });
export const loadHeists = (deps: IntelDeps, f?: FetchLike) =>
  getIntel<Heists>(deps, { cacheKey: 'mf:heists', provider: 'metaforge', ttlMs: TTL.catalog, fetch: () => fetchHeists(f) });

// ------------------------------------------------------------------------------------------------------------ serveur du clan
export interface ClanServerView {
  region: string;
  serverId: number;
  serverName: string;
  type: string | null;
  startedAt: Date | null;
  sessionId: string;
  sessionName: string | null;
  /** Vrai si la session active n'est plus celle à laquelle le serveur a été associé (un Wipe a eu lieu) : à re-sélectionner. */
  sessionChanged: boolean;
  closedDetectedAt: Date | null;
  closed: boolean;
  wipe: WipeEstimate | null;
}

export async function getClanServer(prisma: PrismaClient): Promise<ClanServerView | null> {
  const row = await prisma.clanServer.findUnique({ where: { id: 'clan' }, include: { session: { select: { name: true } } } });
  if (!row) return null;
  const active = await getActiveSession(prisma);
  const seen = await prisma.intelServer.findUnique({
    where: { region_serverId: { region: row.region, serverId: row.serverId } },
    select: { closedAt: true },
  });
  const closed = row.closedDetectedAt !== null || (seen?.closedAt ?? null) !== null;
  return {
    region: row.region,
    serverId: row.serverId,
    serverName: row.serverName,
    type: row.type,
    startedAt: row.startedAt,
    sessionId: row.sessionId,
    sessionName: row.session.name,
    sessionChanged: !!active && active.id !== row.sessionId,
    closedDetectedAt: row.closedDetectedAt,
    closed,
    wipe: closed ? null : await estimateWipe(prisma, row.region, row.startedAt),
  };
}

export type SelectClanServerResult = { ok: true; view: ClanServerView } | { ok: false; code: 'no_session' | 'not_found' | 'closed' };

/** Un serveur ouvert dont le dernier relevé est plus ancien que cette durée est considéré comme introuvable (liste à actualiser). */
const MAX_SEEN_AGE_MS = 3 * 3_600_000;

/**
 * Choisit le serveur du clan. Le serveur doit figurer dans les relevés du fournisseur (liste MetaForge relevée par le bot : jamais une
 * donnée envoyée par le client), récent et non fermé. L'association est écrite avec la session ACTIVE, dans une transaction, avec
 * l'audit. Aucune écriture financière, aucun Wipe, aucune modification de la session de jeu elle-même.
 */
export async function selectClanServer(
  deps: IntelDeps,
  actor: { discordId: string; username: string },
  input: { region: string; serverId: number },
): Promise<SelectClanServerResult> {
  const session = await getActiveSession(deps.prisma);
  if (!session) return { ok: false, code: 'no_session' };
  const found = await deps.prisma.intelServer.findUnique({
    where: { region_serverId: { region: input.region, serverId: input.serverId } },
  });
  const now = deps.now();
  if (!found) return { ok: false, code: 'not_found' };
  if (found.closedAt) return { ok: false, code: 'closed' };
  if (now.getTime() - found.lastSeenAt.getTime() > MAX_SEEN_AGE_MS) return { ok: false, code: 'not_found' };
  const raced = await deps.prisma.$transaction(async (tx) => {
    // Relecture de la session dans la transaction : un Wipe intercalé ne doit pas rattacher le serveur à une session archivée.
    const current = await tx.gameSession.findFirst({ where: { status: 'ACTIVE' }, select: { id: true } });
    if (current?.id !== session.id) return true;
    const before = await tx.clanServer.findUnique({ where: { id: 'clan' }, select: { serverId: true } });
    const data = {
      region: found.region,
      serverId: found.serverId,
      serverName: found.name,
      type: found.type,
      startedAt: found.startedAt,
      sessionId: session.id,
      selectedAt: now,
      closedDetectedAt: null,
    };
    await tx.clanServer.upsert({ where: { id: 'clan' }, create: { id: 'clan', ...data }, update: data });
    await writeAudit(tx, {
      category: 'SYSTEM',
      actorDiscordId: actor.discordId,
      actorName: actor.username,
      targetType: 'clan_server',
      targetId: String(found.serverId),
      action: 'intel.clan_server_selected',
      details: { region: found.region, serverId: found.serverId, sessionId: session.id, previousServerId: before?.serverId ?? null },
    });
    return false;
  });
  if (raced) return { ok: false, code: 'no_session' };
  const view = await getClanServer(deps.prisma);
  return view ? { ok: true, view } : { ok: false, code: 'not_found' };
}

/** Détection de fermeture du serveur du clan (appelée par le bot). INFORMATION SEULEMENT : aucun Wipe, aucune remise à zéro. */
export async function detectClanServerClosure(deps: IntelDeps): Promise<{ closed: boolean; newlyDetected: boolean }> {
  const clan = await deps.prisma.clanServer.findUnique({ where: { id: 'clan' } });
  if (!clan || clan.closedDetectedAt) return { closed: !!clan?.closedDetectedAt, newlyDetected: false };
  const page = await peekIntel<{ region: { closed: { id: number }[] } }>(
    deps,
    serversKey(clan.region, clan.type ?? 'first-timers', 1),
    TTL.serversPage1,
  );
  const seen = await deps.prisma.intelServer.findUnique({
    where: { region_serverId: { region: clan.region, serverId: clan.serverId } },
    select: { closedAt: true },
  });
  const inClosedList = !!page.data?.region.closed.some((c) => c.id === clan.serverId);
  if (!inClosedList && !seen?.closedAt) return { closed: false, newlyDetected: false };
  const done = await deps.prisma.clanServer.updateMany({
    where: { id: 'clan', closedDetectedAt: null },
    data: { closedDetectedAt: deps.now() },
  });
  return { closed: true, newlyDetected: done.count > 0 };
}

// ------------------------------------------------------------------------------------------------------------ passes d'arrière-plan
/** Une passe du bot : mesures Steam, actualités, liste des serveurs (progressive), fermeture du serveur du clan. Chaque étape est isolée. */
export async function refreshIntel(
  deps: IntelDeps,
  opts: { maxServerFetches?: number } = {},
  f?: FetchLike,
): Promise<{ steam: boolean; news: boolean; servers: boolean }> {
  const steam = (await loadSteamPlayers(deps, f).catch(() => null))?.status !== 'unavailable';
  const news = (await loadSteamNews(deps, f).catch(() => null))?.status !== 'unavailable';
  // Une ouverture planifiée approche : le relevé de la page 1 (qui porte les horaires) est rafraîchi chaque minute au lieu de 3 min
  // (1 requête/min au plus, bien sous le quota MetaForge) pour que l'alerte « ouverture imminente » reflète un changement d'horaire.
  const near = await peekServerSummary(deps).catch(() => null);
  const soon = near?.data?.regions.some(
    (r) =>
      r.nextScheduledTs !== null &&
      r.nextScheduledTs - deps.now().getTime() < 20 * 60_000 &&
      r.nextScheduledTs - deps.now().getTime() > -2 * 60_000,
  );
  const list = await refreshServerList(deps, opts.maxServerFetches ?? 3, f, soon ? 55_000 : undefined).catch(() => ({
    fetched: 0,
    ok: false,
  }));
  await detectClanServerClosure(deps).catch(() => undefined);
  return { steam, news, servers: list.ok };
}

export { purgeIntel, listSamples };
export type { SamplePoint };
export const SAMPLE_BUCKET = SAMPLE_BUCKET_MS;
