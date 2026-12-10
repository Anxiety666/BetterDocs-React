import type { EntryLite, RangePref } from './types';

/**
 * Calculs DÉTERMINISTES sur des fiches déjà lues (aucune base ici, aucune donnée inventée). Chaque résultat indique la formule utilisée :
 * l'assistant l'affiche comme hypothèse. Les valeurs « dégâts / portée » viennent de la base d'objets MetaForge ; elles ne tiennent
 * compte ni de la précision, ni du recul, ni des munitions.
 */
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const rec = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

export const titleOf = (e: Pick<EntryLite, 'nameEn' | 'nameFr'>): string => e.nameFr ?? e.nameEn;
export const money = (n: number): string => `${Math.round(n).toLocaleString('fr-FR').replace(/[  ]/g, ' ')} $`;

export interface WeaponRow {
  slug: string;
  name: string;
  /** Autres fiches strictement identiques (variantes Mk). */
  variants: string[];
  price: number;
  sell: number | null;
  shipment: number | null;
  damage: number;
  range: number | null;
  /** Dégâts par seconde en tir continu, sans rechargement. */
  dps: number;
  /** Dégâts par seconde rechargement compris (un chargeur complet + un rechargement). */
  sustained: number;
  magazine: number | null;
  automatic: boolean | null;
  /** Dégâts soutenus pour 1 000 $ dépensés. */
  valuePerK: number;
  reliability: string;
}

export function weaponRows(entries: EntryLite[]): WeaponRow[] {
  const rows: WeaponRow[] = [];
  for (const e of entries) {
    const d = e.data;
    const w = rec(d?.weapon);
    const price = num(d?.buy);
    if (!w || !price || price <= 0) continue;
    const damage = num(w.damage);
    const cd = num(w.cooldownMs);
    if (!damage || !cd || cd <= 0) continue;
    const pellets = num(w.pellets) ?? 1;
    const mag = num(w.magazine);
    const reload = num(w.reloadMs) ?? 0;
    const dps = (damage * pellets * 1000) / cd;
    const sustained = mag && mag > 0 ? (damage * pellets * mag * 1000) / (mag * cd + reload) : dps;
    const sh = rec(d?.shipment);
    rows.push({
      slug: e.slug,
      name: titleOf(e),
      variants: [],
      price,
      sell: num(d?.sell),
      shipment: sh ? num(sh.price) : null,
      damage: damage * pellets,
      range: num(w.range),
      dps,
      sustained,
      magazine: mag,
      automatic: typeof w.automatic === 'boolean' ? w.automatic : null,
      valuePerK: (sustained / price) * 1000,
      reliability: e.reliability,
    });
  }
  // Fusionne les variantes strictement identiques (Mk1/Mk2/Mk3 aux mêmes caractéristiques).
  const seen = new Map<string, WeaponRow>();
  for (const r of rows.sort((a, b) => a.slug.localeCompare(b.slug))) {
    const key = [r.price, r.damage, r.range, r.dps.toFixed(3), r.sustained.toFixed(3), r.magazine].join('|');
    const first = seen.get(key);
    if (first) first.variants.push(r.name);
    else seen.set(key, r);
  }
  return [...seen.values()];
}

export interface WeaponPicks {
  affordable: WeaponRow[];
  tooExpensive: number;
  bestDamage?: WeaponRow;
  bestValue?: WeaponRow;
  bestRange?: WeaponRow;
  table: WeaponRow[];
}

export function pickWeapons(rows: WeaponRow[], budget: number | undefined, range: RangePref | undefined, limit = 6): WeaponPicks {
  const affordable = budget === undefined ? rows : rows.filter((r) => r.price <= budget);
  const by = (f: (r: WeaponRow) => number) => [...affordable].sort((a, b) => f(b) - f(a) || a.price - b.price)[0];
  const withRange = affordable.filter((r) => r.range !== null);
  const bestRange = [...withRange].sort((a, b) => (b.range ?? 0) - (a.range ?? 0) || b.sustained - a.sustained)[0];
  const table =
    range === 'LONG'
      ? [...withRange].sort((a, b) => (b.range ?? 0) - (a.range ?? 0) || b.sustained - a.sustained).slice(0, limit)
      : range === 'SHORT'
        ? [...affordable].sort((a, b) => b.dps - a.dps || a.price - b.price).slice(0, limit)
        : [...affordable].sort((a, b) => b.sustained - a.sustained || a.price - b.price).slice(0, limit);
  return {
    affordable,
    tooExpensive: rows.length - affordable.length,
    bestDamage: by((r) => r.sustained),
    bestValue: by((r) => r.valuePerK),
    bestRange,
    table,
  };
}

export interface StatRow {
  slug: string;
  name: string;
  price: number | null;
  stats: Record<string, number>;
}
/** Lit les lignes « - Libellé : valeur » du corps d'une fiche importée (valeurs numériques uniquement). */
export function bodyStats(body: string | null): Record<string, number> {
  const out: Record<string, number> = {};
  for (const line of (body ?? '').split('\n')) {
    const m = /^- ([^:]{2,40}) : (-?\d[\d ]*(?:[.,]\d+)?)\s*$/u.exec(line.trim());
    if (!m?.[1] || !m[2]) continue;
    if (/livraison|shipment/i.test(m[1])) continue;
    const v = Number(m[2].replace(/ /g, '').replace(',', '.'));
    if (Number.isFinite(v)) out[m[1].trim()] = v;
  }
  return out;
}
export function statRows(entries: EntryLite[]): StatRow[] {
  return entries.map((e) => ({ slug: e.slug, name: titleOf(e), price: num(e.data?.buy), stats: bodyStats(e.body) }));
}

export interface HeistRow {
  slug: string;
  name: string;
  potential: number | null;
  gearCost: number;
  /** Éléments de matériel sans prix d'achat connu (clés trouvées en jeu, etc.). */
  gearUnpriced: number;
  net: number | null;
  cameras: number;
  alarms: number;
  openSeconds: number | null;
  reliability: string;
  /** Part par joueur si le nombre de joueurs est connu. */
  perPlayer: number | null;
}
export function heistRows(entries: EntryLite[], players?: number): HeistRow[] {
  const rows: HeistRow[] = [];
  for (const e of entries) {
    const d = e.data ?? {};
    const potential = num(d.potential);
    const gear = Array.isArray(d.gear) ? d.gear : [];
    let cost = 0;
    let unpriced = 0;
    for (const g of gear) {
      const r = rec(g);
      const b = r ? num(r.buy) : null;
      if (b !== null) cost += b;
      else unpriced += 1;
    }
    const net = potential !== null ? potential - cost : null;
    rows.push({
      slug: e.slug,
      name: titleOf(e),
      potential,
      gearCost: cost,
      gearUnpriced: unpriced,
      net,
      cameras: num(d.cameras) ?? 0,
      alarms: num(d.alarms) ?? 0,
      openSeconds: num(d.openSeconds),
      reliability: e.reliability,
      perPlayer: net !== null && players && players > 0 ? Math.floor(net / players) : null,
    });
  }
  return rows;
}
export function rankHeists(rows: HeistRow[], opts: { budget?: number; safest?: boolean }): HeistRow[] {
  const ok = opts.budget === undefined ? rows : rows.filter((r) => r.gearCost <= opts.budget!);
  const withPot = ok.filter((r) => r.net !== null);
  return opts.safest
    ? [...withPot].sort((a, b) => a.cameras + a.alarms - (b.cameras + b.alarms) || (b.net ?? 0) - (a.net ?? 0))
    : [...withPot].sort((a, b) => (b.net ?? 0) - (a.net ?? 0));
}

export interface Contradiction {
  slug: string;
  title: string;
  text: string;
}
/** Contradictions entre sources (recoupement MetaForge ↔ wiki) et fiches signalées obsolètes. */
export function findWarnings(entries: EntryLite[]): Contradiction[] {
  const out: Contradiction[] = [];
  for (const e of entries) {
    const cc = rec(e.data?.crossCheck);
    const mm = cc && Array.isArray(cc.mismatches) ? cc.mismatches : [];
    if (mm.length > 0)
      out.push({
        slug: e.slug,
        title: titleOf(e),
        text: `Les sources ne s’accordent pas sur ${mm.length} valeur(s) de « ${titleOf(e)} » : à vérifier en jeu.`,
      });
    if (e.outdatedNote) out.push({ slug: e.slug, title: titleOf(e), text: e.outdatedNote });
    else if (e.reliability === 'OUTDATED')
      out.push({ slug: e.slug, title: titleOf(e), text: `La fiche « ${titleOf(e)} » est signalée potentiellement obsolète.` });
  }
  return out;
}

const WEIGHT: Record<string, number> = { OFFICIAL: 1, MULTI_SOURCE: 0.9, COMMUNITY_TESTED: 0.7, TO_CONFIRM: 0.5, OUTDATED: 0.25 };
/** Poids de pertinence d'une fiche : fiabilité puis ancienneté de la dernière vérification. */
export function trustWeight(reliability: string, verifiedAt: Date | null, now: Date): number {
  let w = WEIGHT[reliability] ?? 0.5;
  if (verifiedAt) {
    const days = (now.getTime() - verifiedAt.getTime()) / 86_400_000;
    if (days > 365) w *= 0.8;
    else if (days > 180) w *= 0.9;
  } else w *= 0.9;
  return w;
}
export function confidenceOf(weights: number[]): 'HIGH' | 'MEDIUM' | 'LOW' {
  if (weights.length === 0) return 'LOW';
  const min = Math.min(...weights);
  const avg = weights.reduce((a, b) => a + b, 0) / weights.length;
  if (min >= 0.8 && avg >= 0.85) return 'HIGH';
  if (avg >= 0.45) return 'MEDIUM';
  return 'LOW';
}
