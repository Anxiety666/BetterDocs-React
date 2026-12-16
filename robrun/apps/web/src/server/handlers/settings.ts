import 'server-only';
import { getSiteLogo, getSiteSettings, setSiteLogo, updateSiteSettings, validateSettingsPatch, type SettingsResult } from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';
import { rateLimit } from '../rate-limit';
import { clientIp, ipLimit } from '../security';
import { readJson, validationError } from './http';

const patchSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    displayName: z.string().max(200).optional(),
    primaryColor: z.string().max(16).optional(),
    welcomeMessage: z.string().max(4000).optional(),
    serverDescription: z.string().max(8000).optional(),
    platformName: z.string().max(200).optional(),
    botName: z.string().max(200).optional(),
    assistantName: z.string().max(200).optional(),
    tagline: z.string().max(400).optional(),
    footerText: z.string().max(400).optional(),
    secondaryColor: z.string().max(16).optional(),
    mascotName: z.string().max(200).optional(),
    communityUrl: z.string().max(600).optional(),
    helpUrl: z.string().max(600).optional(),
  })
  .strict();

/** Logo transmis en base64 (≈ +33 %) : 256 Ko d'image => 350 000 caractères au plus. */
const MAX_LOGO_BASE64 = 350_000;
const logoSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    data: z
      .string()
      .max(MAX_LOGO_BASE64)
      .regex(/^[A-Za-z0-9+/]+={0,2}$/)
      .nullable(),
  })
  .strict();

function respond(result: SettingsResult): Response {
  if (result.ok) return jsonResponse({ settings: result.settings });
  if (result.code === 'conflict') {
    return jsonResponse(
      {
        erreur: 'conflit_version',
        message: 'Les réglages ont été modifiés entre-temps. Rechargez-les avant de réessayer.',
        current: result.current,
      },
      409,
    );
  }
  return validationError([{ field: 'data', message: result.message }]);
}

/** GET /api/settings */
export async function handleGetSettings(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: ['settings.view'], userLimit: { name: 'settings', limit: 60, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  return jsonResponse({ settings: await getSiteSettings(deps.prisma), canManage: g.ctx.permissions.has('settings.manage') });
}

/** PATCH /api/settings — réglages d'AFFICHAGE uniquement (le schéma strict refuse tout autre champ ; aucun secret ici). */
export async function handleUpdateSettings(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['settings.manage'],
    mutate: true,
    userLimit: { name: 'settings-write', limit: 15, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, patchSchema, 16 * 1024);
  if (!body.ok) return body.response;
  const { expectedVersion, ...patch } = body.data;
  if (Object.keys(patch).length === 0) return apiError(400, 'requete_invalide', 'Aucune modification demandée.');
  const checked = validateSettingsPatch(patch);
  if (!checked.ok) return validationError(checked.issues);
  return respond(
    await updateSiteSettings(
      deps.prisma,
      { discordId: g.ctx.user.discordId, username: g.ctx.user.username, ip: g.ip },
      expectedVersion,
      checked.value,
    ),
  );
}

/** PUT /api/settings/logo — `data` : image en base64, ou `null` pour retirer le logo. */
export async function handleSetLogo(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, {
    required: ['settings.manage'],
    mutate: true,
    userLimit: { name: 'settings-logo', limit: 6, windowMs: 60_000 },
  });
  if (!g.ok) return g.response;
  const body = await readJson(req, logoSchema, MAX_LOGO_BASE64 + 1024);
  if (!body.ok) return body.response;
  const bytes = body.data.data === null ? null : new Uint8Array(Buffer.from(body.data.data, 'base64'));
  return respond(
    await setSiteLogo(
      deps.prisma,
      { discordId: g.ctx.user.discordId, username: g.ctx.user.username, ip: g.ip },
      body.data.expectedVersion,
      bytes,
    ),
  );
}

/** GET /api/site/logo — public (page de connexion) : image raster validée, jamais de SVG, servie avec des en-têtes restrictifs. */
export async function handleGetLogo(deps: Deps, req: Request): Promise<Response> {
  const ip = clientIp(req, deps.config);
  if (!(await rateLimit(deps, `logo:${ip}`, ipLimit(ip, 120), 60_000)).allowed) {
    return apiError(429, 'trop_de_requetes', 'Trop de requêtes. Réessayez plus tard.');
  }
  const logo = await getSiteLogo(deps.prisma);
  if (!logo) return apiError(404, 'logo_absent', 'Aucun logo.');
  const etag = `"logo-${logo.version}"`;
  const base = { etag, 'cache-control': 'public, max-age=0, must-revalidate' };
  if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers: base });
  return new Response(Buffer.from(logo.data), {
    status: 200,
    headers: {
      ...base,
      'content-type': logo.mime,
      'content-security-policy': "default-src 'none'; sandbox",
      'content-disposition': 'inline; filename="logo"',
    },
  });
}
