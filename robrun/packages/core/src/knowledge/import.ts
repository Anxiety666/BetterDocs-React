import { translateDescription } from './editorial/descriptions-fr';
import { z } from 'zod';
import type { PrismaClient } from '@robrun/db';
import { getIntel, type IntelDeps } from '../intel/cache';
import { TTL } from '../intel/constants';
import { getJson, type FetchLike } from '../intel/http';
import { ITEM_CATEGORY_LABELS_FR, RARITY_LABELS_FR, SOURCE_METAFORGE, type KnowledgeKind } from './constants';
import { applyCrossCheck } from './editorial/crosscheck';
import { writeEntry, type EntryInput, type WriteOutcome } from './service';

/**
 * Import des données structurées de MetaForge (objets, armes, braquages) dans l'encyclopédie.
 * - Endpoints publics documentés, via le client d'hôtes autorisés et le cache partagé de la phase 10 (quota, recul, dernière donnée valide).
 * - Chaque donnée est validée (zod, longueurs bornées) ; aucune coordonnée, prix ni statistique n'est inventé : absent = absent.
 * - Fiabilité : « À confirmer » par défaut (source unique) ; seul un recoupement avec une 2ᵉ source la fait passer en « Vérifié par plusieurs sources ».
 * - Les textes descriptifs de la source sont en anglais : conservés tels quels dans `data`, le résumé français est composé à partir des seules données chiffrées.
 */
const MF = 'https://metaforge.app/api/rob-run';
// eslint-disable-next-line no-control-regex -- nettoyage volontaire des caractères de contrôle et invisibles des textes de la source
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
const str = (max: number) =>
  z
    .string()
    .max(max * 4)
    .transform((s) => s.replace(CONTROL, ' ').trim().slice(0, max));
const num = z.number().finite().nullable().catch(null);
const slugS = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,100}$/);

const itemsRaw = z.object({
  categories: z.record(z.string().max(40), str(60)).catch({}),
  items: z
    .array(
      z.object({
        slug: slugS,
        name: str(100),
        category: z.string().max(40),
        type: str(60).catch(''),
        tier: num,
        rarity: num,
        note: str(160).nullable().catch(null),
        text: str(600).catch(''),
        size: str(20).nullable().catch(null),
        stack: num,
        sell: num,
        buy: num,
        stats: z
          .array(z.tuple([str(60), str(80)]))
          .max(40)
          .catch([]),
        shipment: z
          .object({ price: num, tier: str(10).nullable().catch(null), years: num })
          .nullable()
          .catch(null),
      }),
    )
    .max(3000),
});
const weaponsRaw = z.object({
  weapons: z
    .array(
      z.object({
        slug: slugS,
        damage: num,
        fullRange: num,
        head: num,
        cooldownMs: num,
        reloadMs: num,
        magazine: num,
        pellets: num,
        automatic: z.boolean().catch(false),
        aimMs: num,
        drawMs: num,
      }),
    )
    .max(500),
});
const heistsRaw = z.object({
  heists: z
    .array(
      z.object({
        slug: slugS,
        name: str(100),
        type: str(40).catch(''),
        description: str(600).catch(''),
        lat: num,
        lng: num,
        usb: num,
        potential: num,
        openSeconds: num,
        security: z.object({ cameras: num, alarms: num }).catch({ cameras: null, alarms: null }),
        gear: z
          .array(z.object({ slug: slugS, name: str(100), role: str(30).catch(''), why: str(300).catch(''), sell: num, buy: num }))
          .max(40)
          .catch([]),
        possible: z
          .array(z.object({ name: str(100).catch('') }).passthrough())
          .max(80)
          .catch([]),
        bestFind: z
          .object({ name: str(100), sell: num })
          .nullable()
          .catch(null),
        guaranteed: z.object({ value: z.tuple([z.number(), z.number()]).catch([0, 0]) }).catch({ value: [0, 0] }),
      }),
    )
    .max(300),
});
type ItemsRaw = z.infer<typeof itemsRaw>;
type WeaponsRaw = z.infer<typeof weaponsRaw>;
type HeistsRaw = z.infer<typeof heistsRaw>;

const call =
  <T>(path: string, schema: z.ZodType<T>, f?: FetchLike) =>
  async (): Promise<T> => {
    const parsed = schema.safeParse(await getJson(`${MF}/${path}`, f));
    if (!parsed.success) throw new Error('invalid');
    return parsed.data;
  };
/** Clés de cache propres à l'encyclopédie (schémas plus riches que ceux de la page Renseignements). */

/** Description d'un objet ou d'un braquage : traduction française (quand elle existe) puis texte d'origine conservé. */
function descriptionLines(text: string | null | undefined): string[] {
  if (!text) return [];
  const fr = translateDescription(text);
  return [...(fr ? ['', '## Description (traduction française ROB RUN)', fr] : []), '', '## Description d’origine (en anglais)', text];
}

export const loadKnowledgeSources = async (deps: IntelDeps, f?: FetchLike) => ({
  items: await getIntel<ItemsRaw>(deps, {
    cacheKey: 'wiki:mf:items',
    provider: 'metaforge',
    ttlMs: TTL.catalog,
    fetch: call('items', itemsRaw, f),
  }),
  weapons: await getIntel<WeaponsRaw>(deps, {
    cacheKey: 'wiki:mf:weapons',
    provider: 'metaforge',
    ttlMs: TTL.catalog,
    fetch: call('weapons', weaponsRaw, f),
  }),
  heists: await getIntel<HeistsRaw>(deps, {
    cacheKey: 'wiki:mf:heists',
    provider: 'metaforge',
    ttlMs: TTL.catalog,
    fetch: call('heists', heistsRaw, f),
  }),
});

/** Libellés français de TYPES de la source (traduction d'un mot, jamais d'un nom propre d'objet). */
const TYPE_FR: Record<string, string> = {
  'Assault Rifle': 'Fusil d’assaut',
  SMG: 'Pistolet-mitrailleur',
  Shotgun: 'Fusil à pompe',
  Pistol: 'Pistolet',
  Bag: 'Sac',
  Armor: 'Protection corporelle',
  Medicine: 'Médicament',
  Ammo: 'Munitions',
  Grenade: 'Grenade',
  Electronics: 'Électronique',
  Jewellery: 'Bijouterie',
  'Alcohol & Tobacco': 'Alcool et tabac',
  Goods: 'Marchandises',
  Collectible: 'Objet de collection',
  'Medical Goods': 'Matériel médical',
  Cash: 'Argent liquide',
  Gear: 'Équipement',
  'Car Parts': 'Pièces automobiles',
  'Casino Chip': 'Jeton de casino',
  Key: 'Clé',
  Tool: 'Outil',
  'Cargo Sheet': 'Feuille de cargaison',
  Evidence: 'Preuve',
  Drugs: 'Drogue',
  Car: 'Voiture',
  Helicopter: 'Hélicoptère',
  Structure: 'Structure',
  Furniture: 'Mobilier',
  'Workbench Upgrade': 'Amélioration d’établi',
  'Security & Raids': 'Sécurité et raids',
  'Car Upgrade': 'Amélioration de véhicule',
};
const HEIST_TYPE_FR: Record<string, string> = {
  hotel: 'Hôtel',
  mini_market: 'Supérette',
  jewellery_store: 'Bijouterie',
  cafe: 'Café',
  equipment_store: 'Magasin d’équipement',
  electronics_store: 'Magasin d’électronique',
  pharmacy: 'Pharmacie',
  gun_shop: 'Armurerie',
  house: 'Maison',
  mansion: 'Manoir',
  bank: 'Banque',
  police: 'Commissariat',
  strip_club: 'Club',
  drug_house: 'Planque de drogue',
  gas_station: 'Station-service',
  gallery: 'Galerie d’art',
};
const money = (n: number | null) => (n === null ? null : n.toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' '));
const fr = (t: string, map: Record<string, string>) => map[t] ?? t;

function kindOf(i: ItemsRaw['items'][number]): KnowledgeKind {
  if (i.category === 'weapons') return 'WEAPON';
  if (i.category === 'keys-tools' && i.type === 'Key') return 'KEY';
  if (i.category === 'armor-bags') return 'ARMOR';
  if (i.category === 'vehicles') return 'VEHICLE';
  return 'ITEM';
}

export function mapItem(i: ItemsRaw['items'][number], weapon: WeaponsRaw['weapons'][number] | undefined, at: Date): EntryInput {
  const kind = kindOf(i);
  const catFr = ITEM_CATEGORY_LABELS_FR[i.category] ?? i.category;
  const rarity = i.rarity !== null ? (RARITY_LABELS_FR[Math.min(Math.max(i.rarity - 1, 0), 5)] ?? null) : null;
  const facts = [
    fr(i.type, TYPE_FR) || catFr,
    rarity ? `rareté ${rarity.toLowerCase()}` : null,
    i.buy !== null ? `achat ${money(i.buy)}` : null,
    i.sell !== null ? `revente ${money(i.sell)}` : null,
    i.note ? `lieu : ${i.note}` : null,
  ].filter(Boolean);
  const bodyLines = [
    '## Caractéristiques (source MetaForge, libellés d’origine)',
    ...i.stats.map(([k, v]) => `- ${k} : ${v}`),
    ...(i.shipment?.price ? [`- Via livraison (shipment) niveau ${i.shipment.tier ?? '?'} : ${money(i.shipment.price)}`] : []),
    ...descriptionLines(i.text),
  ];
  return {
    slug: i.slug.toLowerCase(),
    kind,
    category: i.category,
    nameEn: i.name,
    summary: `${facts.join(' · ')}.`.slice(0, 600),
    body: i.stats.length || i.text ? bodyLines.join('\n') : null,
    data: {
      type: i.type,
      typeFr: fr(i.type, TYPE_FR),
      tier: i.tier,
      rarity: i.rarity,
      rarityLabel: rarity,
      size: i.size,
      stack: i.stack,
      buy: i.buy,
      sell: i.sell,
      note: i.note,
      ...(i.shipment
        ? { shipment: { price: i.shipment.price ?? null, tier: i.shipment.tier ?? null, years: i.shipment.years ?? null } }
        : {}),
      ...(weapon
        ? {
            weapon: {
              damage: weapon.damage,
              range: weapon.fullRange,
              headMultiplier: weapon.head,
              cooldownMs: weapon.cooldownMs,
              reloadMs: weapon.reloadMs,
              magazine: weapon.magazine,
              pellets: weapon.pellets,
              automatic: weapon.automatic,
            },
          }
        : {}),
    },
    difficulty: null,
    reliability: 'TO_CONFIRM',
    verifiedAt: at,
    tags: [catFr, fr(i.type, TYPE_FR)].filter(Boolean),
    synonyms: [],
    sources: [
      {
        ...SOURCE_METAFORGE,
        title: `Base d’objets MetaForge — ${i.name}`,
        url: 'https://metaforge.app/rob-run/database',
        retrievedAt: at,
      },
    ],
  };
}

export function mapHeist(h: HeistsRaw['heists'][number], itemSlugs: Set<string>, at: Date): EntryInput {
  const typeFr = fr(h.type, HEIST_TYPE_FR);
  const [vmin, vmax] = h.guaranteed.value;
  const facts = [
    typeFr,
    h.potential !== null ? `butin potentiel jusqu’à ${money(h.potential)}` : null,
    h.openSeconds !== null ? `ouverture ≈ ${h.openSeconds} s` : null,
    `${h.security.cameras ?? 0} caméra(s), ${h.security.alarms ?? 0} alarme(s)`,
  ].filter(Boolean);
  const body = [
    '## Matériel et clés listés par la source',
    ...(h.gear.length
      ? h.gear.map(
          (g) =>
            `- ${g.name} (${g.role || 'équipement'})${g.buy !== null ? ` — achat ${money(g.buy)}` : ''}${g.sell !== null ? `, revente ${money(g.sell)}` : ''}`,
        )
      : ['- Aucun matériel listé.']),
    '',
    '## Butin',
    ...(vmax > 0 ? [`- Valeur garantie : de ${money(vmin)} à ${money(vmax)}.`] : []),
    ...(h.bestFind
      ? [`- Meilleure trouvaille listée : ${h.bestFind.name}${h.bestFind.sell !== null ? ` (revente ${money(h.bestFind.sell)})` : ''}.`]
      : []),
    ...(h.possible.length
      ? [
          `- Butin possible : ${h.possible
            .map((p) => p.name)
            .filter(Boolean)
            .slice(0, 40)
            .join(', ')}.`,
        ]
      : []),
    ...descriptionLines(h.description),
  ].join('\n');
  return {
    slug: `braquage-${h.slug.toLowerCase()}`,
    kind: 'HEIST',
    category: 'heist',
    nameEn: h.name,
    summary: `${facts.join(' · ')}.`.slice(0, 600),
    body,
    data: {
      heistType: h.type,
      heistTypeFr: typeFr,
      potential: h.potential,
      openSeconds: h.openSeconds,
      usb: h.usb,
      cameras: h.security.cameras,
      alarms: h.security.alarms,
      mapX: h.lng,
      mapY: h.lat,
      mapNote: 'Coordonnées dans le repère de la carte MetaForge (unité propre à la source).',
      gear: h.gear.map((g) => ({ slug: g.slug, name: g.name, role: g.role, why: g.why, buy: g.buy, sell: g.sell })),
      possible: h.possible.map((p) => p.name).filter(Boolean),
    },
    reliability: 'TO_CONFIRM',
    verifiedAt: at,
    tags: [typeFr],
    sources: [
      { ...SOURCE_METAFORGE, title: `Braquages MetaForge — ${h.name}`, url: 'https://metaforge.app/rob-run/heists', retrievedAt: at },
    ],
    relations: h.gear
      .filter((g) => itemSlugs.has(g.slug.toLowerCase()))
      .map((g) => ({ toSlug: g.slug.toLowerCase(), type: g.role === 'key' ? ('REQUIRES' as const) : ('RELATED' as const) })),
  };
}

export interface ImportResult {
  status: 'OK' | 'FAILED';
  errorCode?: string;
  created: number;
  updated: number;
  unchanged: number;
  protected: number;
  byKind: Record<string, number>;
}

/** Construit les fiches à partir des données MetaForge (cache partagé, quotas du fournisseur) : sert à l'import ET à la veille ZOBIUM LIVE. */
export async function buildMetaForgeInputs(deps: IntelDeps, f?: FetchLike): Promise<{ inputs: EntryInput[]; at: Date }> {
  const src = await loadKnowledgeSources(deps, f);
  if (!src.items.data || !src.weapons.data || !src.heists.data) throw new Error('unavailable');
  const at = src.items.fetchedAt ?? deps.now();
  const weaponBySlug = new Map(src.weapons.data.weapons.map((w) => [w.slug.toLowerCase(), w]));
  const itemSlugs = new Set(src.items.data.items.map((i) => i.slug.toLowerCase()));
  const inputs: EntryInput[] = [
    ...src.items.data.items.map((i) => applyCrossCheck(mapItem(i, weaponBySlug.get(i.slug.toLowerCase()), at))),
    ...src.heists.data.heists.map((h) => mapHeist(h, itemSlugs, at)),
  ];
  return { inputs, at };
}

/** Importe (ou met à jour) objets, clés, armes, protections, véhicules et braquages. Les fiches importées sont publiées ; les corrections manuelles sont préservées. */
export async function importMetaForge(deps: IntelDeps, f?: FetchLike): Promise<ImportResult> {
  const prisma: PrismaClient = deps.prisma;
  const startedAt = deps.now();
  const run = await prisma.knowledgeImportRun.create({ data: { source: 'metaforge', startedAt, status: 'RUNNING' } });
  const res: ImportResult = { status: 'OK', created: 0, updated: 0, unchanged: 0, protected: 0, byKind: {} };
  try {
    const { inputs } = await buildMetaForgeInputs(deps, f);
    // Deux passes : les fiches d'abord, puis les relations (la cible doit exister).
    const withRel = inputs.map((i) => ({ ...i, relations: undefined, _rel: i.relations }));
    const count = (o: WriteOutcome) => {
      if (o === 'created') res.created++;
      else if (o === 'updated') res.updated++;
      else if (o === 'protected') res.protected++;
      else res.unchanged++;
    };
    for (const { _rel, ...i } of withRel) {
      void _rel;
      const r = await writeEntry(prisma, { ...i, status: 'PUBLISHED' }, 'IMPORT', undefined, deps.now());
      count(r.outcome);
      res.byKind[i.kind] = (res.byKind[i.kind] ?? 0) + 1;
    }
    for (const i of inputs) {
      if (!i.relations?.length) continue;
      const from = await prisma.knowledgeEntry.findUnique({ where: { slug: i.slug }, select: { id: true } });
      if (!from) continue;
      const targets = await prisma.knowledgeEntry.findMany({
        where: { slug: { in: i.relations.map((r) => r.toSlug) } },
        select: { id: true, slug: true },
      });
      const m = new Map(targets.map((t) => [t.slug, t.id]));
      await prisma.knowledgeRelation.deleteMany({ where: { fromId: from.id } });
      const rows = i.relations.flatMap((r) => (m.has(r.toSlug) ? [{ fromId: from.id, toId: m.get(r.toSlug)!, type: r.type }] : []));
      if (rows.length) await prisma.knowledgeRelation.createMany({ data: rows, skipDuplicates: true });
    }
  } catch (e) {
    res.status = 'FAILED';
    res.errorCode = e instanceof Error && /^[a-z_]{3,30}$/.test(e.message) ? e.message : 'import_error';
  }
  await prisma.knowledgeImportRun.update({
    where: { id: run.id },
    data: {
      finishedAt: deps.now(),
      status: res.status,
      created: res.created,
      updated: res.updated,
      unchanged: res.unchanged,
      protectedCount: res.protected,
      errorCode: res.errorCode ?? null,
    },
  });
  return res;
}
