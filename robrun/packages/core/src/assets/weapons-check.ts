/**
 * Vérification des familles d'armes (phase 13.4.1) : fonction PURE, sans base ni réseau. Elle compare uniquement ce que la source fournit
 * (noms, variantes Mk, statistiques, identifiants) et SIGNALE les divergences ; elle n'invente jamais une donnée absente
 * (munition, accessoire, variante manquante : « non documenté »).
 */
export interface WeaponCheckRow {
  slug: string;
  name: string;
  type: string;
  tier: number;
  rarity: number;
  icon: string;
  size?: string | null;
  sell?: number | null;
  buy?: number | null;
  stats: [string, string][];
}

export interface WeaponVariant {
  slug: string;
  mk: number;
  icon: string;
  tier: number;
  expectedFile: string;
  stats: Record<string, number | null>;
}

export interface WeaponFamily {
  family: string;
  type: string;
  variants: WeaponVariant[];
  /** Variantes Mk présentes dans la source (jamais déduites). */
  mkPresent: number[];
  /** Rangs absents entre 1 et le plus haut présent (trou dans la série). */
  mkGaps: number[];
  /** Munition documentée par la source pour ce type, sinon null. */
  ammoSlug: string | null;
  issues: string[];
}

export interface WeaponReport {
  families: WeaponFamily[];
  totalWeapons: number;
  familyCount: number;
  shapes: Record<string, string[]>;
  issues: { family: string; kind: string; detail: string }[];
}

/** Munitions : seul le TYPE d'arme est un fait de la source (catégorie d'objet « …-ammo ») ; aucune table par arme n'est fournie. */
const AMMO_BY_TYPE: Record<string, string> = {
  'Assault Rifle': 'assault-rifle-ammo',
  SMG: 'smg-ammo',
  Pistol: 'pistol-ammo',
  Shotgun: 'shotgun-ammo',
};

const num = (v: string): number | null => {
  const m = /-?\d+(?:[.,]\d+)?/.exec(v.replace(/\s/g, ''));
  return m ? Number(m[0].replace(',', '.')) : null;
};

const iconFamily = (icon: string): string => icon.replace(/_m\d+$/, '');
const slugFamily = (slug: string): string => slug.replace(/-mk\d+$/, '').replace(/-/g, '');

export function analyseWeapons(rows: WeaponCheckRow[], ammoSlugs: string[] = Object.values(AMMO_BY_TYPE)): WeaponReport {
  const byFamily = new Map<string, WeaponCheckRow[]>();
  for (const r of rows) {
    const m = /^(.*?)\s+Mk(\d+)$/.exec(r.name);
    const key = m ? m[1]! : r.name;
    byFamily.set(key, [...(byFamily.get(key) ?? []), r]);
  }
  const issues: WeaponReport['issues'] = [];
  const families: WeaponFamily[] = [];
  const seenSlugs = new Set<string>();
  const seenIcons = new Map<string, string>();
  for (const [family, list] of [...byFamily.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const fi: string[] = [];
    const note = (kind: string, detail: string): void => {
      fi.push(`${kind} : ${detail}`);
      issues.push({ family, kind, detail });
    };
    const variants: WeaponVariant[] = list
      .map((r) => {
        const mk = Number(/Mk(\d+)$/.exec(r.name)?.[1] ?? 0);
        const stats: Record<string, number | null> = {};
        for (const [k, v] of r.stats) stats[k] = num(v);
        if (seenSlugs.has(r.slug)) note('identifiant dupliqué', r.slug);
        seenSlugs.add(r.slug);
        const prev = seenIcons.get(r.icon);
        if (prev) note('icône partagée', `${r.icon} (${prev} et ${r.slug})`);
        seenIcons.set(r.icon, r.slug);
        if (r.tier !== mk) note('rang ≠ Mk', `${r.slug} : tier ${r.tier}, Mk${mk}`);
        return { slug: r.slug, mk, icon: r.icon, tier: r.tier, expectedFile: `${r.icon}.webp`, stats };
      })
      .sort((a, b) => a.mk - b.mk);
    const mkPresent = variants.map((v) => v.mk);
    const max = Math.max(...mkPresent);
    const mkGaps = Array.from({ length: max }, (_, i) => i + 1).filter((n) => !mkPresent.includes(n));
    if (mkGaps.length) note('variante absente de la source', `Mk${mkGaps.join(', Mk')} (non inventée)`);
    if (new Set(list.map((r) => r.type)).size > 1) note('type incohérent', [...new Set(list.map((r) => r.type))].join(' / '));
    if (new Set(list.map((r) => r.rarity)).size > 1) note('rareté variable', list.map((r) => `${r.slug}=${r.rarity}`).join(', '));
    const keySets = new Set(variants.map((v) => Object.keys(v.stats).join('|')));
    if (keySets.size > 1) note('statistiques différentes entre variantes', 'jeux de champs non identiques');
    const icons = new Set(list.map((r) => iconFamily(r.icon)));
    if (icons.size > 1) note('familles d’icône différentes', [...icons].join(' / '));
    const sf = slugFamily(list[0]!.slug);
    if (iconFamily(list[0]!.icon) !== sf)
      note(
        'identifiant d’icône ≠ identifiant d’objet',
        `${list[0]!.slug} → ${list[0]!.icon} (association par identifiant d’icône, jamais par le nom)`,
      );
    for (const stat of ['Damage', 'Magazine', 'Full damage range']) {
      const vals = variants.map((v) => v.stats[stat]);
      if (vals.every((x) => x !== null) && vals.some((x, i) => i > 0 && x! < vals[i - 1]!))
        note('statistique en baisse avec le Mk', `${stat} : ${vals.join(' → ')}`);
    }
    const ammo = AMMO_BY_TYPE[list[0]!.type] ?? null;
    const ammoSlug = ammo && ammoSlugs.includes(ammo) ? ammo : null;
    if (!ammoSlug) note('munition non documentée', list[0]!.type);
    families.push({ family, type: list[0]!.type, variants, mkPresent, mkGaps, ammoSlug, issues: fi });
  }
  const shapes: Record<string, string[]> = {};
  for (const f of families) (shapes[f.mkPresent.map((n) => `Mk${n}`).join('-')] ??= []).push(f.family);
  return { families, totalWeapons: rows.length, familyCount: families.length, shapes, issues };
}
