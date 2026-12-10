import { describe, expect, it } from 'vitest';
import {
  compareActivities,
  compareVehicles,
  compareWeapons,
  evaluateActivity,
  placesDirectory,
  planHeist,
  planLoadout,
  planProgression,
  simulateWipeStart,
  weaponMetrics,
  type GearInfo,
  type HeistInfo,
  type StrategyData,
  type VehicleInfo,
  type WeaponInfo,
} from '../src';

const w = (o: Partial<WeaponInfo> & { slug: string }): WeaponInfo => ({
  name: o.slug,
  type: 'SMG',
  typeFr: 'Pistolet-mitrailleur',
  buy: 10_000,
  sell: 4_000,
  unlock: 50_000,
  damage: 10,
  pellets: 1,
  cooldownMs: 100,
  range: 30,
  magazine: 20,
  reloadMs: 2000,
  automatic: true,
  reliability: 'OFFICIAL',
  ...o,
});
const WEAPONS = [
  w({ slug: 'cheap-smg', buy: 5_000 }),
  w({ slug: 'fast-smg', buy: 40_000, damage: 14, cooldownMs: 60 }),
  w({ slug: 'sniper', type: 'Assault Rifle', buy: 100_000, damage: 50, cooldownMs: 500, range: 90, magazine: 5, reloadMs: 3000 }),
  w({ slug: 'pistol', type: 'Pistol', buy: 1_000, damage: 8, cooldownMs: 300, range: 20 }),
  w({ slug: 'mystery', buy: 20_000, damage: null, range: null }),
];
const GEAR: GearInfo[] = [
  { slug: 'vest-1', name: 'Gilet léger', slot: 'armor', buy: 4_000, sell: 1_600, reliability: 'OFFICIAL' },
  { slug: 'vest-2', name: 'Gilet lourd', slot: 'armor', buy: 140_000, sell: 56_000, reliability: 'OFFICIAL' },
  { slug: 'bag-1', name: 'Pochette', slot: 'bag', buy: 250, sell: 100, reliability: 'OFFICIAL' },
  { slug: 'med-1', name: 'Antidouleurs', slot: 'heal', buy: 500, sell: 200, reliability: 'OFFICIAL' },
  { slug: 'tool-1', name: 'Crochet', slot: 'tool', buy: 99, sell: 40, reliability: 'OFFICIAL' },
  { slug: 'ammo-1', name: 'Munitions', slot: 'ammo', buy: null, sell: null, reliability: 'OFFICIAL' },
];
const VEHICLES: VehicleInfo[] = [
  {
    slug: 'car-a',
    name: 'A',
    type: 'Car',
    typeFr: 'Voiture',
    buy: 100_000,
    sell: 40_000,
    unlock: 20_000,
    size: '2 × 2',
    reliability: 'OFFICIAL',
  },
  {
    slug: 'car-b',
    name: 'B',
    type: 'Car',
    typeFr: 'Voiture',
    buy: 500_000,
    sell: 480_000,
    unlock: null,
    size: '2 × 2',
    reliability: 'TO_CONFIRM',
  },
];
const HEISTS: HeistInfo[] = [
  {
    slug: 'h-gallery',
    name: 'Galerie',
    heistTypeFr: 'Galerie d’art',
    potential: 43_320,
    gear: [
      { slug: 'drill', name: 'Perceuse', role: 'tool', buy: 18_000, sell: null, why: null },
      { slug: 'kc', name: 'Carte', role: 'key', buy: null, sell: 4_320, why: null },
    ],
    cameras: 3,
    alarms: 0,
    openSeconds: 120,
    mapX: -11.06,
    mapY: -119.44,
    mapNote: 'repère MetaForge',
    requires: [{ slug: 'kc', name: 'Carte' }],
    guides: [{ slug: 'g1', name: 'Guide du débutant' }],
    difficulty: null,
    reliability: 'MULTI_SOURCE',
  },
  {
    slug: 'h-unknown',
    name: 'Inconnu',
    heistTypeFr: null,
    potential: null,
    gear: [],
    cameras: null,
    alarms: null,
    openSeconds: null,
    mapX: null,
    mapY: null,
    mapNote: null,
    requires: [],
    guides: [],
    difficulty: null,
    reliability: 'TO_CONFIRM',
  },
];
const DATA: StrategyData = { weapons: WEAPONS, gear: GEAR, vehicles: VEHICLES, heists: HEISTS };

describe('comparateur d’armes', () => {
  it('calcule cadence, DPS et DPS soutenu exactement', () => {
    const m = weaponMetrics(WEAPONS[0]!);
    expect(m.perShot).toBe(10);
    expect(m.fireRate).toBe(10);
    expect(m.dps).toBe(100);
    // 10 × 20 × 1000 ÷ (20 × 100 + 2000) = 50
    expect(m.sustained).toBe(50);
    expect(m.valuePerK).toBe(10);
    const shotgun = weaponMetrics(w({ slug: 's', pellets: 8, damage: 5, cooldownMs: 500, magazine: null, reloadMs: null }));
    expect(shotgun.perShot).toBe(40);
    expect(shotgun.dps).toBe(80);
    expect(shotgun.sustained).toBe(80);
  });
  it('signale les statistiques manquantes sans les inventer ni les classer', () => {
    const c = compareWeapons(WEAPONS);
    expect(c.incomplete.find((x) => x.slug === 'mystery')?.missing).toEqual(['dégâts', 'portée']);
    expect(c.recommendations.every((r) => r.slug !== 'mystery')).toBe(true);
    expect(c.rows.at(-1)?.slug).toBe('mystery');
    expect(weaponMetrics(WEAPONS[4]!).dps).toBeNull();
  });
  it('filtre par budget et par type ; recommandations par style', () => {
    const c = compareWeapons(WEAPONS, { budget: 45_000, type: 'SMG' });
    expect(c.rows.map((r) => r.slug).sort()).toEqual(['cheap-smg', 'fast-smg', 'mystery']);
    expect(c.excludedByBudget).toBe(0);
    expect(compareWeapons(WEAPONS, { budget: 10_000 }).excludedByBudget).toBe(3);
    const all = compareWeapons(WEAPONS);
    expect(all.recommendations.find((r) => r.style === 'longue')?.slug).toBe('sniper');
    expect(all.recommendations.find((r) => r.style === 'economique')?.slug).toBe('pistol');
    expect(all.recommendations.find((r) => r.style === 'courte')?.slug).toBe('fast-smg');
  });
});

describe('comparateur de véhicules', () => {
  it('coût de première acquisition, perte à la revente, budget, performances non documentées', () => {
    const c = compareVehicles(VEHICLES);
    expect(c.rows[0]).toMatchObject({ slug: 'car-a', resaleLoss: 60_000, firstCost: 120_000 });
    expect(c.rows[1]?.missing).toContain('coût de déblocage');
    expect(c.cheapest).toBe('car-a');
    expect(c.bestResale).toBe('car-b');
    expect(c.notDocumented).toContain('vitesse');
    expect(compareVehicles(VEHICLES, { budget: 200_000 }).excludedByBudget).toBe(1);
  });
});

describe('calculateur de rentabilité', () => {
  it('net, rentabilité horaire, remboursement et partage exacts', () => {
    const r = evaluateActivity({ name: 'A', investment: 100_000, expenses: 10_000, revenue: 60_000, durationMin: 30, participants: 3 });
    expect(r.netPerRun).toBe(50_000);
    expect(r.hourly).toBe(100_000);
    expect(r.paybackRuns).toBe(2);
    expect(r.paybackHours).toBe(1);
    expect(r.perParticipant.reduce((s, x) => s + x, 0)).toBe(50_000);
    expect(r.perParticipant).toEqual([16_668, 16_666, 16_666]);
  });
  it('partage inégal, jamais rentable, entrées invalides', () => {
    expect(
      evaluateActivity({ name: 'B', investment: 0, expenses: 0, revenue: 1000, durationMin: 60, participants: 2, splitPercents: [70, 30] })
        .perParticipant,
    ).toEqual([700, 300]);
    const loss = evaluateActivity({ name: 'C', investment: 5000, expenses: 9000, revenue: 8000, durationMin: 60, participants: 1 });
    expect(loss.netPerRun).toBe(-1000);
    expect(loss.paybackRuns).toBeNull();
    expect(
      evaluateActivity({ name: 'D', investment: -1, expenses: 0, revenue: 0, durationMin: 0, participants: 0 }).issues.length,
    ).toBeGreaterThan(2);
    expect(
      evaluateActivity({ name: 'E', investment: 0, expenses: 0, revenue: 10, durationMin: 1, participants: 2, splitPercents: [60, 60] })
        .issues,
    ).toHaveLength(1);
    const best = compareActivities([
      { name: 'lent', investment: 0, expenses: 0, revenue: 1000, durationMin: 120, participants: 1 },
      { name: 'rapide', investment: 0, expenses: 0, revenue: 1000, durationMin: 10, participants: 1 },
    ]);
    expect(best.bestHourly).toBe('rapide');
  });
});

describe('planificateur de braquage', () => {
  it('coût du matériel, butin net, part par joueur, signalements', () => {
    const p = planHeist(HEISTS[0]!, { players: 2, budget: 10_000 });
    expect(p.gearCost).toBe(18_000);
    expect(p.net).toBe(25_320);
    expect(p.perPlayer).toBe(12_660);
    expect(p.withinBudget).toBe(false);
    expect(p.gearUnpriced).toEqual(['Carte']);
    expect(p.warnings.join(' ')).toMatch(/dépasse le budget/);
    expect(p.keys).toEqual([{ slug: 'kc', name: 'Carte' }]);
    expect(p.responsibilities).toHaveLength(2);
    expect(p.unconfirmed).toBe(false);
  });
  it('données non confirmées ou absentes : avertissements, rien d’inventé', () => {
    const p = planHeist(HEISTS[1]!, { players: 3 });
    expect(p.net).toBeNull();
    expect(p.perPlayer).toBeNull();
    expect(p.unconfirmed).toBe(true);
    expect(p.difficulty).toBe('Non documentée');
    expect(p.warnings.join(' ')).toMatch(/non confirmées/);
  });
});

describe('équipement, progression, début de Wipe, lieux', () => {
  it('respecte le budget par poste, propose des alternatives moins chères, signale munitions sans prix', () => {
    const l = planLoadout(DATA, { budget: 300_000, style: 'longue' });
    expect(l.lines.find((x) => x.slot === 'principale')?.slug).toBe('sniper');
    expect(l.total).toBe(l.lines.reduce((s, x) => s + (x.cost ?? 0), 0));
    expect(l.unpriced).toContain('munitions');
    expect(l.remaining).toBe(300_000 - l.total);
    const small = planLoadout(DATA, { budget: 3_000 });
    expect(small.warnings.join(' ')).toMatch(/Budget très bas/);
    expect(small.total).toBeLessThanOrEqual(3_000);
    expect(planLoadout(DATA, { budget: 0 }).total).toBe(0);
  });
  it('progression : ordre croissant des coûts, prérequis documentés, inconnus signalés', () => {
    const p = planProgression(DATA, ['sniper', 'cheap-smg', 'h-gallery', 'nope']);
    expect(p.steps.map((s) => s.slug)).toEqual(['h-gallery', 'cheap-smg', 'sniper']);
    expect(p.total).toBe(5_000 + 50_000 + 18_000 + 100_000 + 50_000);
    expect(p.prerequisites).toEqual([{ goal: 'Galerie', requires: ['Carte'] }]);
    expect(p.unknown).toEqual(['nope']);
  });
  it('début de Wipe : solo / équipe, jamais d’effet de bord', () => {
    const solo = simulateWipeStart(DATA, { budget: 60_000, players: 1, experience: 'debutant' });
    expect(solo.mode).toBe('solo');
    expect(solo.phases).toHaveLength(3);
    const team = simulateWipeStart(DATA, { budget: 60_000, players: 4, experience: 'expert', hours: 4 });
    expect(team.mode).toBe('equipe');
    expect(team.warnings.join(' ')).toMatch(/réparti également/);
    expect(simulateWipeStart(DATA, { budget: 500, players: 1, experience: 'debutant' }).warnings.join(' ')).toMatch(/très faible/);
  });
  it('annuaire des lieux : coordonnées sources conservées telles quelles, filtre texte', () => {
    const all = placesDirectory(HEISTS);
    expect(all.find((p) => p.slug === 'h-gallery')).toMatchObject({ x: -11.06, y: -119.44 });
    expect(all.find((p) => p.slug === 'h-unknown')).toMatchObject({ x: null, y: null });
    expect(placesDirectory(HEISTS, 'galerie')).toHaveLength(1);
  });
});
