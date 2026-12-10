import type { GearInfo, HeistInfo, StrategyData, VehicleInfo, WeaponInfo } from './types';

/**
 * Calculateurs de ZOBIUM STRATEGY : fonctions pures, déterministes, sans accès base ni réseau. Chaque résultat porte ses hypothèses
 * (`assumptions`) ; ce qui n'est pas documenté est listé (`missing`) au lieu d'être deviné. Les montants sont des entiers (monnaie du jeu).
 */
export const STYLES = ['polyvalent', 'courte', 'longue', 'economique'] as const;
export type PlayStyle = (typeof STYLES)[number];
export const STYLE_LABELS: Record<PlayStyle, string> = {
  polyvalent: 'Polyvalent',
  courte: 'Combat rapproché',
  longue: 'Longue portée',
  economique: 'Économique',
};

export const fmtMoney = (n: number): string => `${Math.round(n).toLocaleString('fr-FR').replace(/\s/g, ' ')} $`;
const int = (n: number): number => Math.round(n);

// ------------------------------------------------------------------ armes

export interface WeaponMetrics extends WeaponInfo {
  /** Dégâts par tir (dégâts × projectiles). */
  perShot: number | null;
  /** Cadence théorique (tirs par seconde) d'après le délai entre deux tirs. */
  fireRate: number | null;
  /** DPS théorique en tir continu, sans rechargement. */
  dps: number | null;
  /** DPS rechargement compris (un chargeur + un rechargement). */
  sustained: number | null;
  /** Dégâts soutenus pour 1 000 $ d'achat. */
  valuePerK: number | null;
  /** Coût total pour l'avoir : achat (le déblocage est indiqué à part). */
  totalCost: number | null;
  /** Statistiques absentes de la fiche. */
  missing: string[];
}

const MISSING_LABELS: [keyof WeaponInfo, string][] = [
  ['buy', 'prix d’achat'],
  ['damage', 'dégâts'],
  ['cooldownMs', 'cadence'],
  ['range', 'portée'],
  ['magazine', 'chargeur'],
  ['reloadMs', 'rechargement'],
];

export function weaponMetrics(w: WeaponInfo): WeaponMetrics {
  const missing = MISSING_LABELS.filter(([k]) => w[k] === null).map(([, l]) => l);
  const pellets = w.pellets ?? 1;
  const perShot = w.damage !== null ? w.damage * pellets : null;
  const fireRate = w.cooldownMs !== null && w.cooldownMs > 0 ? 1000 / w.cooldownMs : null;
  const dps = perShot !== null && fireRate !== null ? perShot * fireRate : null;
  let sustained = dps;
  if (dps !== null && w.magazine !== null && w.magazine > 0 && w.cooldownMs !== null && w.reloadMs !== null && perShot !== null) {
    sustained = (perShot * w.magazine * 1000) / (w.magazine * w.cooldownMs + w.reloadMs);
  }
  return {
    ...w,
    perShot,
    fireRate,
    dps,
    sustained,
    valuePerK: sustained !== null && w.buy !== null && w.buy > 0 ? (sustained / w.buy) * 1000 : null,
    totalCost: w.buy,
    missing,
  };
}

export interface WeaponFilters {
  budget?: number | undefined;
  type?: string | undefined;
  slugs?: readonly string[] | undefined;
}
export interface WeaponComparison {
  rows: WeaponMetrics[];
  excludedByBudget: number;
  /** Une recommandation par style, uniquement parmi les armes dont les statistiques nécessaires sont connues. */
  recommendations: { style: PlayStyle; slug: string; name: string; why: string }[];
  /** Armes dont il manque des statistiques (jamais classées sur une valeur inventée). */
  incomplete: { slug: string; name: string; missing: string[] }[];
  assumptions: string[];
}

export function compareWeapons(all: readonly WeaponInfo[], f: WeaponFilters = {}): WeaponComparison {
  let rows = all.map(weaponMetrics);
  if (f.slugs?.length) rows = rows.filter((r) => f.slugs!.includes(r.slug));
  if (f.type) rows = rows.filter((r) => r.type === f.type);
  const total = rows.length;
  if (f.budget !== undefined) rows = rows.filter((r) => r.buy === null || r.buy <= f.budget!);
  const complete = rows.filter((r) => r.sustained !== null && r.buy !== null);
  const best = (score: (r: WeaponMetrics) => number | null) =>
    [...complete].filter((r) => score(r) !== null).sort((a, b) => score(b)! - score(a)! || a.buy! - b.buy!)[0];
  const recs: WeaponComparison['recommendations'] = [];
  const add = (style: PlayStyle, r: WeaponMetrics | undefined, why: string) => {
    if (r) recs.push({ style, slug: r.slug, name: r.name, why });
  };
  const poly = best((r) => (r.range !== null ? r.sustained! * Math.min(r.range, 60) : null));
  add('polyvalent', poly, 'meilleur compromis dégâts soutenus × portée (portée plafonnée à 60)');
  const close = best((r) => r.dps);
  add('courte', close, 'plus haut DPS théorique (tir continu)');
  const far = best((r) => (r.range !== null ? r.range * 1000 + r.sustained! : null));
  add('longue', far, 'plus grande portée, à dégâts soutenus voisins');
  const eco = best((r) => r.valuePerK);
  add('economique', eco, 'plus de dégâts soutenus par tranche de 1 000 $');
  return {
    rows: rows.sort((a, b) => (b.sustained ?? -1) - (a.sustained ?? -1) || (a.buy ?? Infinity) - (b.buy ?? Infinity)),
    excludedByBudget: total - rows.length,
    recommendations: recs,
    incomplete: rows.filter((r) => r.missing.length).map((r) => ({ slug: r.slug, name: r.name, missing: r.missing })),
    assumptions: [
      'DPS = dégâts × projectiles ÷ délai entre deux tirs ; « soutenu » ajoute un rechargement par chargeur.',
      'Ni la précision, ni le recul, ni les munitions, ni les protections adverses ne sont modélisés.',
      'Le coût de déblocage est le prix de la caisse de livraison publiée ; il n’est pas ajouté au prix d’achat.',
    ],
  };
}

// ------------------------------------------------------------------ véhicules

export interface VehicleMetrics extends VehicleInfo {
  /** Perte à la revente (achat − revente). */
  resaleLoss: number | null;
  /** Coût pour l'avoir la première fois (déblocage + achat). */
  firstCost: number | null;
  missing: string[];
}
export interface VehicleComparison {
  rows: VehicleMetrics[];
  excludedByBudget: number;
  cheapest: string | null;
  bestResale: string | null;
  /** Performances (vitesse, capacité…) : jamais documentées par la source, signalées une fois pour toutes. */
  notDocumented: string[];
  assumptions: string[];
}
export function compareVehicles(
  all: readonly VehicleInfo[],
  f: { budget?: number | undefined; slugs?: readonly string[] | undefined } = {},
): VehicleComparison {
  let rows: VehicleMetrics[] = all.map((v) => ({
    ...v,
    resaleLoss: v.buy !== null && v.sell !== null ? v.buy - v.sell : null,
    firstCost: v.buy !== null ? v.buy + (v.unlock ?? 0) : null,
    missing: [
      v.buy === null ? 'prix d’achat' : '',
      v.sell === null ? 'prix de revente' : '',
      v.unlock === null ? 'coût de déblocage' : '',
    ].filter(Boolean),
  }));
  if (f.slugs?.length) rows = rows.filter((r) => f.slugs!.includes(r.slug));
  const total = rows.length;
  if (f.budget !== undefined) rows = rows.filter((r) => r.buy === null || r.buy <= f.budget!);
  rows.sort((a, b) => (a.buy ?? Infinity) - (b.buy ?? Infinity));
  const priced = rows.filter((r) => r.buy !== null);
  const resale = priced.filter((r) => r.resaleLoss !== null).sort((a, b) => a.resaleLoss! - b.resaleLoss!);
  return {
    rows,
    excludedByBudget: total - rows.length,
    cheapest: priced[0]?.slug ?? null,
    bestResale: resale[0]?.slug ?? null,
    notDocumented: ['vitesse', 'accélération', 'capacité de transport', 'coût d’amélioration par véhicule'],
    assumptions: [
      'Seuls le prix, la revente, le déblocage et le gabarit sont publiés : aucune performance n’est estimée.',
      'Le « meilleur à la revente » minimise la perte achat − revente.',
    ],
  };
}

// ------------------------------------------------------------------ rentabilité

export interface ActivityInput {
  name: string;
  /** Investissement initial (équipement, déblocage). */
  investment: number;
  /** Dépenses par sortie (consommables, réparations). */
  expenses: number;
  /** Revenu virtuel ESTIMÉ par sortie (saisi par l'utilisateur ou tiré d'une fiche). */
  revenue: number;
  /** Durée d'une sortie, en minutes. */
  durationMin: number;
  participants: number;
  /** Parts du butin par participant, en pourcentage (somme = 100) ; absent = parts égales. */
  splitPercents?: number[] | undefined;
}
export interface ActivityResult {
  name: string;
  netPerRun: number;
  hourly: number | null;
  /** Nombre de sorties pour rembourser l'investissement (null = jamais rentable). */
  paybackRuns: number | null;
  paybackHours: number | null;
  perParticipant: number[];
  issues: string[];
}
export function evaluateActivity(a: ActivityInput): ActivityResult {
  const issues: string[] = [];
  const ok = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1e15;
  for (const [k, v] of [
    ['investissement', a.investment],
    ['dépenses', a.expenses],
    ['revenu', a.revenue],
  ] as const)
    if (!ok(v)) issues.push(`Valeur « ${k} » invalide (0 à 10¹⁵).`);
  if (!(a.durationMin > 0) || a.durationMin > 100_000) issues.push('Durée invalide (en minutes, supérieure à 0).');
  if (!Number.isInteger(a.participants) || a.participants < 1 || a.participants > 100)
    issues.push('Nombre de participants invalide (1 à 100).');
  if (a.splitPercents) {
    const sum = a.splitPercents.reduce((s, p) => s + p, 0);
    if (a.splitPercents.length !== a.participants || Math.abs(sum - 100) > 0.001 || a.splitPercents.some((p) => p < 0))
      issues.push('Le partage doit compter une part par participant et totaliser 100 %.');
  }
  if (issues.length) return { name: a.name, netPerRun: 0, hourly: null, paybackRuns: null, paybackHours: null, perParticipant: [], issues };
  const netPerRun = int(a.revenue - a.expenses);
  const hourly = int((netPerRun * 60) / a.durationMin);
  const paybackRuns = netPerRun > 0 ? Math.ceil(a.investment / netPerRun) : a.investment === 0 ? 0 : null;
  const shares = a.splitPercents ?? Array.from({ length: a.participants }, () => 100 / a.participants);
  // Parts entières : le reste (centimes) va au premier participant, la somme reste exacte.
  const parts = shares.map((p) => Math.floor((netPerRun * p) / 100));
  parts[0] = (parts[0] ?? 0) + (netPerRun - parts.reduce((s, x) => s + x, 0));
  return {
    name: a.name,
    netPerRun,
    hourly,
    paybackRuns,
    paybackHours: paybackRuns === null ? null : (paybackRuns * a.durationMin) / 60,
    perParticipant: parts,
    issues,
  };
}
export function compareActivities(list: readonly ActivityInput[]): {
  results: ActivityResult[];
  bestHourly: string | null;
  assumptions: string[];
} {
  const results = list.map(evaluateActivity);
  const best = results.filter((r) => !r.issues.length && r.hourly !== null).sort((a, b) => b.hourly! - a.hourly!)[0];
  return {
    results,
    bestHourly: best?.name ?? null,
    assumptions: [
      'Revenu et dépenses sont des estimations saisies : le calcul ne garantit rien.',
      'Net par sortie = revenu − dépenses ; rentabilité horaire = net ÷ durée × 60 ; remboursement = investissement ÷ net par sortie, arrondi au supérieur.',
      'Montants virtuels du jeu, sans lien avec les finances du clan.',
    ],
  };
}

// ------------------------------------------------------------------ braquage

export interface HeistPlan {
  slug: string;
  name: string;
  players: number;
  gearCost: number;
  /** Matériel sans prix d'achat connu (clés, cartes trouvées en jeu). */
  gearUnpriced: string[];
  keys: { slug: string; name: string }[];
  budget: number | null;
  withinBudget: boolean | null;
  estimatedLoot: number | null;
  net: number | null;
  perPlayer: number | null;
  difficulty: string;
  checklist: string[];
  responsibilities: { player: number; task: string }[];
  warnings: string[];
  guides: { slug: string; name: string }[];
  unconfirmed: boolean;
}
export function difficultyOf(h: Pick<HeistInfo, 'cameras' | 'alarms' | 'openSeconds' | 'difficulty'>): string {
  if (h.difficulty === 'BEGINNER') return 'Débutant';
  if (h.difficulty === 'INTERMEDIATE') return 'Intermédiaire';
  if (h.difficulty === 'EXPERT') return 'Expert';
  const score = (h.cameras ?? 0) + (h.alarms ?? 0) * 2 + ((h.openSeconds ?? 0) > 90 ? 1 : 0);
  if (h.cameras === null && h.alarms === null) return 'Non documentée';
  return score <= 2 ? 'Accessible' : score <= 5 ? 'Intermédiaire' : 'Exigeante';
}
export function planHeist(
  h: HeistInfo,
  o: { players: number; budget?: number | undefined; splitPercents?: number[] | undefined },
): HeistPlan {
  const players = Math.min(Math.max(Math.trunc(o.players) || 1, 1), 8);
  let gearCost = 0;
  const unpriced: string[] = [];
  for (const g of h.gear) {
    if (g.buy !== null) gearCost += g.buy;
    else unpriced.push(g.name);
  }
  const net = h.potential !== null ? h.potential - gearCost : null;
  const warnings: string[] = [];
  const unconfirmed = h.reliability === 'TO_CONFIRM' || h.reliability === 'OUTDATED';
  if (unconfirmed) warnings.push('Données non confirmées par plusieurs sources : à vérifier en jeu avant de s’y fier.');
  if (h.potential === null) warnings.push('Butin estimé non documenté pour ce braquage.');
  if (unpriced.length) warnings.push(`Prix non documenté (à trouver en jeu) : ${unpriced.join(', ')}.`);
  if (h.alarms) warnings.push(`${h.alarms} alarme(s) documentée(s).`);
  if (h.cameras) warnings.push(`${h.cameras} caméra(s) documentée(s).`);
  if (o.budget !== undefined && gearCost > o.budget) warnings.push('Le matériel acheté dépasse le budget indiqué.');
  const checklist = [
    ...h.gear.map((g) => `${g.name}${g.buy !== null ? ` — ${fmtMoney(g.buy)}` : ' — prix non documenté'}${g.role ? ` (${g.role})` : ''}`),
    ...h.requires.map((r) => `Clé ou carte requise : ${r.name}`),
    'Vérifier les munitions, les soins et la place dans le sac.',
  ];
  const tasks = [
    ...h.requires.map((r) => `Se procurer : ${r.name}`),
    ...h.gear.filter((g) => g.role !== 'key').map((g) => `Apporter : ${g.name}`),
  ];
  const responsibilities = Array.from({ length: players }, (_, i) => ({
    player: i + 1,
    task: tasks.filter((_, j) => j % players === i).join(' ; ') || 'Couvrir l’équipe et surveiller les accès',
  }));
  let perPlayer: number | null = null;
  if (net !== null && net > 0) {
    const pct =
      o.splitPercents?.length === players && Math.abs(o.splitPercents.reduce((s, p) => s + p, 0) - 100) < 0.001 ? o.splitPercents : null;
    perPlayer = Math.floor(pct ? (net * Math.max(...pct)) / 100 : net / players);
  }
  return {
    slug: h.slug,
    name: h.name,
    players,
    gearCost,
    gearUnpriced: unpriced,
    keys: h.requires,
    budget: o.budget ?? null,
    withinBudget: o.budget === undefined ? null : gearCost <= o.budget,
    estimatedLoot: h.potential,
    net,
    perPlayer,
    difficulty: difficultyOf(h),
    checklist,
    responsibilities,
    warnings,
    guides: h.guides,
    unconfirmed,
  };
}

// ------------------------------------------------------------------ équipement

export interface LoadoutLine {
  slot: 'principale' | 'secondaire' | 'protection' | 'sac' | 'soin' | 'outil' | 'munitions' | 'cles';
  slug: string | null;
  name: string;
  cost: number | null;
  note: string;
  /** Alternative moins chère, si elle existe. */
  cheaper?: { slug: string; name: string; cost: number } | undefined;
}
export interface Loadout {
  budget: number;
  style: PlayStyle;
  lines: LoadoutLine[];
  total: number;
  remaining: number;
  unpriced: string[];
  warnings: string[];
  assumptions: string[];
}
/** Répartition du budget (fractions) : l'arme principale pèse le plus ; les autres postes se partagent le reste. */
const SPLIT = { principale: 0.4, secondaire: 0.1, protection: 0.2, sac: 0.1, soin: 0.1, outil: 0.1 } as const;
export function planLoadout(data: Pick<StrategyData, 'weapons' | 'gear'>, o: { budget: number; style?: PlayStyle | undefined }): Loadout {
  const style = o.style ?? 'polyvalent';
  const budget = Math.max(0, Math.trunc(o.budget));
  const warnings: string[] = [];
  const lines: LoadoutLine[] = [];
  const metrics = data.weapons.map(weaponMetrics).filter((w) => w.buy !== null && w.sustained !== null);
  const score = (w: WeaponMetrics) =>
    style === 'longue'
      ? (w.range ?? 0) * 1000 + (w.sustained ?? 0)
      : style === 'courte'
        ? (w.dps ?? 0)
        : style === 'economique'
          ? (w.valuePerK ?? 0)
          : (w.sustained ?? 0) * Math.min(w.range ?? 30, 60);
  const bestWithin = (list: WeaponMetrics[], cap: number) =>
    [...list].filter((w) => w.buy! <= cap).sort((a, b) => score(b) - score(a) || a.buy! - b.buy!)[0];
  const cheaperWeapon = (w: WeaponMetrics, list: WeaponMetrics[]) =>
    [...list].filter((x) => x.buy! < w.buy! && x.slug !== w.slug).sort((a, b) => score(b) - score(a))[0];
  const rifles = metrics.filter((w) => w.type !== 'Pistol');
  const pistols = metrics.filter((w) => w.type === 'Pistol');
  const main = bestWithin(rifles, Math.floor(budget * SPLIT.principale));
  const side = bestWithin(pistols, Math.floor(budget * SPLIT.secondaire));
  const pushWeapon = (slot: 'principale' | 'secondaire', w: WeaponMetrics | undefined, pool: WeaponMetrics[]) => {
    if (!w) {
      lines.push({ slot, slug: null, name: 'Aucune arme documentée dans ce budget', cost: null, note: 'Augmentez le budget de ce poste.' });
      return;
    }
    const c = cheaperWeapon(w, pool);
    lines.push({
      slot,
      slug: w.slug,
      name: w.name,
      cost: w.buy,
      note: `${w.typeFr ?? w.type ?? 'Arme'} — ${w.sustained !== null ? `${w.sustained.toFixed(1)} dégâts/s soutenus` : 'DPS non documenté'}${w.range !== null ? `, portée ${w.range}` : ''}`,
      ...(c ? { cheaper: { slug: c.slug, name: c.name, cost: c.buy! } } : {}),
    });
  };
  pushWeapon('principale', main, rifles);
  pushWeapon('secondaire', side, pistols);
  const slotPick = (slot: GearInfo['slot'], cap: number, pick: 'best' | 'cheapest' = 'best') => {
    const items = data.gear.filter((g) => g.slot === slot && g.buy !== null);
    const within = items.filter((g) => g.buy! <= cap);
    const chosen = pick === 'best' ? within.sort((a, b) => b.buy! - a.buy!)[0] : within.sort((a, b) => a.buy! - b.buy!)[0];
    const cheaper = chosen ? items.filter((g) => g.buy! < chosen.buy!).sort((a, b) => b.buy! - a.buy!)[0] : undefined;
    return { chosen, cheaper };
  };
  const addGear = (slot: LoadoutLine['slot'], gslot: GearInfo['slot'], frac: number, label: string) => {
    const { chosen, cheaper } = slotPick(gslot, Math.floor(budget * frac));
    if (!chosen)
      lines.push({
        slot,
        slug: null,
        name: `${label} : rien d’abordable dans ce budget`,
        cost: null,
        note: 'Aucun objet documenté sous ce plafond.',
      });
    else
      lines.push({
        slot,
        slug: chosen.slug,
        name: chosen.name,
        cost: chosen.buy,
        note: label,
        ...(cheaper ? { cheaper: { slug: cheaper.slug, name: cheaper.name, cost: cheaper.buy! } } : {}),
      });
  };
  addGear('protection', 'armor', SPLIT.protection, 'Protection');
  addGear('sac', 'bag', SPLIT.sac, 'Sac');
  addGear('soin', 'heal', SPLIT.soin, 'Soin');
  addGear('outil', 'tool', SPLIT.outil, 'Outil');
  const unpriced: string[] = [];
  const ammo = data.gear.filter((g) => g.slot === 'ammo');
  if (ammo.length) {
    lines.push({
      slot: 'munitions',
      slug: null,
      name: 'Munitions adaptées à vos armes',
      cost: null,
      note: 'Prix non documenté pour les munitions.',
    });
    unpriced.push('munitions');
  }
  lines.push({
    slot: 'cles',
    slug: null,
    name: 'Clés et cartes du braquage visé',
    cost: null,
    note: 'Se trouvent en jeu ; voir le planificateur de braquage.',
  });
  const total = lines.reduce((s, l) => s + (l.cost ?? 0), 0);
  if (total > budget) warnings.push('Le total dépasse le budget : réduisez un poste ou choisissez les alternatives moins chères.');
  if (budget < 5000) warnings.push('Budget très bas : seules quelques armes et protections d’entrée de gamme existent.');
  return {
    budget,
    style,
    lines,
    total,
    remaining: budget - total,
    unpriced,
    warnings,
    assumptions: [
      'Répartition indicative du budget : arme principale 40 %, protection 20 %, secondaire / sac / soin / outil 10 % chacun.',
      'Le choix suit le style demandé, uniquement sur des statistiques publiées ; il ne tient compte ni de la précision ni du recul.',
      'Les munitions et les clés n’ont pas de prix documenté : elles ne sont pas comptées dans le total.',
    ],
  };
}

// ------------------------------------------------------------------ progression

export interface ProgressionStep {
  order: number;
  slug: string;
  name: string;
  unlockCost: number | null;
  buyCost: number | null;
  subtotal: number;
  note: string;
}
export interface Progression {
  steps: ProgressionStep[];
  total: number;
  unknown: string[];
  prerequisites: { goal: string; requires: string[] }[];
  assumptions: string[];
}
/** Objectifs = armes, véhicules ou braquages. Coût connu = déblocage + achat ; les prérequis documentés (clés) sont listés. */
export function planProgression(data: StrategyData, goals: readonly string[]): Progression {
  const steps: ProgressionStep[] = [];
  const unknown: string[] = [];
  const prerequisites: Progression['prerequisites'] = [];
  const rows: Omit<ProgressionStep, 'order'>[] = [];
  for (const slug of [...new Set(goals)]) {
    const w = data.weapons.find((x) => x.slug === slug);
    const v = data.vehicles.find((x) => x.slug === slug);
    const h = data.heists.find((x) => x.slug === slug);
    if (w || v) {
      const x = (w ?? v)!;
      rows.push({
        slug,
        name: x.name,
        unlockCost: x.unlock,
        buyCost: x.buy,
        subtotal: (x.unlock ?? 0) + (x.buy ?? 0),
        note:
          x.unlock === null && x.buy === null
            ? 'Coûts non documentés'
            : x.unlock === null
              ? 'Coût de déblocage non documenté'
              : 'Déblocage puis achat',
      });
      if (x.buy === null && x.unlock === null) unknown.push(x.name);
    } else if (h) {
      const cost = h.gear.reduce((s, g) => s + (g.buy ?? 0), 0);
      rows.push({
        slug,
        name: h.name,
        unlockCost: null,
        buyCost: cost,
        subtotal: cost,
        note: 'Matériel du braquage (hors clés trouvées en jeu)',
      });
      if (h.requires.length) prerequisites.push({ goal: h.name, requires: h.requires.map((r) => r.name) });
    } else unknown.push(slug);
  }
  rows.sort((a, b) => a.subtotal - b.subtotal);
  rows.forEach((r, i) => steps.push({ ...r, order: i + 1 }));
  return {
    steps,
    total: steps.reduce((s, r) => s + r.subtotal, 0),
    unknown,
    prerequisites,
    assumptions: [
      'Ordre = du moins cher au plus cher (aucun arbre de recherche officiel n’est publié).',
      'Seuls les prérequis documentés par la source (clés et cartes des braquages) sont affichés.',
    ],
  };
}

// ------------------------------------------------------------------ début de Wipe

export const EXPERIENCE = ['debutant', 'intermediaire', 'expert'] as const;
export type Experience = (typeof EXPERIENCE)[number];
export interface WipeStartPlan {
  phases: {
    title: string;
    budget: number;
    actions: string[];
    heists: { slug: string; name: string; net: number | null; difficulty: string }[];
  }[];
  mode: 'solo' | 'equipe';
  loadout: Loadout;
  warnings: string[];
  assumptions: string[];
}
/** Simulation d'un départ de Wipe à partir des seules données vérifiées. Ne déclenche rien dans le jeu ni dans le clan. */
export function simulateWipeStart(
  data: StrategyData,
  o: { budget: number; players: number; experience: Experience; hours?: number | undefined; style?: PlayStyle | undefined },
): WipeStartPlan {
  const players = Math.min(Math.max(Math.trunc(o.players) || 1, 1), 8);
  const mode = players > 1 ? 'equipe' : 'solo';
  const budget = Math.max(0, Math.trunc(o.budget));
  const starterShare = o.experience === 'debutant' ? 0.5 : o.experience === 'intermediaire' ? 0.6 : 0.7;
  const perPlayer = Math.floor(budget / players);
  const loadout = planLoadout(data, { budget: Math.floor(perPlayer * starterShare), style: o.style ?? 'polyvalent' });
  const rank = (h: HeistInfo) => planHeist(h, { players });
  const plans = data.heists.map(rank).filter((p) => p.estimatedLoot !== null);
  const reserve = perPlayer - loadout.total;
  const accessible = plans.filter((p) => p.gearCost <= Math.max(reserve, 0) * players || p.gearCost === 0);
  const order = (p: HeistPlan) =>
    o.experience === 'expert' ? -(p.net ?? 0) : (p.net ?? 0) > 0 ? (p.gearCost + 1) / Math.max(p.net ?? 1, 1) : 9;
  const first = [...accessible].sort((a, b) => order(a) - order(b)).slice(0, 3);
  const asHeist = (p: HeistPlan) => ({ slug: p.slug, name: p.name, net: p.net, difficulty: p.difficulty });
  const hours = o.hours !== undefined && o.hours > 0 ? o.hours : null;
  const warnings: string[] = [];
  if (budget < 10_000)
    warnings.push('Budget de départ très faible : privilégiez l’équipement d’entrée de gamme et les braquages sans matériel à acheter.');
  if (!first.length)
    warnings.push('Aucun braquage documenté n’est abordable avec le budget restant : économisez ou réduisez l’équipement.');
  if (mode === 'equipe') warnings.push('Mode équipe : le budget est supposé réparti également entre les joueurs.');
  return {
    mode,
    loadout,
    warnings,
    phases: [
      {
        title: '1. S’équiper',
        budget: Math.floor(perPlayer * starterShare),
        actions: [
          `Acheter l’équipement de base (${fmtMoney(loadout.total)} par joueur).`,
          'Garder le reste en réserve pour le matériel du premier braquage.',
        ],
        heists: [],
      },
      {
        title: '2. Premiers braquages',
        budget: Math.max(reserve, 0),
        actions: [
          hours
            ? `Viser ${Math.max(1, Math.round(hours / 2))} sortie(s) sur ${hours} h de jeu (durée indicative).`
            : 'Enchaîner les braquages les moins coûteux.',
          'Vérifier les clés et cartes requises avant de partir.',
        ],
        heists: first.map(asHeist),
      },
      {
        title: '3. Réinvestir',
        budget: 0,
        actions: ['Racheter une meilleure arme ou une protection avec les gains, puis débloquer de nouvelles armes (voir la progression).'],
        heists: [],
      },
    ],
    assumptions: [
      'Plan indicatif tiré des fiches publiées ; les gains réels dépendent du jeu.',
      'Aucun Wipe n’est lancé et aucun réglage du clan n’est modifié par cette simulation.',
    ],
  };
}

// ------------------------------------------------------------------ annuaire des lieux

export interface Place {
  slug: string;
  name: string;
  typeFr: string | null;
  x: number | null;
  y: number | null;
  note: string | null;
  difficulty: string;
  potential: number | null;
}
/** Lieux documentés (braquages) avec leurs coordonnées dans le repère MetaForge, jamais converties ni complétées. */
export function placesDirectory(heists: readonly HeistInfo[], q = ''): Place[] {
  const needle = q.trim().toLowerCase();
  return heists
    .filter((h) => !needle || h.name.toLowerCase().includes(needle) || (h.heistTypeFr ?? '').toLowerCase().includes(needle))
    .map((h) => ({
      slug: h.slug,
      name: h.name,
      typeFr: h.heistTypeFr,
      x: h.mapX,
      y: h.mapY,
      note: h.mapNote,
      difficulty: difficultyOf(h),
      potential: h.potential,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}
