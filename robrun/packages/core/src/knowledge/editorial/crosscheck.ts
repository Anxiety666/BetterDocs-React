import type { EntryInput } from '../service';
import { resolveSource, type SourceId } from './sources';

/**
 * Recoupement de données chiffrées : valeurs lues dans une SECONDE source (le wiki de données, build 4055 du 27/11/2026, parfois RobRun Base)
 * et comparées à celles de MetaForge. Aucune valeur n'est déduite : chaque ligne a été relevée à la main dans la page indiquée.
 *  - toutes les valeurs d'une fiche concordent → « Vérifié par plusieurs sources » ;
 *  - au moins une diffère → la fiche reste « À confirmer » et la contradiction est enregistrée dans `data.crossCheck`.
 */
type Path = 'buy' | 'sell' | 'unlock' | 'years';
type Row = readonly [slug: string, path: Path, value: number];

const WIKI_CARS: Row[] = [
  ['longhorn-van', 'buy', 180000],
  ['fukurou-tensa', 'buy', 200000],
  ['longhorn-titan', 'buy', 900000],
  ['royal-e', 'buy', 1000000],
  ['royal-j', 'buy', 4000000],
  ['longhorn-wild', 'buy', 4500000],
  ['buletti-soltempra', 'buy', 10000000],
  ['romanov-r8', 'buy', 10000000],
  ['ecu', 'buy', 14000],
  ['ecu', 'unlock', 30000],
  ['improved-ecu', 'buy', 75000],
  ['improved-ecu', 'unlock', 160000],
  ['high-performance-ecu', 'buy', 330000],
  ['high-performance-ecu', 'unlock', 260000],
  ['intercooler', 'buy', 72000],
  ['intercooler', 'unlock', 120000],
  ['improved-intercooler', 'buy', 270000],
  ['improved-intercooler', 'unlock', 200000],
  ['turbo-kit', 'buy', 79500],
  ['turbo-kit', 'unlock', 110000],
  ['improved-turbo-kit', 'buy', 238000],
  ['improved-turbo-kit', 'unlock', 210000],
  ['steering-rack', 'buy', 68000],
  ['steering-rack', 'unlock', 100000],
  ['reinforced-steering-rack', 'buy', 270000],
  ['reinforced-steering-rack', 'unlock', 220000],
  ['racing-rotor', 'buy', 61500],
  ['racing-rotor', 'unlock', 100000],
  ['racing-rotor', 'years', 75],
  ['trunk-bags', 'buy', 1200],
  ['trunk-bags', 'unlock', 20000],
  ['large-trunk-bags', 'buy', 70500],
  ['large-trunk-bags', 'unlock', 130000],
  ['spacious-trunk-bags', 'buy', 270000],
  ['spacious-trunk-bags', 'unlock', 220000],
  ['cargo-rack', 'buy', 86500],
  ['cargo-rack', 'unlock', 150000],
  ['reinforced-cargo-rack', 'buy', 350000],
  ['reinforced-cargo-rack', 'unlock', 250000],
  ['police-radio-car-police-radio-1', 'buy', 300000],
  ['police-radio-car-police-radio-1', 'unlock', 200000],
  ['police-radio-car-police-radio-1', 'years', 275],
  ['police-radio-police-radio-1', 'buy', 10000],
  ['police-radio-police-radio-1', 'years', 60],
];
const WIKI_BASE: Row[] = [
  ['land-plot-title-1', 'buy', 100000],
  ['land-plot-title-1', 'unlock', 50000],
  ['land-plot-title-2', 'buy', 800000],
  ['land-plot-title-2', 'unlock', 200000],
  ['land-plot-title-3', 'buy', 2000000],
  ['land-plot-title-3', 'unlock', 1000000],
  ['settlement-title-1', 'buy', 200000],
  ['settlement-title-2', 'buy', 2000000],
  ['settlement-title-3', 'buy', 6000000],
  ['trailer', 'buy', 10000],
  ['small-house', 'buy', 600000],
  ['small-house', 'unlock', 200000],
  ['car-garage', 'buy', 25000],
  ['large-car-garage', 'buy', 70000],
  ['helipad', 'buy', 500000],
  ['helipad', 'unlock', 200000],
  ['cargo-workbench', 'buy', 15000],
  ['contraband-workbench', 'buy', 20000],
  ['contraband-workbench', 'unlock', 20000],
  ['grow-room', 'buy', 100000],
  ['grow-table', 'buy', 40000],
  ['fan', 'buy', 25000],
  ['water-pump', 'buy', 70000],
  ['uv-lamp', 'buy', 250000],
  ['chemical-laboratory', 'buy', 110000],
  ['chemical-reactor-1', 'buy', 40000],
  ['industrial-freezer-1', 'buy', 20000],
  ['electronic-fuse-1', 'buy', 20000],
  ['electronic-fuse-2', 'buy', 100000],
  ['electronic-fuse-3', 'buy', 250000],
  ['small-security-cabinet', 'years', 30],
  ['medium-security-cabinet', 'years', 140],
  ['large-security-cabinet', 'years', 500],
  ['decoder-1', 'sell', 1000],
  ['decoder-2', 'sell', 5000],
  ['decoder-3', 'sell', 40000],
  ['yacht-key', 'sell', 2000000],
];
const WIKI_GEAR: Row[] = [
  ['lockpick', 'buy', 99],
  ['mini-drill', 'buy', 18000],
  ['usb-hacking-tool-1', 'buy', 50000],
  ['usb-hacking-tool-1-full', 'sell', 200000],
  ['code-tablet-1', 'buy', 20000],
  ['code-tablet-1-full', 'sell', 75000],
  ['kl-545-mk1', 'buy', 6000],
  ['jp-7-mk1', 'buy', 29000],
  ['ap-scalar-mk1', 'buy', 115000],
  ['dp-9-mk1', 'buy', 300],
  ['tag-12k-mk1', 'buy', 110000],
  ['sr-reaper-mk1', 'buy', 120000],
  ['harris-500-mk1', 'buy', 3500],
  ['light-body-armor', 'buy', 4000],
  ['medium-body-armor', 'buy', 15000],
  ['assault-body-armor', 'buy', 70000],
  ['heavy-body-armor', 'buy', 140000],
  ['versatile-pouch-1', 'buy', 250],
  ['versatile-pouch-2', 'buy', 1200],
  ['versatile-pouch-3', 'buy', 2700],
  ['versatile-pouch-4', 'buy', 12000],
  ['sports-bag-2', 'buy', 5000],
  ['sports-bag-3', 'buy', 15000],
  ['sports-bag-4', 'buy', 40000],
  ['steel-plate-1', 'buy', 1000],
  ['steel-plate-2', 'buy', 5000],
];

const TABLE = new Map<string, { path: Path; value: number; source: SourceId }[]>();
for (const [rows, source] of [
  [WIKI_CARS, 'wikijp-guides'],
  [WIKI_BASE, 'wikijp-guides'],
  [WIKI_GEAR, 'wikijp-guides'],
] as const) {
  for (const [slug, path, value] of rows) TABLE.set(slug, [...(TABLE.get(slug) ?? []), { path, value, source }]);
}
export const CROSSCHECK_SLUGS = [...TABLE.keys()];

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
function actual(data: Record<string, unknown>, path: Path): number | null {
  if (path === 'buy' || path === 'sell') return num(data[path]);
  const sh = data.shipment;
  if (!sh || typeof sh !== 'object') return null;
  return num((sh as Record<string, unknown>)[path === 'unlock' ? 'price' : 'years']);
}

/** Pure et idempotente : appliquée à chaque import pour que le recoupement survive à une réimportation. */
export function applyCrossCheck(input: EntryInput): EntryInput {
  const checks = TABLE.get(input.slug);
  if (!checks || !input.data || typeof input.data !== 'object' || Array.isArray(input.data)) return input;
  const data = input.data as Record<string, unknown>;
  const results = checks.map((c) => ({ ...c, found: actual(data, c.path) }));
  const mismatches = results.filter((r) => r.found !== r.value);
  const crossCheck = {
    checkedAgainst: 'ROB RUN WIKI (build 4055, 27/11/2026)',
    values: results.map((r) => ({ field: r.path, metaforge: r.found, other: r.value })),
    mismatches: mismatches.map((r) => ({ field: r.path, metaforge: r.found, other: r.value })),
  };
  const sources = [...(input.sources ?? [])];
  if (!mismatches.length)
    sources.push(resolveSource(['wikijp-guides', 'Mêmes montants relevés dans le wiki de données : recoupement avec MetaForge réussi.']));
  return {
    ...input,
    data: { ...data, crossCheck },
    reliability: mismatches.length ? input.reliability : 'MULTI_SOURCE',
    sources,
    ...(mismatches.length
      ? { outdatedNote: 'Les deux sources diffèrent sur au moins une valeur (voir le détail du recoupement) : à vérifier en jeu.' }
      : {}),
  };
}
