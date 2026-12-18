import type { Db, Prisma } from '@robrun/db';
import { writeAudit } from '../audit';
import { isSafeAssetPath, isImageDisplayable, type ImageStatus } from './policy';
import { toAssetDraft, type RawCatalogItem } from './inventory';

export class AssetError extends Error {
  constructor(
    readonly code: 'not_found' | 'bad_request' | 'rights_required',
    message: string,
  ) {
    super(message);
  }
}

export interface SyncResult {
  created: number;
  updated: number;
  unchanged: number;
  /** Objets connus mais absents de la source : signalés « source indisponible », jamais supprimés ni masqués automatiquement. */
  missingFromSource: number;
}

/**
 * Synchronisation CONTRÔLÉE avec la source : ajoute les nouveaux objets (sans image, statut MISSING), met à jour les métadonnées techniques non verrouillées,
 * signale les objets disparus. Ne touche JAMAIS à une image, une licence, un statut de validation, un nom français ni un champ verrouillé.
 */
export async function syncAssetCatalog(
  db: Db,
  items: RawCatalogItem[],
  opts: { now?: Date; gameVersion?: string | null } = {},
): Promise<SyncResult> {
  const now = opts.now ?? new Date();
  const existing = await db.gameAsset.findMany({
    select: {
      id: true,
      slug: true,
      lockedFields: true,
      nameEn: true,
      category: true,
      itemType: true,
      tier: true,
      externalId: true,
      variantFamily: true,
      variantRank: true,
      availability: true,
    },
  });
  const bySlug = new Map(existing.map((e) => [e.slug, e]));
  const seen = new Set<string>();
  const res: SyncResult = { created: 0, updated: 0, unchanged: 0, missingFromSource: 0 };
  for (const item of items) {
    const d = toAssetDraft(item);
    seen.add(d.slug);
    const cur = bySlug.get(d.slug);
    if (!cur) {
      await db.gameAsset.create({ data: { ...d, source: 'metaforge', gameVersion: opts.gameVersion ?? null } });
      res.created += 1;
      continue;
    }
    const locked = new Set(cur.lockedFields);
    const patch: Prisma.GameAssetUpdateInput = {};
    for (const k of ['nameEn', 'category', 'itemType', 'tier', 'externalId', 'variantFamily', 'variantRank'] as const) {
      if (!locked.has(k) && cur[k] !== d[k]) (patch as Record<string, unknown>)[k] = d[k];
    }
    if (cur.availability === 'SOURCE_UNAVAILABLE') patch.availability = 'AVAILABLE';
    if (Object.keys(patch).length) {
      await db.gameAsset.update({ where: { id: cur.id }, data: patch });
      res.updated += 1;
    } else res.unchanged += 1;
  }
  const gone = existing.filter((e) => !seen.has(e.slug) && e.availability === 'AVAILABLE');
  if (gone.length) {
    await db.gameAsset.updateMany({ where: { id: { in: gone.map((g) => g.id) } }, data: { availability: 'SOURCE_UNAVAILABLE' } });
  }
  res.missingFromSource = existing.filter((e) => !seen.has(e.slug)).length;
  void now;
  return res;
}

export interface AssetStats {
  total: number;
  illustrated: number;
  missingImages: number;
  proposed: number;
  rejected: number;
  with3d: number;
  licenseUnverified: number;
  sourceUnavailable: number;
  obsolete: number;
  sharedIconIds: number;
  /** Images TROUVÉES (fichier présent, quel que soit le statut) : jamais confondu avec « intégrée et autorisée » (`illustrated`). */
  found: number;
  /** Images trouvées mais non affichables : en attente d'une autorisation ou d'une validation. */
  awaitingAuthorisation: number;
  /** Membres d'une famille de variantes (Mk1/Mk2/Mk3…) sans image intégrée. */
  missingVariants: number;
  variantsTotal: number;
  /** Provenance : nombre d'objets par source de l'inventaire, et d'images portant une source documentée. */
  bySource: { source: string; total: number }[];
  withSourceUrl: number;
  byCategory: { category: string; total: number; illustrated: number; found: number; missingVariants: number }[];
}

export async function assetStats(db: Db): Promise<AssetStats> {
  const rows = await db.gameAsset.findMany({
    select: {
      category: true,
      imageStatus: true,
      licenseStatus: true,
      imagePath: true,
      imageSha256: true,
      license: true,
      availability: true,
      model3dPath: true,
      externalId: true,
      source: true,
      sourceUrl: true,
      variantFamily: true,
    },
  });
  const cat = new Map<string, { total: number; illustrated: number; found: number; missingVariants: number }>();
  const src = new Map<string, number>();
  const icons = new Map<string, number>();
  const s: AssetStats = {
    total: rows.length,
    illustrated: 0,
    missingImages: 0,
    proposed: 0,
    rejected: 0,
    with3d: 0,
    licenseUnverified: 0,
    sourceUnavailable: 0,
    obsolete: 0,
    sharedIconIds: 0,
    found: 0,
    awaitingAuthorisation: 0,
    missingVariants: 0,
    variantsTotal: 0,
    bySource: [],
    withSourceUrl: 0,
    byCategory: [],
  };
  for (const r of rows) {
    const shown = isImageDisplayable(r);
    const c = cat.get(r.category) ?? { total: 0, illustrated: 0, found: 0, missingVariants: 0 };
    c.total += 1;
    const found = !!r.imagePath && r.imageStatus !== 'MISSING';
    if (found) {
      s.found += 1;
      c.found += 1;
      if (!shown) s.awaitingAuthorisation += 1;
    }
    if (r.variantFamily) {
      s.variantsTotal += 1;
      if (!shown) {
        s.missingVariants += 1;
        c.missingVariants += 1;
      }
    }
    src.set(r.source, (src.get(r.source) ?? 0) + 1);
    if (r.sourceUrl) s.withSourceUrl += 1;
    if (shown) {
      s.illustrated += 1;
      c.illustrated += 1;
    } else if (r.imageStatus === 'MISSING') s.missingImages += 1;
    cat.set(r.category, c);
    if (r.imageStatus === 'PROPOSED') s.proposed += 1;
    if (r.imageStatus === 'REJECTED') s.rejected += 1;
    if (r.model3dPath) s.with3d += 1;
    if (r.licenseStatus === 'UNVERIFIED') s.licenseUnverified += 1;
    if (r.availability === 'SOURCE_UNAVAILABLE') s.sourceUnavailable += 1;
    if (r.availability === 'OBSOLETE') s.obsolete += 1;
    if (r.externalId) icons.set(r.externalId, (icons.get(r.externalId) ?? 0) + 1);
  }
  s.bySource = [...src].map(([source, total]) => ({ source, total })).sort((a, b) => b.total - a.total);
  s.sharedIconIds = [...icons.values()].filter((n) => n > 1).length;
  s.byCategory = [...cat].map(([category, v]) => ({ category, ...v })).sort((a, b) => b.total - a.total);
  return s;
}

export interface AssetFilter {
  q?: string;
  category?: string;
  imageStatus?: ImageStatus;
  page?: number;
  pageSize?: number;
}

export async function listAssets(db: Db, f: AssetFilter) {
  const pageSize = Math.min(Math.max(f.pageSize ?? 50, 1), 100);
  const page = Math.max(f.page ?? 1, 1);
  const where: Prisma.GameAssetWhereInput = {
    ...(f.category ? { category: f.category } : {}),
    ...(f.imageStatus ? { imageStatus: f.imageStatus } : {}),
    ...(f.q ? { OR: [{ nameEn: { contains: f.q, mode: 'insensitive' } }, { slug: { contains: f.q.toLowerCase() } }] } : {}),
  };
  const [total, items] = await Promise.all([
    db.gameAsset.count({ where }),
    db.gameAsset.findMany({
      where,
      orderBy: [{ category: 'asc' }, { nameEn: 'asc' }, { slug: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  return { total, page, pageSize, items };
}

export interface Actor {
  discordId: string;
  name?: string | null;
}

/** Propose une image (fichier local déjà placé dans `public/game-assets`) : ne l'affiche pas, la valide encore moins. */
export async function proposeImage(
  db: Db,
  slug: string,
  input: { imagePath: string; imageSha256: string; sourceUrl?: string | null; actor: Actor },
) {
  if (!isSafeAssetPath(input.imagePath) || !/^[a-f0-9]{64}$/.test(input.imageSha256))
    throw new AssetError('bad_request', 'Chemin ou empreinte invalide.');
  const a = await db.gameAsset.findUnique({ where: { slug } });
  if (!a) throw new AssetError('not_found', 'Objet inconnu.');
  const updated = await db.gameAsset.update({
    where: { id: a.id },
    data: {
      imagePath: input.imagePath,
      imageSha256: input.imageSha256,
      sourceUrl: input.sourceUrl ?? a.sourceUrl,
      imageStatus: 'PROPOSED',
      lockedFields: { set: [...new Set([...a.lockedFields, 'imagePath'])] },
    },
  });
  await writeAudit(db, {
    category: 'SYSTEM',
    action: 'asset.image_proposed',
    actorDiscordId: input.actor.discordId,
    actorName: input.actor.name,
    targetType: 'GameAsset',
    targetId: a.id,
  });
  return updated;
}

/** Valide une image : exige une licence vérifiée et décrite (la base le refuse aussi). */
export async function validateImage(db: Db, slug: string, input: { license: string; actor: Actor; now?: Date }) {
  const license = input.license.trim();
  if (license.length < 5 || license.length > 300)
    throw new AssetError('rights_required', 'Décrivez la licence ou l’autorisation obtenue (5 à 300 caractères).');
  const a = await db.gameAsset.findUnique({ where: { slug } });
  if (!a) throw new AssetError('not_found', 'Objet inconnu.');
  if (!a.imagePath || !a.imageSha256) throw new AssetError('bad_request', 'Aucune image proposée pour cet objet.');
  const updated = await db.gameAsset.update({
    where: { id: a.id },
    data: { imageStatus: 'VALIDATED', licenseStatus: 'VERIFIED', license, verifiedAt: input.now ?? new Date() },
  });
  await writeAudit(db, {
    category: 'SYSTEM',
    action: 'asset.image_validated',
    actorDiscordId: input.actor.discordId,
    actorName: input.actor.name,
    targetType: 'GameAsset',
    targetId: a.id,
  });
  return updated;
}

/** Retire l'affichage d'une image (rejet) sans effacer le fichier ni l'historique. */
export async function rejectImage(db: Db, slug: string, input: { reason: string; actor: Actor }) {
  const reason = input.reason.trim();
  if (reason.length < 3 || reason.length > 300) throw new AssetError('bad_request', 'Indiquez un motif (3 à 300 caractères).');
  const a = await db.gameAsset.findUnique({ where: { slug } });
  if (!a) throw new AssetError('not_found', 'Objet inconnu.');
  const updated = await db.gameAsset.update({
    where: { id: a.id },
    data: { imageStatus: 'REJECTED', licenseStatus: a.licenseStatus === 'VERIFIED' ? 'REFUSED' : a.licenseStatus, note: reason },
  });
  await writeAudit(db, {
    category: 'SYSTEM',
    action: 'asset.image_rejected',
    actorDiscordId: input.actor.discordId,
    actorName: input.actor.name,
    targetType: 'GameAsset',
    targetId: a.id,
  });
  return updated;
}

export interface AssetImageRef {
  slug: string;
  name: string;
  /** Chemin local validé, ou null : l'appelant affiche un emplacement neutre. */
  src: string | null;
}

/** Références d'images pour un ensemble d'identifiants (assistant, Discord, STRATEGY) : toujours issues du catalogue, jamais d'une URL fournie par l'appelant. */
export async function imageRefsFor(db: Db, slugs: string[]): Promise<Map<string, AssetImageRef>> {
  const uniq = [...new Set(slugs)].slice(0, 200);
  const rows = await db.gameAsset.findMany({
    where: { slug: { in: uniq } },
    select: {
      slug: true,
      nameEn: true,
      nameFr: true,
      imageStatus: true,
      licenseStatus: true,
      imagePath: true,
      imageSha256: true,
      license: true,
      availability: true,
    },
  });
  return new Map(rows.map((r) => [r.slug, { slug: r.slug, name: r.nameFr ?? r.nameEn, src: isImageDisplayable(r) ? r.imagePath : null }]));
}

/** Associations incertaines : objets qui partagent la même clé d'icône (à trancher par un humain, jamais automatiquement). */
export async function sharedIconGroups(db: Db): Promise<{ externalId: string; slugs: string[] }[]> {
  const rows = await db.gameAsset.findMany({
    where: { externalId: { not: null } },
    select: { slug: true, externalId: true },
    orderBy: { slug: 'asc' },
  });
  const m = new Map<string, string[]>();
  for (const r of rows) if (r.externalId) m.set(r.externalId, [...(m.get(r.externalId) ?? []), r.slug]);
  return [...m].filter(([, s]) => s.length > 1).map(([externalId, slugs]) => ({ externalId, slugs }));
}

/**
 * URL absolue de l'image validée d'un objet pour une vignette Discord, ou `null`. Construite seulement à partir du catalogue (jamais d'une URL fournie
 * par un utilisateur ou un modèle). Discord ne peut la charger que si le site sert ce chemin publiquement : tant que le site reste privé, la vignette
 * n'apparaît simplement pas.
 */
export async function assetThumbnailUrl(db: Db, slug: string | null | undefined, siteUrl: string | null): Promise<string | null> {
  if (!slug || !siteUrl?.startsWith('https://')) return null;
  const m = await imageRefsFor(db, [slug.toLowerCase()]);
  const src = m.get(slug.toLowerCase())?.src;
  return src ? `${siteUrl.replace(/\/$/, '')}${src}` : null;
}
