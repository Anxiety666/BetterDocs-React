import type { Db } from '@robrun/db';

/**
 * Matériel des modules de l'ACADEMY (phase 13.4.1) : lie chaque module aux VRAIS identifiants du catalogue central (`GameAsset.slug`), jamais par
 * le nom. Les images viennent du catalogue central (`loadGameImages`) : aucune copie ici. Le quiz de reconnaissance visuelle est PRÉPARÉ et ne
 * s'active que lorsqu'au moins 4 objets du module ont une image validée (donc jamais avec les silhouettes de repli).
 */
export const ACADEMY_GEAR: Record<string, string[]> = {
  'mort-reddition-pertes': ['light-body-armor', 'medium-body-armor', 'afak', 'painkillers-1'],
  'alarmes-et-cameras': ['alarm-system-personal-alarm-1', 'alarm-system-location-alarm-1', 'alarm-system-clan-alarm-1', 'jammer'],
  'armes-et-combat': ['rc-5-56-mk1', 'cb45-mk1', 'harris-500-mk1', 'dp-9-mk1', 'assault-rifle-ammo', 'smg-ammo'],
  'fuir-et-survivre': ['afak', 'painkillers-1', 'injector-1', 'smoke-grenade', 'flash-grenade', 'longhorn-van'],
  'cargaison-et-contrebande': ['cargo-workbench', 'cargo-saw', 'cargo-sheet-1', 'contraband-workbench'],
  'cles-outils-troc': ['lockpick', 'master-key', 'bolt-cutter-bolt_cutter', 'glass-cutter', 'drill', 'safe-key-1', 'keycard-1'],
  'premiere-base': ['small-house', 'mesh-fence', 'small-safe', 'small-rack', 'workshop'],
  production: ['grow-room', 'chemical-laboratory', 'chemical-reactor-1', 'laboratory-scales'],
  'grands-braquages': [
    'drill',
    'bolt-cutter-super_bolt_cutter',
    'usb-hacking-tool-1',
    'plasma-cargo-cutter',
    'medium-body-armor',
    'rc-5-56-mk2',
  ],
  'defense-de-base': ['electronic-fuse-1', 'alarm-system-clan-alarm-1', 'large-safe', 'metal-fence', 'small-security-cabinet'],
  'depart-collectif': ['longhorn-van', 'trunk-bags', 'cargo-rack', 'afak'],
};

export const VISUAL_QUIZ_MIN_IMAGES = 4;

export interface GearCard {
  slug: string;
  name: string;
  category: string;
  itemType: string | null;
  /** Fiche publiée de l'encyclopédie (lien affiché seulement si elle existe). */
  hasEntry: boolean;
  /** Onglet STRATEGY adapté (armes, véhicules, équipement) ou null. */
  strategyTab: 'armes' | 'vehicules' | 'equipement' | null;
}

export const strategyTabOf = (category: string): GearCard['strategyTab'] =>
  category === 'weapons'
    ? 'armes'
    : category === 'vehicles'
      ? 'vehicules'
      : ['armor-bags', 'medicine', 'ammo-grenades', 'keys-tools'].includes(category)
        ? 'equipement'
        : null;

export async function moduleGear(db: Db, moduleSlug: string): Promise<GearCard[]> {
  const slugs = ACADEMY_GEAR[moduleSlug];
  if (!slugs?.length) return [];
  const [assets, entries] = await Promise.all([
    db.gameAsset.findMany({
      where: { slug: { in: slugs } },
      select: { slug: true, nameEn: true, nameFr: true, category: true, itemType: true },
    }),
    db.knowledgeEntry.findMany({ where: { slug: { in: slugs }, status: 'PUBLISHED' }, select: { slug: true } }),
  ]);
  const have = new Set(entries.map((e) => e.slug));
  const by = new Map(assets.map((a) => [a.slug, a]));
  return slugs.flatMap((s) => {
    const a = by.get(s);
    return a
      ? [
          {
            slug: s,
            name: a.nameFr ?? a.nameEn,
            category: a.category,
            itemType: a.itemType,
            hasEntry: have.has(s),
            strategyTab: strategyTabOf(a.category),
          },
        ]
      : [];
  });
}

export interface VisualQuestion {
  imageSlug: string;
  choices: { slug: string; name: string }[];
  answer: number;
}

/** Hachage déterministe (pas d'aléa : un quiz reproductible et testable). */
const h = (s: string): number => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

/**
 * Questions « Quel est cet objet ? ». `displayable` = slugs ayant une image VALIDÉE et affichable. Renvoie `[]` tant que moins de
 * `VISUAL_QUIZ_MIN_IMAGES` objets sont illustrés : le quiz reste préparé mais inactif. Les leurres sont de la même catégorie, choisis de façon déterministe.
 */
export function buildVisualQuiz(cards: GearCard[], pool: GearCard[], displayable: ReadonlySet<string>): VisualQuestion[] {
  const illustrated = cards.filter((c) => displayable.has(c.slug));
  if (illustrated.length < VISUAL_QUIZ_MIN_IMAGES) return [];
  return illustrated.map((c) => {
    const decoys = pool
      .filter((p) => p.slug !== c.slug && p.category === c.category)
      .sort((a, b) => h(c.slug + a.slug) - h(c.slug + b.slug))
      .slice(0, 3);
    const all = [c, ...decoys].sort((a, b) => h(c.slug + 'x' + a.slug) - h(c.slug + 'x' + b.slug));
    return {
      imageSlug: c.slug,
      choices: all.map((x) => ({ slug: x.slug, name: x.name })),
      answer: all.findIndex((x) => x.slug === c.slug),
    };
  });
}

/** Leurres possibles : objets du catalogue central des catégories données (noms seulement). */
export async function gearPool(db: Db, categories: string[]): Promise<GearCard[]> {
  const rows = await db.gameAsset.findMany({
    where: { category: { in: [...new Set(categories)] } },
    select: { slug: true, nameEn: true, nameFr: true, category: true, itemType: true },
    take: 400,
    orderBy: { slug: 'asc' },
  });
  return rows.map((a) => ({
    slug: a.slug,
    name: a.nameFr ?? a.nameEn,
    category: a.category,
    itemType: a.itemType,
    hasEntry: false,
    strategyTab: strategyTabOf(a.category),
  }));
}
