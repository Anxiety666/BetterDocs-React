import 'server-only';
import { identity as idy, progression as pg } from '@robrun/core';
import { z } from 'zod';
import manifest from '@/lib/game-icons.manifest.json';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse, type AuthContext } from '../guard';
import { readJson } from './http';

/**
 * EL ZOBIUM IDENTITY (phase 13.5). AUCUNE permission nouvelle :
 *  - sa propre identité (atelier, collection, préférences) : `profile.view`, l'identifiant du membre vient TOUJOURS de la session ;
 *  - l'identité d'un autre membre : fiche de joueur existante (`members.view` + choix « Clan » du membre), via `/api/progression/members/{id}` ;
 *  - administration : `settings.view` (lecture), `settings.manage` (écriture, vérification EN DIRECT, journal d'audit).
 * Un cosmétique ne donne jamais de permission, de rôle Discord ni d'expérience.
 */
const OWN = ['profile.view'] as const;
const read = { name: 'identity-read', limit: 120, windowMs: 60_000 } as const;
const write = { name: 'identity-write', limit: 40, windowMs: 60_000 } as const;
const adminRead = { name: 'identity-admin-read', limit: 60, windowMs: 60_000 } as const;
const adminWrite = { name: 'identity-admin-write', limit: 30, windowMs: 60_000 } as const;
const COSMETIC_ID = /^[a-z]{3,12}:[a-z0-9][a-z0-9-]{0,60}$/u;
const KEY = /^[a-z0-9][a-z0-9._:-]{0,60}$/u;

const viewerOf = (c: AuthContext): pg.Viewer => ({ userId: c.user.id, canFinance: c.permissions.has('contributions.view') });

function failure(e: unknown): Response {
  if (e instanceof pg.ProgressionError) return apiError(e.status, e.code, e.message);
  throw e;
}
async function run<T>(f: () => Promise<T>): Promise<Response> {
  try {
    return jsonResponse(await f());
  } catch (e) {
    return failure(e);
  }
}

export async function handleIdentityGet(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: OWN, consider: ['contributions.view'], userLimit: read });
  if (!g.ok) return g.response;
  return run(async () => (await idy.getCollection(deps.prisma, viewerOf(g.ctx), deps.now())) ?? { enabled: false });
}

const saveSchema = z
  .object({
    expectedVersion: z.number().int().min(0).max(1_000_000),
    banner: z.string().regex(COSMETIC_ID).nullable().optional(),
    frame: z.string().regex(COSMETIC_ID).nullable().optional(),
    accent: z.string().regex(COSMETIC_ID).nullable().optional(),
    title: z.string().regex(KEY).nullable().optional(),
    showcase: z.array(z.string().regex(KEY)).max(6).optional(),
    bio: z.string().max(400).optional(),
    prefs: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();
export async function handleIdentitySave(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: OWN, consider: ['contributions.view'], mutate: true, userLimit: write });
  if (!g.ok) return g.response;
  const body = await readJson(req, saveSchema, 8192);
  if (!body.ok) return body.response;
  return run(() => idy.saveIdentity(deps.prisma, viewerOf(g.ctx), body.data, deps.now()));
}

const resetSchema = z.object({ expectedVersion: z.number().int().min(0).max(1_000_000) }).strict();
export async function handleIdentityReset(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: OWN, consider: ['contributions.view'], mutate: true, userLimit: write });
  if (!g.ok) return g.response;
  const body = await readJson(req, resetSchema, 256);
  if (!body.ok) return body.response;
  return run(() => idy.resetAppearance(deps.prisma, viewerOf(g.ctx), body.data.expectedVersion, deps.now()));
}

export async function handleIdentityPrefsGet(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: OWN, userLimit: read });
  if (!g.ok) return g.response;
  return run(() => idy.getPrefs(deps.prisma, g.ctx.user.id));
}
const prefsSchema = z
  .object({
    shortcuts: z.array(z.string().max(80)).max(12).optional(),
    universes: z.array(z.string().max(20)).max(4).optional(),
    density: z.enum(idy.DENSITIES).optional(),
    reduceMotion: z.boolean().nullable().optional(),
  })
  .strict();
export async function handleIdentityPrefsSave(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: OWN, mutate: true, userLimit: write });
  if (!g.ok) return g.response;
  const body = await readJson(req, prefsSchema, 4096);
  if (!body.ok) return body.response;
  return run(() => idy.savePrefs(deps.prisma, g.ctx.user.id, body.data));
}

// ------------------------------------------------------------------------------------------------------ administration
const KNOWN_ICONS = new Set<string>((manifest as { available: string[] }).available);
export async function handleAdminIdentity(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['settings.view'],
    consider: ['contributions.view', 'settings.manage'],
    userLimit: adminRead,
  });
  if (!g.ok) return g.response;
  const access = { canFinance: g.ctx.permissions.has('contributions.view'), canManage: g.ctx.permissions.has('settings.manage') };
  return run(() => idy.getAdminOverview(deps.prisma, KNOWN_ICONS, access));
}
const disableSchema = z.object({ disabled: z.boolean() }).strict();
export async function handleAdminIdentityCosmetic(deps: Deps, req: Request, cosmeticId: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: ['settings.manage'], mutate: true, fresh: true, userLimit: adminWrite });
  if (!g.ok) return g.response;
  if (!COSMETIC_ID.test(cosmeticId)) return apiError(404, 'introuvable', 'Cosmétique inconnu.');
  const body = await readJson(req, disableSchema, 256);
  if (!body.ok) return body.response;
  return run(async () => {
    await idy.setCosmeticDisabled(deps.prisma, { discordId: g.ctx.user.discordId }, cosmeticId, body.data.disabled);
    return { ok: true };
  });
}
