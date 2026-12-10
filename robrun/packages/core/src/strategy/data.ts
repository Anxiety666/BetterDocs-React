import type { Db } from '@robrun/db';
import type { GearInfo, HeistInfo, StrategyData, VehicleInfo, WeaponInfo } from './types';

type Data = Record<string, unknown>;
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const rec = (v: unknown): Data | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Data) : null);

const GEAR_SLOT: Record<string, GearInfo['slot']> = { Armor: 'armor', Bag: 'bag', Medicine: 'heal', Tool: 'tool', Ammo: 'ammo' };

/**
 * Charge les données de ZOBIUM STRATEGY depuis les fiches PUBLIÉES de l'encyclopédie (lecture seule). Rien n'est ajouté : un champ absent
 * reste `null`. Utilisé par le site (page) et par le bot (commandes) : les calculs eux-mêmes sont dans `calculators.ts`.
 */
export async function loadStrategyData(db: Db): Promise<StrategyData> {
  const entries = await db.knowledgeEntry.findMany({
    where: { status: 'PUBLISHED', kind: { in: ['WEAPON', 'ARMOR', 'ITEM', 'VEHICLE', 'HEIST'] } },
    select: { id: true, slug: true, kind: true, nameFr: true, nameEn: true, data: true, reliability: true, difficulty: true },
    orderBy: { nameEn: 'asc' },
  });
  const weapons: WeaponInfo[] = [];
  const gear: GearInfo[] = [];
  const vehicles: VehicleInfo[] = [];
  const heistRows: typeof entries = [];
  for (const e of entries) {
    const d = (e.data ?? {}) as Data;
    const name = e.nameFr ?? e.nameEn;
    const ship = rec(d.shipment);
    if (e.kind === 'WEAPON') {
      const w = rec(d.weapon) ?? {};
      weapons.push({
        slug: e.slug,
        name,
        type: str(d.type),
        typeFr: str(d.typeFr),
        buy: num(d.buy),
        sell: num(d.sell),
        unlock: ship ? num(ship.price) : null,
        damage: num(w.damage),
        pellets: num(w.pellets),
        cooldownMs: num(w.cooldownMs),
        range: num(w.range),
        magazine: num(w.magazine),
        reloadMs: num(w.reloadMs),
        automatic: typeof w.automatic === 'boolean' ? w.automatic : null,
        reliability: e.reliability,
      });
    } else if (e.kind === 'VEHICLE') {
      vehicles.push({
        slug: e.slug,
        name,
        type: str(d.type),
        typeFr: str(d.typeFr),
        buy: num(d.buy),
        sell: num(d.sell),
        unlock: ship ? num(ship.price) : null,
        size: str(d.size),
        reliability: e.reliability,
      });
    } else if (e.kind === 'HEIST') heistRows.push(e);
    else {
      const slot = GEAR_SLOT[str(d.type) ?? ''];
      if (slot) gear.push({ slug: e.slug, name, slot, buy: num(d.buy), sell: num(d.sell), reliability: e.reliability });
    }
  }
  const ids = heistRows.map((h) => h.id);
  const relations = ids.length
    ? await db.knowledgeRelation.findMany({
        where: { fromId: { in: ids }, type: { in: ['REQUIRES', 'RELATED'] } },
        select: { fromId: true, type: true, to: { select: { slug: true, kind: true, nameFr: true, nameEn: true, status: true } } },
      })
    : [];
  const heists: HeistInfo[] = heistRows.map((e) => {
    const d = (e.data ?? {}) as Data;
    const mine = relations.filter((r) => r.fromId === e.id && r.to.status === 'PUBLISHED');
    const nameOf = (r: (typeof relations)[number]) => ({ slug: r.to.slug, name: r.to.nameFr ?? r.to.nameEn });
    return {
      slug: e.slug,
      name: e.nameFr ?? e.nameEn,
      heistTypeFr: str(d.heistTypeFr),
      potential: num(d.potential),
      gear: (Array.isArray(d.gear) ? d.gear : []).flatMap((g) => {
        const r = rec(g);
        return r
          ? [{ slug: str(r.slug), name: str(r.name) ?? '—', role: str(r.role), buy: num(r.buy), sell: num(r.sell), why: str(r.why) }]
          : [];
      }),
      cameras: num(d.cameras),
      alarms: num(d.alarms),
      openSeconds: num(d.openSeconds),
      mapX: num(d.mapX),
      mapY: num(d.mapY),
      mapNote: str(d.mapNote),
      requires: mine.filter((r) => r.type === 'REQUIRES').map(nameOf),
      guides: mine.filter((r) => r.type === 'RELATED' && r.to.kind === 'GUIDE').map(nameOf),
      difficulty: e.difficulty,
      reliability: e.reliability,
    };
  });
  return { weapons, gear, vehicles, heists };
}
