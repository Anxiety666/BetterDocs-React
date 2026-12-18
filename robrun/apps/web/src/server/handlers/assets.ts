import 'server-only';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  AssetError,
  assetStats,
  fetchItems,
  fileSha256,
  isInside,
  isSafeAssetPath,
  listAssets,
  proposeImage,
  rejectBatch,
  rejectImage,
  sharedIconGroups,
  stagingRoot,
  syncAssetCatalog,
  validateBatch,
  validateImage,
  writeAudit,
} from '@robrun/core';
import { z } from 'zod';
import type { Deps } from '../deps';
import { apiError, guardApi, jsonResponse } from '../guard';
import { readJson } from './http';

/**
 * Catalogue central des ressources du jeu. Lecture : `wiki.edit`. Synchroniser, proposer, valider, rejeter : `wiki.manage` (aucune permission nouvelle).
 * Aucune route ne télécharge d'image : un fichier doit déjà être placé dans `public/game-assets` et sa licence décrite pour être validé.
 */
const EDIT = ['wiki.edit'] as const;
const MANAGE = ['wiki.manage'] as const;
const SLUG = /^[A-Za-z0-9][A-Za-z0-9._-]{0,100}$/u;
const read = { name: 'assets-read', limit: 120, windowMs: 60_000 } as const;
const write = { name: 'assets-write', limit: 30, windowMs: 60_000 } as const;

export async function handleAssetsDashboard(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: EDIT, userLimit: read });
  if (!g.ok) return g.response;
  const u = new URL(req.url);
  const status = u.searchParams.get('statut');
  const page = Number(u.searchParams.get('page') ?? '1');
  const [stats, list, shared] = await Promise.all([
    assetStats(deps.prisma),
    listAssets(deps.prisma, {
      q: (u.searchParams.get('q') ?? '').slice(0, 60) || undefined,
      category: (u.searchParams.get('categorie') ?? '').slice(0, 40) || undefined,
      imageStatus: status === 'MISSING' || status === 'PROPOSED' || status === 'VALIDATED' || status === 'REJECTED' ? status : undefined,
      page: Number.isFinite(page) ? page : 1,
      pageSize: 40,
    }),
    sharedIconGroups(deps.prisma),
  ]);
  return jsonResponse({
    stats,
    shared,
    total: list.total,
    page: list.page,
    pageSize: list.pageSize,
    canManage: g.ctx.permissions.has('wiki.manage'),
    items: list.items.map((a) => ({
      slug: a.slug,
      externalId: a.externalId,
      nameEn: a.nameEn,
      nameFr: a.nameFr,
      category: a.category,
      itemType: a.itemType,
      variantFamily: a.variantFamily,
      variantRank: a.variantRank,
      imageStatus: a.imageStatus,
      licenseStatus: a.licenseStatus,
      license: a.license,
      imagePath: a.imagePath,
      availability: a.availability,
      verifiedAt: a.verifiedAt,
    })),
  });
}

/** POST /api/admin/ressources — synchronisation contrôlée avec la source publique (jamais d'image, jamais de validation). */
export async function handleAssetsSync(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: MANAGE, mutate: true, userLimit: { name: 'assets-sync', limit: 4, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  let items;
  try {
    items = (await fetchItems(deps.intelFetch)).items;
  } catch {
    return apiError(503, 'source_indisponible', 'La source des données du jeu est indisponible : rien n’a été modifié.');
  }
  const r = await syncAssetCatalog(deps.prisma, items, { now: deps.now() });
  await writeAudit(deps.prisma, {
    category: 'SYSTEM',
    action: 'asset.catalog_synced',
    actorDiscordId: g.ctx.user.discordId,
    actorName: g.ctx.user.username,
    targetType: 'GameAsset',
    details: { created: r.created, updated: r.updated },
  });
  return jsonResponse(r);
}

const actionSchema = z.discriminatedUnion('action', [
  z
    .object({ action: z.literal('propose'), imagePath: z.string().max(200), sourceUrl: z.string().url().max(300).nullable().optional() })
    .strict(),
  z.object({ action: z.literal('validate'), license: z.string().min(5).max(300) }).strict(),
  z.object({ action: z.literal('reject'), reason: z.string().min(3).max(300) }).strict(),
]);

/** POST /api/admin/ressources/{slug} — proposer (fichier local déjà déposé), valider (licence décrite) ou rejeter. */
export async function handleAssetAction(deps: Deps, req: Request, slug: string): Promise<Response> {
  const g = await guardApi(deps, req, { required: MANAGE, mutate: true, userLimit: write });
  if (!g.ok) return g.response;
  if (!SLUG.test(slug)) return apiError(400, 'requete_invalide', 'Identifiant invalide.');
  const body = await readJson(req, actionSchema, 4096);
  if (!body.ok) return body.response;
  const actor = { discordId: g.ctx.user.discordId, name: g.ctx.user.username };
  try {
    const d = body.data;
    if (d.action === 'propose') {
      if (!isSafeAssetPath(d.imagePath))
        return apiError(422, 'chemin_invalide', 'Le chemin doit être /game-assets/… en .webp, .avif ou .png.');
      // Les fichiers non validés vivent dans le stockage PRIVÉ (hors de `public/`) ; `public/game-assets` n'est lu que pour les fichiers déjà publiés.
      const rel = d.imagePath.slice('/game-assets/'.length);
      const roots = [
        path.join(stagingRoot(process.env, path.resolve(process.cwd(), '../..')), 'manual'),
        path.resolve(process.cwd(), 'public/game-assets'),
      ];
      let bytes: Buffer | null = null;
      for (const r of roots) {
        const file = path.resolve(r, rel);
        if (!isInside(r, file)) return apiError(422, 'chemin_invalide', 'Chemin hors du dossier des ressources.');
        try {
          bytes = await readFile(file);
          break;
        } catch {
          /* essayer la racine suivante */
        }
      }
      if (!bytes)
        return apiError(
          422,
          'fichier_absent',
          'Aucun fichier à cet emplacement : déposez-le d’abord dans le stockage privé (storage/assets-staging/manual).',
        );
      if (bytes.length > 2_000_000) return apiError(422, 'fichier_trop_gros', 'Fichier trop volumineux (2 Mo maximum).');
      await proposeImage(deps.prisma, slug, {
        imagePath: d.imagePath,
        imageSha256: fileSha256(bytes),
        sourceUrl: d.sourceUrl ?? null,
        actor,
      });
    } else if (d.action === 'validate') await validateImage(deps.prisma, slug, { license: d.license, actor, now: deps.now() });
    else await rejectImage(deps.prisma, slug, { reason: d.reason, actor });
    return jsonResponse({ ok: true });
  } catch (e) {
    if (e instanceof AssetError)
      return apiError(e.code === 'not_found' ? 404 : e.code === 'rights_required' ? 422 : 400, e.code, e.message);
    throw e;
  }
}

const batchSchema = z.discriminatedUnion('action', [
  z
    .object({ action: z.literal('validate'), slugs: z.array(z.string().regex(SLUG)).min(1).max(200), license: z.string().min(5).max(300) })
    .strict(),
  z
    .object({ action: z.literal('reject'), slugs: z.array(z.string().regex(SLUG)).min(1).max(200), reason: z.string().min(3).max(300) })
    .strict(),
]);

/** POST /api/admin/ressources/lot — validation ou rejet GROUPÉ (jusqu'à 200 objets au statut « à valider », une licence décrite pour tout le lot). */
export async function handleAssetsBatch(deps: Deps, req: Request): Promise<Response> {
  const g = await guardApi(deps, req, { required: MANAGE, mutate: true, userLimit: { name: 'assets-batch', limit: 10, windowMs: 60_000 } });
  if (!g.ok) return g.response;
  const body = await readJson(req, batchSchema, 16_384);
  if (!body.ok) return body.response;
  const actor = { discordId: g.ctx.user.discordId, name: g.ctx.user.username };
  try {
    const d = body.data;
    const r =
      d.action === 'validate'
        ? await validateBatch(deps.prisma, d.slugs, { license: d.license, actor, now: deps.now() })
        : await rejectBatch(deps.prisma, d.slugs, { reason: d.reason, actor });
    return jsonResponse(r);
  } catch (e) {
    if (e instanceof AssetError) return apiError(e.code === 'rights_required' ? 422 : 400, e.code, e.message);
    throw e;
  }
}
