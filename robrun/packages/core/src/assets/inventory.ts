import { createHash } from 'node:crypto';

/** Objet tel que renvoyé par la source (API publique MetaForge, `/api/rob-run/items`) : seuls les champs utilisés ici. */
export interface RawCatalogItem {
  slug: string;
  name: string;
  category: string;
  type?: string | null;
  tier?: number | null;
  icon?: string | null;
}

export interface AssetDraft {
  slug: string;
  externalId: string | null;
  nameEn: string;
  category: string;
  itemType: string | null;
  tier: number | null;
  variantFamily: string | null;
  variantRank: number | null;
}

/** « RC 5.56 Mk2 » → famille « RC 5.56 », rang 2. Le rang n'est lu que dans le nom exact de l'objet, jamais déduit d'une ressemblance. */
export function parseVariant(name: string): { family: string | null; rank: number | null } {
  const m = /^(.*\S)\s+Mk(\d)$/.exec(name.trim());
  if (!m) return { family: null, rank: null };
  return { family: m[1] ?? null, rank: Number(m[2]) };
}

export function toAssetDraft(item: RawCatalogItem): AssetDraft {
  const v = parseVariant(item.name);
  return {
    slug: item.slug.toLowerCase(),
    externalId: item.icon ?? null,
    nameEn: item.name,
    category: item.category,
    itemType: item.type ?? null,
    tier: typeof item.tier === 'number' ? item.tier : null,
    variantFamily: v.family,
    variantRank: v.rank,
  };
}

export interface InventoryReport {
  total: number;
  byCategory: Record<string, number>;
  withIconId: number;
  /** Clés d'icône partagées par plusieurs objets : l'association par identifiant serait ambiguë → à trancher par un humain. */
  sharedIconIds: { externalId: string; slugs: string[] }[];
  /** Objets de même nom, différents par identifiant : JAMAIS associés par le nom. */
  sameNameGroups: { name: string; slugs: string[] }[];
  variantFamilies: { family: string; category: string; ranks: number[] }[];
  /** Objets dont l'identifiant de source est en doublon (ne devrait jamais arriver). */
  duplicateSlugs: string[];
}

export function buildInventory(items: RawCatalogItem[]): InventoryReport {
  const byCategory: Record<string, number> = {};
  const icons = new Map<string, string[]>();
  const names = new Map<string, string[]>();
  const slugs = new Map<string, number>();
  const fams = new Map<string, { family: string; category: string; ranks: number[] }>();
  let withIconId = 0;
  for (const it of items) {
    byCategory[it.category] = (byCategory[it.category] ?? 0) + 1;
    slugs.set(it.slug, (slugs.get(it.slug) ?? 0) + 1);
    if (it.icon) {
      withIconId += 1;
      icons.set(it.icon, [...(icons.get(it.icon) ?? []), it.slug]);
    }
    const key = it.name.trim().toLowerCase();
    names.set(key, [...(names.get(key) ?? []), it.slug]);
    const v = parseVariant(it.name);
    if (v.family && v.rank !== null) {
      const k = `${it.category}|${v.family}`;
      const f = fams.get(k) ?? { family: v.family, category: it.category, ranks: [] };
      f.ranks.push(v.rank);
      fams.set(k, f);
    }
  }
  return {
    total: items.length,
    byCategory,
    withIconId,
    sharedIconIds: [...icons].filter(([, s]) => s.length > 1).map(([externalId, s]) => ({ externalId, slugs: s })),
    sameNameGroups: [...names].filter(([, s]) => s.length > 1).map(([name, s]) => ({ name, slugs: s })),
    variantFamilies: [...fams.values()].map((f) => ({ ...f, ranks: f.ranks.sort((a, b) => a - b) })),
    duplicateSlugs: [...slugs].filter(([, n]) => n > 1).map(([s]) => s),
  };
}

/** Empreinte SHA-256 d'un fichier (hex). */
export function fileSha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}
