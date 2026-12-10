import { beforeEach, describe, expect, it } from 'vitest';
import {
  askAssistant,
  extractBudget,
  extractPlayers,
  parseQuestion,
  weaponRows,
  pickWeapons,
  bodyStats,
  heistRows,
  rankHeists,
  rulesProvider,
  writeEntry,
  type EntryInput,
  type EntryLite,
} from '../src';
import { testPrisma } from '../../../test-support/db';

const NOW = new Date('2026-12-10T12:00:00Z');
const SRC = [{ publisher: 'MetaForge', retrievedAt: NOW }];

describe('analyse des questions', () => {
  it('lit les montants français, abrégés et ignore les nombres de joueurs', () => {
    expect(extractBudget('Quelle arme acheter avec 50 000 $ ?')?.value).toBe(50000);
    expect(extractBudget('avec 50k')?.value).toBe(50000);
    expect(extractBudget('j’ai 1,5 million de dollars')?.value).toBe(1_500_000);
    expect(extractBudget('100000 dollars')?.value).toBe(100000);
    expect(extractBudget('un braquage à 3 joueurs')).toBeNull();
    expect(extractBudget('quelle arme')).toBeNull();
  });
  it('lit le nombre de joueurs', () => {
    expect(extractPlayers('quel braquage à 3 joueurs')).toBe(3);
    expect(extractPlayers('on est en duo')).toBe(2);
    expect(extractPlayers('en solo')).toBe(1);
    expect(extractPlayers('bonjour')).toBeUndefined();
  });
  it('détecte l’intention malgré une faute de frappe et en anglais', () => {
    expect(parseQuestion('quelle arme acheter avec 50 000 $ ?').intent).toBe('WEAPON_BUDGET');
    expect(parseQuestion('quel braqage pour un débutant').intent).toBe('HEIST_ADVICE');
    expect(parseQuestion('best weapon for money').intent).toBe('WEAPON_BUDGET');
    expect(parseQuestion('quel véhicule acheter en premier').intent).toBe('VEHICLE');
    expect(parseQuestion('comment échapper à la police').intent).toBe('POLICE');
    expect(parseQuestion('compare Fukurou Tensa vs Longhorn Van').names).toEqual(['Fukurou Tensa', 'Longhorn Van']);
  });
  it('conserve le budget entre deux questions (contexte temporaire)', () => {
    const first = parseQuestion('Quelle arme acheter avec 50 000 $ ?');
    const ctx = { budget: first.budget, intent: first.intent };
    const next = parseQuestion('Et pour combattre à longue distance ?', ctx);
    expect(next.inherited).toBe(true);
    expect(next.intent).toBe('WEAPON_BUDGET');
    expect(next.budget).toBe(50000);
    expect(next.range).toBe('LONG');
    expect(next.fromContext).toContain('budget');
  });
  it('un nouveau montant remplace l’ancien', () => {
    const next = parseQuestion('Et avec 100 000 $ ?', { budget: 50000, intent: 'WEAPON_BUDGET' });
    expect(next.budget).toBe(100000);
    expect(next.intent).toBe('WEAPON_BUDGET');
  });
});

const weapon = (
  slug: string,
  name: string,
  buy: number,
  damage: number,
  cooldownMs: number,
  range: number,
  mag = 10,
  reload = 2000,
): EntryLite => ({
  slug,
  kind: 'WEAPON',
  nameEn: name,
  nameFr: null,
  summary: '',
  body: null,
  data: { buy, weapon: { damage, cooldownMs, range, magazine: mag, reloadMs: reload, pellets: 1, automatic: false } },
  reliability: 'MULTI_SOURCE',
  outdatedNote: null,
  verifiedAt: NOW,
});

describe('calculs déterministes', () => {
  const entries = [
    weapon('a', 'Petit', 300, 10, 500, 30),
    weapon('b', 'Moyen', 40000, 30, 200, 60),
    weapon('c', 'Sniper', 45000, 90, 1200, 200),
    weapon('d', 'Luxe', 150000, 60, 100, 100),
    weapon('b2', 'Moyen Mk2', 40000, 30, 200, 60),
  ];
  it('calcule les dégâts par seconde et fusionne les variantes identiques', () => {
    const rows = weaponRows(entries);
    expect(rows).toHaveLength(4);
    const moyen = rows.find((r) => r.slug === 'b')!;
    expect(moyen.dps).toBeCloseTo(150);
    expect(moyen.variants).toEqual(['Moyen Mk2']);
    // 10 balles × 30 × 1000 / (10 × 200 + 2000) = 75
    expect(moyen.sustained).toBeCloseTo(75);
  });
  it('respecte le budget et classe selon la portée voulue', () => {
    const rows = weaponRows(entries);
    const p = pickWeapons(rows, 50000, 'LONG');
    expect(p.affordable.map((r) => r.slug).sort()).toEqual(['a', 'b', 'c']);
    expect(p.tooExpensive).toBe(1);
    expect(p.table[0]?.slug).toBe('c');
    expect(p.bestValue?.slug).toBe('a');
    expect(pickWeapons(rows, 100, undefined).affordable).toHaveLength(0);
  });
  it('lit les caractéristiques chiffrées du corps d’une fiche', () => {
    expect(bodyStats('## X\n- Top speed : 30\n- Inventory rows : 8\n- Via livraison (shipment) niveau I : 50 000\n- note : abc')).toEqual({
      'Top speed': 30,
      'Inventory rows': 8,
    });
  });
  it('estime le gain net des braquages et la part par joueur', () => {
    const h: EntryLite = {
      slug: 'braquage-x',
      kind: 'HEIST',
      nameEn: 'X',
      nameFr: null,
      summary: '',
      body: null,
      data: { potential: 100000, cameras: 2, alarms: 1, openSeconds: 30, gear: [{ buy: 20000 }, { buy: null }] },
      reliability: 'TO_CONFIRM',
      outdatedNote: null,
      verifiedAt: null,
    };
    const [r] = heistRows([h], 4);
    expect(r?.net).toBe(80000);
    expect(r?.gearUnpriced).toBe(1);
    expect(r?.perPlayer).toBe(20000);
    expect(rankHeists(heistRows([h]), { budget: 10000 })).toHaveLength(0);
  });
});

function entry(slug: string, over: Partial<EntryInput> & Pick<EntryInput, 'kind' | 'nameEn'>): EntryInput {
  return {
    category: 'x',
    summary: over.nameEn,
    status: 'PUBLISHED',
    reliability: 'MULTI_SOURCE',
    verifiedAt: NOW,
    sources: SRC,
    ...over,
    slug,
  };
}

describe('assistant sur la base (fiches fictives)', () => {
  const p = testPrisma();
  beforeEach(async () => {
    await p.knowledgeRelation.deleteMany();
    await p.knowledgeChunk.deleteMany();
    await p.knowledgeRevision.deleteMany();
    await p.knowledgeSource.deleteMany();
    await p.knowledgeEntry.deleteMany();
    const w = (slug: string, nameEn: string, buy: number, damage: number, cd: number, range: number) =>
      entry(slug, {
        kind: 'WEAPON',
        category: 'weapons',
        nameEn,
        data: { buy, weapon: { damage, cooldownMs: cd, range, magazine: 10, reloadMs: 2000, pellets: 1, automatic: true } },
      });
    for (const e of [
      w('colt-test', 'Colt Test', 300, 10, 500, 30),
      w('rifle-test', 'Rifle Test', 40000, 30, 200, 60),
      w('sniper-test', 'Sniper Test', 45000, 90, 1200, 200),
      entry('braquage-bank-test', {
        kind: 'HEIST',
        category: 'heist',
        nameEn: 'Bank Test',
        reliability: 'TO_CONFIRM',
        data: { potential: 900000, cameras: 3, alarms: 1, openSeconds: 40, gear: [{ buy: 20000 }] },
      }),
      entry('guide-debut-test', {
        kind: 'GUIDE',
        category: 'guide',
        nameEn: 'Beginner guide',
        nameFr: 'Guide du débutant',
        body: '## Premiers pas\nAchetez un sac plus grand avant votre premier braquage et gardez vos clés.',
        reliability: 'OFFICIAL',
      }),
      entry('vieux-test', {
        kind: 'TIP',
        category: 'tip',
        nameEn: 'Old tip',
        outdatedNote: 'Un correctif officiel a modifié cette règle.',
        body: '## Astuce\nLe sac vieux fonctionne ainsi.',
      }),
    ])
      await writeEntry(p, e, 'IMPORT', undefined, NOW);
  });

  it('recommande des armes dans le budget, cite ses sources et pose ses hypothèses', async () => {
    const a = await askAssistant({ prisma: p, now: () => NOW }, 'Quelle arme acheter avec 50 000 $ ?');
    expect(a.status).toBe('ANSWER');
    expect(a.intent).toBe('WEAPON_BUDGET');
    expect(a.tables[0]?.rows.length).toBe(3);
    expect(a.sources.map((s) => s.slug)).toContain('sniper-test');
    expect(a.assumptions.join(' ')).toMatch(/Dégâts par seconde/);
    expect(a.context.budget).toBe(50000);
    expect(a.engine).toBe('rules-v1');
  });
  it('garde le budget pour la question suivante', async () => {
    const d = { prisma: p, now: () => NOW };
    const a1 = await askAssistant(d, 'Quelle arme acheter avec 50 000 $ ?');
    const a2 = await askAssistant(d, 'Et pour combattre à longue distance ?', a1.context);
    expect(a2.status).toBe('ANSWER');
    expect(a2.tables[0]?.rows[0]?.slug).toBe('sniper-test');
    expect(a2.assumptions.join(' ')).toMatch(/50 000 \$/);
  });
  it('un budget trop bas ne produit aucune arme inventée', async () => {
    const a = await askAssistant({ prisma: p, now: () => NOW }, 'Quelle arme avec 100 $ ?');
    expect(a.tables.length === 0 || a.tables[0]!.rows.every((r) => r.slug !== 'sniper-test')).toBe(true);
  });
  it('demande une précision quand le budget manque', async () => {
    const a = await askAssistant({ prisma: p, now: () => NOW }, 'Quelle arme acheter ?');
    expect(a.status).toBe('CLARIFY');
    expect(a.clarify?.choices.length).toBeGreaterThan(0);
  });
  it('compare deux armes et reconnaît une faute de frappe', async () => {
    const a = await askAssistant({ prisma: p, now: () => NOW }, 'compare Rifle Test vs Snipr Test');
    expect(a.status).toBe('ANSWER');
    expect(a.tables[0]?.rows).toHaveLength(2);
  });
  it('estime les braquages sans inventer de taille d’équipe', async () => {
    const a = await askAssistant({ prisma: p, now: () => NOW }, 'Quel braquage à 3 joueurs ?');
    expect(a.status).toBe('ANSWER');
    expect(a.tables[0]?.columns).toContain('Par joueur');
    expect(a.assumptions.join(' ')).toMatch(/ne précise pas de taille d’équipe/);
    expect(a.assumptions.join(' ')).toMatch(/POTENTIEL/);
  });
  it('signale une fiche obsolète', async () => {
    const a = await askAssistant({ prisma: p, now: () => NOW }, 'astuce sac vieux');
    expect(a.warnings.join(' ')).toMatch(/correctif officiel/);
    expect(a.confidence).not.toBe('HIGH');
  });
  it('répond « pas de réponse fiable » hors sujet, sans rien inventer', async () => {
    const a = await askAssistant({ prisma: p, now: () => NOW }, 'recette de la tarte aux pommes');
    expect(a.status).toBe('NO_ANSWER');
    expect(a.sources).toHaveLength(0);
  });
  it('le fournisseur à règles déclare ne pas utiliser de modèle de langage', async () => {
    const prov = rulesProvider({ prisma: p, now: () => NOW });
    expect(prov.usesLanguageModel).toBe(false);
  });
});
