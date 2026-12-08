import type { ZodType } from 'zod';
import { REGION_RE, SERVER_TYPE_RE, STEAM_APP_ID, MAX_PAGES } from './constants';
import { getJson, ProviderError, type FetchLike } from './http';
import { heistsSchema, historySchema, itemsSchema, serversPageSchema, steamNewsSchema, steamPlayersSchema, weaponsSchema } from './schemas';

/**
 * Appels aux endpoints DOCUMENTÉS et réellement joignables (vérifiés). Aucun paramètre libre n'est transmis : région, type et page sont
 * validés ; aucune donnée de membre ne quitte le serveur.
 *   MetaForge  GET /api/rob-run/servers?region&type&page · /servers/{region}/{id}/history · /items · /weapons · /heists
 *   Steam      ISteamUserStats/GetNumberOfCurrentPlayers/v1 · ISteamNews/GetNewsForApp/v2
 */
const MF = 'https://metaforge.app/api/rob-run';
const STEAM = 'https://api.steampowered.com';

async function call<T>(url: string, schema: ZodType<T>, fetchImpl?: FetchLike): Promise<T> {
  const raw = await getJson(url, fetchImpl);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new ProviderError('invalid');
  return parsed.data;
}

export function serversUrl(region: string, type: string, page: number): string {
  if (!REGION_RE.test(region) || !SERVER_TYPE_RE.test(type) || !Number.isInteger(page) || page < 1 || page > MAX_PAGES) {
    throw new ProviderError('forbidden_host');
  }
  return `${MF}/servers?region=${region}&type=${type}&page=${page}`;
}
export const fetchServersPage = (region: string, type: string, page: number, f?: FetchLike) =>
  call(serversUrl(region, type, page), serversPageSchema, f);
export function fetchServerHistory(region: string, id: number, f?: FetchLike) {
  if (!REGION_RE.test(region) || !Number.isInteger(id) || id < 0) throw new ProviderError('forbidden_host');
  return call(`${MF}/servers/${region}/${id}/history`, historySchema, f);
}
export const fetchItems = (f?: FetchLike) => call(`${MF}/items`, itemsSchema, f);
export const fetchWeapons = (f?: FetchLike) => call(`${MF}/weapons`, weaponsSchema, f);
export const fetchHeists = (f?: FetchLike) => call(`${MF}/heists`, heistsSchema, f);
export const fetchSteamPlayers = (f?: FetchLike) =>
  call(`${STEAM}/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=${STEAM_APP_ID}`, steamPlayersSchema, f);
export const fetchSteamNews = (count: number, f?: FetchLike) =>
  call(
    `${STEAM}/ISteamNews/GetNewsForApp/v2/?appid=${STEAM_APP_ID}&count=${Math.min(20, Math.max(1, Math.trunc(count)))}&maxlength=900`,
    steamNewsSchema,
    f,
  );
