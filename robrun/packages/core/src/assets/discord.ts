import type { Db } from '@robrun/db';
import { imageRefsFor } from './service';

/**
 * Éléments visuels des messages Discord (phase 13.4.1) : TOUT passe par le catalogue central (`GameAsset`). Une vignette n'existe que si l'image est
 * VALIDÉE (licence vérifiée, chemin local, empreinte) ET si le site est public en https ; un lien de fiche n'existe que si la fiche est PUBLIÉE.
 * Rien n'est jamais construit à partir d'un texte saisi par un utilisateur ou un modèle.
 */
export interface DiscordItem {
  ref: string;
  slug: string;
  name: string;
  /** Lien vers la fiche de l'encyclopédie, ou null (site non https ou fiche non publiée). */
  url: string | null;
  /** URL absolue de l'image validée, ou null (silhouette : jamais envoyée à Discord). */
  thumb: string | null;
}

const base = (siteUrl: string | null): string | null => (siteUrl?.startsWith('https://') ? siteUrl.replace(/\/$/, '') : null);

export const itemPageUrl = (siteUrl: string | null, slug: string): string | null => {
  const b = base(siteUrl);
  return b && /^[a-z0-9][a-z0-9._-]{0,120}$/.test(slug) ? `${b}/encyclopedie/${slug}` : null;
};

/** Lien markdown `[nom](url)` (nom neutralisé), ou simplement le nom neutralisé quand il n'y a pas de fiche à lier. */
export const itemLink = (name: string, url: string | null): string => {
  const safe = name
    .replace(/[\\*_~`|>[\]()#<]/g, (c) => `\\${c}`)
    .replace(/@/g, '@\u200b')
    .replace(/[\r\n]+/g, ' ');
  return url ? `[${safe}](${url})` : safe;
};

/** `refs` = slugs OU identifiants du catalogue (COMMAND CENTER). Résolution, images et fiches en trois requêtes au plus. */
export async function discordItems(db: Db, refs: string[], siteUrl: string | null): Promise<DiscordItem[]> {
  const uniq = [...new Set(refs.map((r) => r.trim()).filter(Boolean))].slice(0, 100);
  if (!uniq.length) return [];
  const assets = await db.gameAsset.findMany({
    where: { OR: [{ slug: { in: uniq.map((r) => r.toLowerCase()) } }, { id: { in: uniq } }] },
    select: { id: true, slug: true, nameEn: true, nameFr: true },
  });
  const slugs = assets.map((a) => a.slug);
  const [refsMap, entries] = await Promise.all([
    imageRefsFor(db, slugs),
    db.knowledgeEntry.findMany({ where: { slug: { in: slugs }, status: 'PUBLISHED' }, select: { slug: true } }),
  ]);
  const published = new Set(entries.map((e) => e.slug));
  const b = base(siteUrl);
  const byRef = new Map<string, (typeof assets)[number]>();
  for (const a of assets) {
    byRef.set(a.slug, a);
    byRef.set(a.id, a);
  }
  return uniq.flatMap((r) => {
    const a = byRef.get(r) ?? byRef.get(r.toLowerCase());
    if (!a) return [];
    const src = refsMap.get(a.slug)?.src ?? null;
    return [
      {
        ref: r,
        slug: a.slug,
        name: a.nameFr ?? a.nameEn,
        url: published.has(a.slug) ? itemPageUrl(siteUrl, a.slug) : null,
        thumb: src && b ? `${b}${src}` : null,
      },
    ];
  });
}

/** Première vignette disponible parmi des éléments déjà résolus (ordre conservé). */
export const firstThumb = (items: DiscordItem[]): string | null => items.find((i) => i.thumb)?.thumb ?? null;

export interface OperationGear {
  /** Lignes prêtes pour un embed : « 2 × [Nom](lien) · par membre ». */
  lines: string[];
  thumbnail: string | null;
  total: number;
}

/**
 * Matériel PLANIFIÉ d'une opération (liste du responsable, `OperationLoadoutItem`) : libellé, quantité, portée. Jamais l'équipement déclaré des membres,
 * ni un budget. Les objets reconnus passent par le catalogue central (lien de fiche, vignette validée).
 */
export async function operationGear(db: Db, eventId: string, siteUrl: string | null, max = 12): Promise<OperationGear> {
  const rows = await db.operationLoadoutItem.findMany({
    where: { eventId },
    orderBy: { position: 'asc' },
    take: max + 1,
    select: { assetId: true, label: true, quantity: true, perMember: true, alternative: true },
  });
  if (!rows.length) return { lines: [], thumbnail: null, total: 0 };
  const items = await discordItems(
    db,
    rows.map((r) => r.assetId),
    siteUrl,
  );
  const byRef = new Map(items.map((i) => [i.ref, i]));
  const lines = rows.slice(0, max).map((r) => {
    const it = byRef.get(r.assetId) ?? byRef.get(r.assetId.toLowerCase());
    const name = itemLink(it?.name ?? r.label, it?.url ?? null);
    return `${r.quantity} × ${name} · ${r.perMember ? 'par membre' : 'pour l’opération'}${r.alternative ? ` _(ou ${itemLink(r.alternative, null)})_` : ''}`;
  });
  return { lines, thumbnail: firstThumb(items), total: rows.length > max ? max + 1 : rows.length };
}
