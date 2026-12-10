/**
 * ZOBIUM STRATEGY — types partagés. Aucune donnée inventée : tout vient des fiches publiées de l'encyclopédie ; un champ absent reste
 * `null` et est signalé comme « non documenté ». Ces types (et `calculators.ts`) sont PURS : importables par le navigateur.
 */
export type StrategyReliability = string;

export interface WeaponInfo {
  slug: string;
  name: string;
  /** Catégorie (Pistol, SMG, Assault Rifle, Shotgun) et libellé français. */
  type: string | null;
  typeFr: string | null;
  buy: number | null;
  sell: number | null;
  /** Coût de déblocage (livraison) : prix de la caisse de déblocage, tel que publié. */
  unlock: number | null;
  damage: number | null;
  pellets: number | null;
  cooldownMs: number | null;
  range: number | null;
  magazine: number | null;
  reloadMs: number | null;
  automatic: boolean | null;
  reliability: StrategyReliability;
}

export interface GearInfo {
  slug: string;
  name: string;
  /** Rôle dans l'équipement : protection, sac, soin, outil, munitions. */
  slot: 'armor' | 'bag' | 'heal' | 'tool' | 'ammo';
  buy: number | null;
  sell: number | null;
  reliability: StrategyReliability;
}

export interface VehicleInfo {
  slug: string;
  name: string;
  type: string | null;
  typeFr: string | null;
  buy: number | null;
  sell: number | null;
  unlock: number | null;
  size: string | null;
  reliability: StrategyReliability;
}

export interface HeistGear {
  slug: string | null;
  name: string;
  role: string | null;
  buy: number | null;
  sell: number | null;
  why: string | null;
}

export interface HeistInfo {
  slug: string;
  name: string;
  heistTypeFr: string | null;
  potential: number | null;
  gear: HeistGear[];
  cameras: number | null;
  alarms: number | null;
  openSeconds: number | null;
  mapX: number | null;
  mapY: number | null;
  mapNote: string | null;
  /** Clés/cartes exigées (relations REQUIRES) : slug et nom. */
  requires: { slug: string; name: string }[];
  /** Guides liés (relations RELATED vers des guides). */
  guides: { slug: string; name: string }[];
  difficulty: string | null;
  reliability: StrategyReliability;
}

export interface StrategyData {
  weapons: WeaponInfo[];
  gear: GearInfo[];
  vehicles: VehicleInfo[];
  heists: HeistInfo[];
}
