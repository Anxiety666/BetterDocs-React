import type { PrismaClient } from '@robrun/db';
import { RELIABILITY_LABELS_FR, type KnowledgeKind } from '../knowledge/constants';
import { fold, queryTerms } from '../knowledge/normalize';
import { searchKnowledge, searchPassages, type PassageHit, type SearchHit } from '../knowledge/service';
import { parseQuestion, nextContext } from './parse';
import {
  bodyStats,
  confidenceOf,
  findWarnings,
  heistRows,
  money,
  pickWeapons,
  rankHeists,
  statRows,
  titleOf,
  trustWeight,
  weaponRows,
  type WeaponRow,
} from './calc';
import {
  ENGINE_ID,
  type Answer,
  type AnswerSection,
  type AnswerSource,
  type AnswerTable,
  type AssistantContext,
  type EntryLite,
  type Intent,
  type ParsedQuestion,
} from './types';

export interface EngineDeps {
  prisma: PrismaClient;
  now?: () => Date;
}

const SELECT = {
  slug: true,
  kind: true,
  nameEn: true,
  nameFr: true,
  summary: true,
  body: true,
  data: true,
  reliability: true,
  outdatedNote: true,
  verifiedAt: true,
} as const;

async function loadKinds(prisma: PrismaClient, kinds: KnowledgeKind[]): Promise<EntryLite[]> {
  const rows = await prisma.knowledgeEntry.findMany({
    where: { status: 'PUBLISHED', kind: { in: kinds } },
    select: SELECT,
    orderBy: { slug: 'asc' },
  });
  return rows.map((r) => ({ ...r, data: (r.data as Record<string, unknown> | null) ?? null }));
}
async function loadSlugs(prisma: PrismaClient, slugs: string[]): Promise<EntryLite[]> {
  if (slugs.length === 0) return [];
  const rows = await prisma.knowledgeEntry.findMany({ where: { status: 'PUBLISHED', slug: { in: slugs } }, select: SELECT });
  return rows.map((r) => ({ ...r, data: (r.data as Record<string, unknown> | null) ?? null }));
}

const relLabel = (r: string): string => (RELIABILITY_LABELS_FR as Record<string, string | undefined>)[r] ?? r;
const fmt = (n: number | null, d = 0): string =>
  n === null ? '—' : n.toLocaleString('fr-FR', { maximumFractionDigits: d }).replace(/\s/g, ' ');

const INTENT_QUERY: Partial<Record<Intent, string>> = {
  POLICE: 'police',
  PRISON: 'prison',
  BASE: 'base',
  RESEARCH: 'recherche',
  BEGINNER: 'debutant',
  VEHICLE: 'vehicule',
  WEAPON_BUDGET: 'arme',
  HEIST_ADVICE: 'braquage',
  PROFIT: 'argent',
  STRATEGY: 'wipe debut',
  LOOT: 'butin',
  KEY_INFO: 'cle',
  MAP: 'carte',
  TIP: 'astuce',
  GUIDE: 'guide',
};

interface Ctx {
  p: ParsedQuestion;
  now: Date;
  used: Map<string, EntryLite>;
  sections: AnswerSection[];
  tables: AnswerTable[];
  assumptions: string[];
  followUps: string[];
  summary: string[];
  title: string;
}

function note(c: Ctx, e: EntryLite | undefined): void {
  if (e) c.used.set(e.slug, e);
}

function sourcesOf(used: Map<string, EntryLite>): AnswerSource[] {
  return [...used.values()].map((e) => ({
    slug: e.slug,
    title: titleOf(e),
    kind: e.kind,
    reliability: e.reliability,
    reliabilityLabel: relLabel(e.reliability),
    outdated: e.reliability === 'OUTDATED' || !!e.outdatedNote,
  }));
}

function assumptionsFromContext(p: ParsedQuestion): string[] {
  const out: string[] = [];
  if (p.fromContext.includes('budget') && p.budget !== undefined)
    out.push(`Budget repris de votre question précédente : ${money(p.budget)}.`);
  if (p.fromContext.includes('players') && p.players) out.push(`Équipe de ${p.players} joueur(s) reprise de votre question précédente.`);
  if (p.fromContext.includes('experience') && p.experience) out.push('Niveau d’expérience repris de votre question précédente.');
  if (p.fromContext.includes('wipePhase')) out.push('Moment du Wipe repris de votre question précédente.');
  if (p.fromContext.includes('range')) out.push('Préférence de portée reprise de votre question précédente.');
  return out;
}

function weaponTable(rows: WeaponRow[], caption: string): AnswerTable {
  return {
    caption,
    columns: ['Arme', 'Prix', 'Dégâts / tir', 'Portée*', 'Dégâts/s', 'Dégâts/s (rechargement inclus)', 'Dégâts/s pour 1 000 $'],
    rows: rows.map((r) => ({
      slug: r.slug,
      cells: [
        r.variants.length
          ? `${r.name} (+ ${r.variants.length} variante${r.variants.length > 1 ? 's' : ''} identique${r.variants.length > 1 ? 's' : ''})`
          : r.name,
        money(r.price),
        fmt(r.damage, 1),
        fmt(r.range),
        fmt(r.dps, 1),
        fmt(r.sustained, 1),
        fmt(r.valuePerK, 2),
      ],
    })),
  };
}

const WEAPON_FORMULA =
  'Dégâts par seconde = dégâts × projectiles × 1 000 ÷ délai entre deux tirs (ms) ; avec rechargement : un chargeur complet puis un rechargement. Valeurs de la base MetaForge, sans précision, recul ni munitions : indicatif, à confirmer en jeu. *Portée dans l’unité de la source.';

// ───────────────────────────── intentions « calcul »

async function weaponBudget(d: EngineDeps, c: Ctx): Promise<void> {
  const p = c.p;
  const entries = await loadKinds(d.prisma, ['WEAPON']);
  const rows = weaponRows(entries);
  if (rows.length === 0) return;
  const picks = pickWeapons(rows, p.budget, p.range);
  const bySlug = new Map(entries.map((e) => [e.slug, e]));
  if (picks.affordable.length === 0) {
    c.title = 'Aucune arme à ce prix';
    const cheapest = [...rows].sort((a, b) => a.price - b.price)[0];
    c.summary.push(`Aucune arme achetable de la base ne coûte ${p.budget !== undefined ? `moins de ${money(p.budget)}` : 'ce prix'}.`);
    if (cheapest) {
      c.summary.push(`La moins chère est « ${cheapest.name} » à ${money(cheapest.price)}.`);
      note(c, bySlug.get(cheapest.slug));
    }
    return;
  }
  const top = (r: WeaponRow | undefined, label: string): string | null => {
    if (!r) return null;
    note(c, bySlug.get(r.slug));
    return `${label} : « ${r.name} » (${money(r.price)}, ${fmt(r.sustained, 1)} dégâts/s rechargement inclus, portée ${fmt(r.range)}).`;
  };
  c.title = p.budget !== undefined ? `Quelle arme avec ${money(p.budget)} ?` : 'Comparatif des armes';
  const lines = [
    top(picks.bestDamage, 'Plus de dégâts soutenus'),
    top(picks.bestValue, 'Meilleur rapport dégâts / prix'),
    top(picks.bestRange, 'Plus longue portée'),
  ].filter((x): x is string => x !== null);
  c.sections.push({ heading: 'Les trois profils', lines });
  for (const r of picks.table) note(c, bySlug.get(r.slug));
  c.tables.push(
    weaponTable(
      picks.table,
      p.range === 'LONG'
        ? 'Armes triées par portée (budget respecté)'
        : p.range === 'SHORT'
          ? 'Armes triées par dégâts par seconde (combat rapproché)'
          : 'Armes triées par dégâts soutenus',
    ),
  );
  c.summary.push(
    picks.bestValue && picks.bestDamage
      ? `Avec ${p.budget !== undefined ? money(p.budget) : 'ce budget'}, « ${picks.bestDamage.name} » donne le plus de dégâts soutenus et « ${picks.bestValue.name} » le meilleur rapport dégâts/prix.`
      : 'Voici les armes correspondant au budget.',
  );
  if (picks.tooExpensive > 0 && p.budget !== undefined)
    c.sections.push({
      heading: 'Hors budget',
      lines: [`${picks.tooExpensive} arme(s) de la base dépassent ${money(p.budget)} et ne sont pas classées.`],
    });
  c.assumptions.push(WEAPON_FORMULA);
  if (p.budget === undefined) c.assumptions.push('Aucun budget indiqué : toutes les armes achetables sont comparées.');
  if (p.budget !== undefined) {
    // Reste de budget : protections et sacs, listés sans classement inventé.
    const pick = picks.bestValue ?? picks.bestDamage;
    if (pick) {
      const left = p.budget - pick.price;
      const armor = (await loadKinds(d.prisma, ['ARMOR'])).filter(
        (e) => typeof e.data?.buy === 'number' && e.data.buy > 0 && e.data.buy <= left,
      );
      if (armor.length > 0 && left > 0) {
        const cheapest = armor.sort((a, b) => (a.data!.buy as number) - (b.data!.buy as number)).slice(-4);
        c.sections.push({
          heading: `Avec les ${money(left)} restants (après « ${pick.name} »)`,
          lines: cheapest.map((e) => `« ${titleOf(e)} » : ${money(e.data!.buy as number)}`),
        });
        for (const e of cheapest) note(c, e);
      }
    }
  }
  c.followUps.push('Et pour combattre à longue distance ?', 'Et pour le combat rapproché ?', 'Compare ces armes entre elles');
}

async function vehicle(d: EngineDeps, c: Ctx): Promise<void> {
  const p = c.p;
  const all = await loadKinds(d.prisma, ['VEHICLE']);
  const rows = statRows(all);
  const byBudget = p.budget === undefined ? rows : rows.filter((r) => r.price !== null && r.price <= p.budget!);
  const nameHit = c.p.topic ? await resolveName(d, c.p.topic, ['VEHICLE']) : null;
  const named = nameHit ? all.filter((e) => e.slug === nameHit.slug) : [];
  const shown = named.length ? statRows(named) : byBudget;
  if (shown.length === 0) return;
  const bySlug = new Map(all.map((e) => [e.slug, e]));
  const cols = ['Top speed', 'Acceleration', 'Handling', 'Inventory rows', 'Cargo slots'];
  const colsFr = ['Vitesse max', 'Accélération', 'Tenue de route', 'Rangées d’inventaire', 'Emplacements de cargaison'];
  c.title = p.budget !== undefined ? `Véhicules à ${money(p.budget)} ou moins` : 'Véhicules';
  c.tables.push({
    caption: 'Véhicules (statistiques de la source, valeurs sans unité)',
    columns: ['Véhicule', 'Prix', ...colsFr],
    rows: [...shown]
      .sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity))
      .map((r) => ({
        slug: r.slug,
        cells: [r.name, r.price !== null ? money(r.price) : '—', ...cols.map((k) => fmt(r.stats[k] ?? null))],
      })),
  });
  for (const r of shown) note(c, bySlug.get(r.slug));
  const best = [...shown]
    .filter((r) => r.price && r.stats['Inventory rows'])
    .sort((a, b) => (b.stats['Inventory rows'] ?? 0) / (b.price ?? 1) - (a.stats['Inventory rows'] ?? 0) / (a.price ?? 1))[0];
  const fast = [...shown].sort((a, b) => (b.stats['Top speed'] ?? 0) - (a.stats['Top speed'] ?? 0))[0];
  const lines: string[] = [];
  if (fast?.stats['Top speed'] !== undefined)
    lines.push(`Le plus rapide : « ${fast.name} » (vitesse max ${fmt(fast.stats['Top speed'])}).`);
  if (best?.price)
    lines.push(
      `Le plus de rangées d’inventaire par dollar : « ${best.name} » (${fmt(best.stats['Inventory rows'] ?? null)} rangées pour ${money(best.price)}).`,
    );
  if (lines.length) c.sections.push({ heading: 'Repères', lines });
  c.summary.push(
    p.budget !== undefined
      ? `${shown.length} véhicule(s) coûtent ${money(p.budget)} ou moins.`
      : `${shown.length} véhicule(s) comparés d’après les statistiques de la base.`,
  );
  c.assumptions.push(
    'Les statistiques sont celles de la base d’objets, sans unité officielle : elles servent à comparer les véhicules entre eux.',
  );
  c.followUps.push('Quel véhicule transporte le plus de butin ?', 'Compare ces véhicules');
}

async function heists(d: EngineDeps, c: Ctx, safest: boolean): Promise<void> {
  const p = c.p;
  const all = await loadKinds(d.prisma, ['HEIST']);
  const rows = heistRows(all, p.players);
  const ranked = rankHeists(rows, { budget: p.budget, safest: safest || p.experience === 'BEGINNER' }).slice(0, 8);
  if (ranked.length === 0) return;
  const bySlug = new Map(all.map((e) => [e.slug, e]));
  for (const r of ranked) note(c, bySlug.get(r.slug));
  const beginnerOrder = safest || p.experience === 'BEGINNER';
  c.title = p.players ? `Braquages à ${p.players} joueur${p.players > 1 ? 's' : ''}` : 'Braquages';
  const withShare = p.players !== undefined;
  c.tables.push({
    caption: beginnerOrder ? 'Braquages triés du moins surveillé au plus surveillé' : 'Braquages triés par gain net estimé',
    columns: [
      'Braquage',
      'Butin potentiel',
      'Matériel (achat)',
      'Gain net estimé',
      ...(withShare ? ['Par joueur'] : []),
      'Caméras',
      'Alarmes',
      'Ouverture (s)',
    ],
    rows: ranked.map((r) => ({
      slug: r.slug,
      cells: [
        r.name,
        fmt(r.potential),
        r.gearCost
          ? `${money(r.gearCost)}${r.gearUnpriced ? ` + ${r.gearUnpriced} sans prix` : ''}`
          : r.gearUnpriced
            ? `${r.gearUnpriced} sans prix`
            : '0 $',
        r.net !== null ? money(r.net) : '—',
        ...(withShare ? [r.perPlayer !== null ? money(r.perPlayer) : '—'] : []),
        String(r.cameras),
        String(r.alarms),
        fmt(r.openSeconds),
      ],
    })),
  });
  const top = ranked[0];
  if (top)
    c.summary.push(
      `${beginnerOrder ? 'Le moins surveillé' : 'Le plus rentable sur le papier'} : « ${top.name} »${top.net !== null ? ` (gain net estimé ${money(top.net)})` : ''}.`,
    );
  c.assumptions.push(
    'Gain net estimé = butin POTENTIEL (maximum listé par la source, jamais garanti) − prix d’achat du matériel listé ; la revente et le temps ne sont pas comptés.',
  );
  if (p.players)
    c.assumptions.push(
      `La base ne précise pas de taille d’équipe idéale par braquage : la part par joueur est un simple partage égal entre ${p.players} joueur(s).`,
    );
  else c.assumptions.push('Nombre de joueurs non précisé : la part par joueur n’est pas calculée.');
  if (p.budget !== undefined) c.assumptions.push(`Seuls les braquages dont le matériel coûte ${money(p.budget)} ou moins sont retenus.`);
  c.followUps.push('Quel braquage pour un débutant ?', 'Quelles clés faut-il garder ?', 'Que contient le braquage le plus rentable ?');
}

// ───────────────────────────── recherche documentaire

function dedupePassages(hs: PassageHit[], max: number): PassageHit[] {
  const seen = new Set<string>();
  const out: PassageHit[] = [];
  for (const h of hs) {
    if (seen.has(h.slug)) continue;
    seen.add(h.slug);
    out.push(h);
    if (out.length >= max) break;
  }
  return out;
}

/** Un passage n'est retenu que s'il couvre plus de la moitié des mots du sujet (synonymes inclus) : pas de réponse « à peu près ». */
function coversText(text: string, topic: string): boolean {
  const words = fold(topic)
    .split(' ')
    .filter((w) => w.length >= 4);
  if (words.length === 0) return true;
  const hay = fold(text);
  const hit = words.filter((w) => queryTerms(w).expanded.some((x) => hay.includes(x))).length;
  return hit * 2 > words.length;
}
const covers = (h: PassageHit, topic: string): boolean => coversText(`${h.nameEn} ${h.nameFr ?? ''} ${h.heading} ${h.text}`, topic);

async function passagesFor(d: EngineDeps, c: Ctx, query: string, max = 3): Promise<PassageHit[]> {
  const raw = await searchPassages(d.prisma, query, 14, ['GUIDE', 'TIP', 'MECHANIC', 'GLOSSARY']);
  const hits = dedupePassages(
    raw.filter((h) => covers(h, c.p.topic)),
    max,
  );
  if (hits.length === 0) return [];
  const entries = await loadSlugs(
    d.prisma,
    hits.map((h) => h.slug),
  );
  const by = new Map(entries.map((e) => [e.slug, e]));
  const lines: string[] = [];
  for (const h of hits) {
    const e = by.get(h.slug);
    if (!e) continue;
    note(c, e);
    const text = h.text.replace(/\s+/g, ' ').trim();
    lines.push(`« ${titleOf(e)} » — ${h.heading ? `${h.heading} : ` : ''}${text.length > 380 ? `${text.slice(0, 377)}…` : text}`);
  }
  if (lines.length) c.sections.push({ heading: 'Ce que disent les fiches', lines });
  return hits;
}

async function relatedEntries(d: EngineDeps, c: Ctx, slugs: string[]): Promise<void> {
  if (slugs.length === 0) return;
  const rels = await d.prisma.knowledgeRelation.findMany({
    where: { OR: [{ from: { slug: { in: slugs } } }, { to: { slug: { in: slugs } } }] },
    select: {
      type: true,
      from: { select: { slug: true, nameEn: true, nameFr: true, status: true } },
      to: { select: { slug: true, nameEn: true, nameFr: true, status: true } },
    },
    take: 12,
  });
  const lines: string[] = [];
  const have = new Set(slugs);
  for (const r of rels) {
    if (r.from.status !== 'PUBLISHED' || r.to.status !== 'PUBLISHED') continue;
    const [a, b] = have.has(r.from.slug) ? [r.from, r.to] : [r.to, r.from];
    const verb =
      r.type === 'OPENS'
        ? 'ouvre'
        : r.type === 'REQUIRES'
          ? 'nécessite'
          : r.type === 'DROPS_IN'
            ? 'se trouve dans'
            : r.type === 'USES_AMMO'
              ? 'utilise comme munition'
              : 'est lié à';
    lines.push(have.has(r.from.slug) ? `« ${titleOf(a)} » ${verb} « ${titleOf(b)} »` : `« ${titleOf(b)} » ${verb} « ${titleOf(a)} »`);
  }
  if (lines.length) c.sections.push({ heading: 'Liens entre fiches', lines: [...new Set(lines)].slice(0, 6) });
}

async function resolveName(d: EngineDeps, name: string, kinds?: KnowledgeKind[]): Promise<SearchHit | null> {
  const hits = await searchKnowledge(d.prisma, name, { kinds, limit: 3 });
  const top = hits[0];
  return top && top.score >= 1 ? top : null;
}

async function compare(d: EngineDeps, c: Ctx): Promise<boolean> {
  const names = c.p.names.length >= 2 ? c.p.names : [];
  if (names.length < 2) return false;
  const hits: SearchHit[] = [];
  for (const n of names) {
    const h = await resolveName(d, n);
    if (h && !hits.some((x) => x.slug === h.slug)) hits.push(h);
  }
  if (hits.length < 2) return false;
  const entries = await loadSlugs(
    d.prisma,
    hits.map((h) => h.slug),
  );
  const ordered = hits.map((h) => entries.find((e) => e.slug === h.slug)).filter((e): e is EntryLite => !!e);
  for (const e of ordered) note(c, e);
  c.title = `Comparaison : ${ordered.map(titleOf).join(' / ')}`;
  const wRows = weaponRows(ordered);
  if (wRows.length === ordered.length) {
    c.tables.push(weaponTable(wRows, 'Comparaison des armes'));
    c.assumptions.push(WEAPON_FORMULA);
    const best = [...wRows].sort((a, b) => b.sustained - a.sustained)[0];
    const cheap = [...wRows].sort((a, b) => b.valuePerK - a.valuePerK)[0];
    if (best && cheap)
      c.summary.push(`« ${best.name} » inflige le plus de dégâts soutenus ; « ${cheap.name} » offre le meilleur rapport dégâts/prix.`);
  } else {
    const stats = ordered.map((e) => ({ e, s: bodyStats(e.body) }));
    const keys = [...new Set(stats.flatMap((x) => Object.keys(x.s)))].slice(0, 12);
    c.tables.push({
      caption: 'Caractéristiques comparées (source MetaForge)',
      columns: ['', ...ordered.map(titleOf)],
      rows: [
        { cells: ['Fiabilité', ...ordered.map((e) => relLabel(e.reliability))] },
        { cells: ['Achat', ...ordered.map((e) => (typeof e.data?.buy === 'number' ? money(e.data.buy) : '—'))] },
        { cells: ['Revente', ...ordered.map((e) => (typeof e.data?.sell === 'number' ? money(e.data.sell) : '—'))] },
        ...keys.map((k) => ({ cells: [k, ...stats.map((x) => fmt(x.s[k] ?? null))] })),
      ],
    });
    c.summary.push(`Comparaison de ${ordered.length} fiches d’après leurs caractéristiques chiffrées.`);
  }
  c.followUps.push(`Où trouver « ${titleOf(ordered[0]!)} » ?`, 'Quel est le meilleur rapport qualité/prix ?');
  return true;
}

async function itemInfo(d: EngineDeps, c: Ctx, kinds?: KnowledgeKind[]): Promise<boolean> {
  const q = c.p.topic || c.p.text;
  const hit = await resolveName(d, q, kinds);
  if (!hit) return false;
  // Une correspondance de nom approximative doit aussi recouvrir la question : pas de fiche « à peu près ».
  if (hit.score < 2 && !coversText(`${hit.nameEn} ${hit.nameFr ?? ''} ${hit.summary}`, c.p.topic)) return false;
  const [e] = await loadSlugs(d.prisma, [hit.slug]);
  if (!e) return false;
  note(c, e);
  c.title = titleOf(e);
  c.summary.push(e.summary);
  const dd = e.data ?? {};
  const facts: string[] = [];
  if (typeof dd.buy === 'number') facts.push(`Achat : ${money(dd.buy)}`);
  if (typeof dd.sell === 'number') facts.push(`Revente : ${money(dd.sell)}`);
  const ship = dd.shipment as { price?: number | null; tier?: string | null } | undefined;
  if (ship?.price) facts.push(`Via livraison (niveau ${ship.tier ?? '?'}) : ${money(ship.price)}`);
  if (typeof dd.note === 'string' && dd.note) facts.push(`Lieu documenté : ${dd.note}`);
  if (facts.length) c.sections.push({ heading: 'Chiffres', lines: facts });
  if (e.kind === 'HEIST') {
    const gear = Array.isArray(dd.gear) ? (dd.gear as { name?: string; role?: string; buy?: number | null }[]) : [];
    if (gear.length)
      c.sections.push({
        heading: 'Matériel listé',
        lines: gear
          .slice(0, 10)
          .map(
            (g) =>
              `${g.name ?? '?'}${g.role ? ` (${g.role})` : ''}${typeof g.buy === 'number' ? ` — achat ${money(g.buy)}` : ' — prix inconnu'}`,
          ),
      });
    const loot = Array.isArray(dd.possible) ? (dd.possible as string[]) : [];
    if (loot.length) c.sections.push({ heading: 'Butin possible', lines: [loot.slice(0, 25).join(', ')] });
    if (typeof dd.potential === 'number') c.assumptions.push('Le butin potentiel est le maximum listé par la source, jamais garanti.');
  }
  const w = weaponRows([e])[0];
  if (w) c.tables.push(weaponTable([w], 'Caractéristiques de l’arme'));
  if (w) c.assumptions.push(WEAPON_FORMULA);
  await relatedEntries(d, c, [e.slug]);
  if (e.body) {
    const para = e.body
      .split('\n')
      .filter((l) => l.trim() && !l.startsWith('#') && !l.startsWith('- '))
      .slice(0, 2)
      .join(' ');
    if (para) c.sections.push({ heading: 'Description', lines: [para.length > 500 ? `${para.slice(0, 497)}…` : para] });
  }
  c.followUps.push(`Compare « ${titleOf(e)} » avec une autre fiche`, `Où trouver « ${titleOf(e)} » ?`);
  return true;
}

// ───────────────────────────── orchestration

const NEEDS_BUDGET: Intent[] = ['WEAPON_BUDGET'];

function clarify(p: ParsedQuestion, question: string, choices: string[], ctx: AssistantContext): Answer {
  return {
    engine: ENGINE_ID,
    status: 'CLARIFY',
    intent: p.intent,
    title: 'Une précision, s’il vous plaît',
    summary: question,
    sections: [],
    tables: [],
    sources: [],
    assumptions: [],
    warnings: [],
    followUps: [],
    clarify: { question, choices },
    confidence: 'LOW',
    context: ctx,
  };
}

function noAnswer(p: ParsedQuestion, ctx: AssistantContext): Answer {
  return {
    engine: ENGINE_ID,
    status: 'NO_ANSWER',
    intent: p.intent,
    title: 'Pas de réponse fiable',
    summary:
      'Je ne trouve rien de fiable à ce sujet dans l’encyclopédie. Je préfère ne pas inventer : reformulez avec le nom d’un objet, d’un braquage ou d’une mécanique, ou consultez la recherche de l’encyclopédie.',
    sections: [],
    tables: [],
    sources: [],
    assumptions: [],
    warnings: [],
    followUps: ['Quels sont les conseils pour débuter ?', 'Quelle arme acheter avec 50 000 $ ?', 'Quel braquage pour un débutant ?'],
    confidence: 'LOW',
    context: ctx,
  };
}

/**
 * Répond à une question. Pipeline : analyse (règles) → récupération (recherche PostgreSQL + relations) → calculs déterministes →
 * composition par modèles de phrases. Rien n'est inventé : sans fiche exploitable, la réponse est « pas de réponse fiable ».
 */
export async function askAssistant(
  deps: EngineDeps,
  question: string,
  ctx: AssistantContext = {},
  opts: { forceIntent?: Intent } = {},
): Promise<Answer> {
  const now = (deps.now ?? (() => new Date()))();
  const p0 = parseQuestion(question, ctx);
  const p: ParsedQuestion = opts.forceIntent ? { ...p0, intent: opts.forceIntent, inherited: false } : p0;
  if (!p.text) return noAnswer(p, ctx);
  const c: Ctx = {
    p,
    now,
    used: new Map(),
    sections: [],
    tables: [],
    assumptions: assumptionsFromContext(p),
    followUps: [],
    summary: [],
    title: '',
  };

  if (NEEDS_BUDGET.includes(p.intent) && p.budget === undefined && !p.topic) {
    return clarify(
      p,
      'Quel est votre budget (en dollars du jeu) ?',
      ['10 000 $', '50 000 $', '100 000 $', '500 000 $'],
      nextContext(ctx, p, []),
    );
  }
  if (p.intent === 'COMPARE' && p.names.length < 2) {
    return clarify(
      p,
      'Quelles fiches voulez-vous comparer ? Donnez deux noms (par exemple « Fukurou Tensa vs Longhorn Van »).',
      [],
      nextContext(ctx, p, ctx.slugs ?? []),
    );
  }

  let done = false;
  switch (p.intent) {
    case 'WEAPON_BUDGET':
      if (p.budget !== undefined || !p.topic) {
        await weaponBudget(deps, c);
        done = c.tables.length > 0;
      }
      if (!done && p.topic) done = await itemInfo(deps, c, ['WEAPON', 'ARMOR', 'ITEM']);
      break;
    case 'COMPARE':
      done = await compare(deps, c);
      break;
    case 'VEHICLE':
      await vehicle(deps, c);
      done = c.tables.length > 0;
      break;
    case 'HEIST_ADVICE':
    case 'PROFIT':
    case 'STRATEGY':
      if (p.intent === 'HEIST_ADVICE' && p.topic) {
        const hit = await resolveName(deps, p.topic, ['HEIST']);
        if (hit) {
          done = await itemInfo(deps, c, ['HEIST']);
          break;
        }
      }
      await heists(deps, c, false);
      done = c.tables.length > 0;
      if (p.intent === 'STRATEGY' && p.budget !== undefined) {
        await weaponBudget(deps, c);
        await vehicle(deps, c);
        c.title = `Que faire avec ${money(p.budget)}${p.wipePhase === 'START' ? ' en début de Wipe' : ''} ?`;
        c.assumptions.push(
          'Aucune répartition du budget n’est imposée : chaque poste est chiffré séparément pour que vous arbitriez selon vos objectifs.',
        );
        done = true;
      }
      break;
    case 'KEY_INFO':
      done = await itemInfo(deps, c, ['KEY', 'ITEM']);
      break;
    case 'LOOT':
    case 'MAP':
      done = (await itemInfo(deps, c)) || done;
      break;
    case 'ITEM_INFO':
      done = await itemInfo(deps, c);
      break;
    case 'BASE':
    case 'BEGINNER':
    case 'GENERAL':
    case 'GUIDE':
    case 'POLICE':
    case 'PRISON':
    case 'RESEARCH':
    case 'TIP':
      break; // questions documentaires : passages de guides, astuces et mécaniques ci-dessous
  }

  // Récupération documentaire (toujours, pour sourcer et compléter) : guides, astuces, mécaniques.
  const ranks = INTENT_QUERY[p.intent];
  const docQuery = [p.topic, ranks].filter(Boolean).join(' ') || p.text.replace(/\d+/g, ' ');
  const passages = await passagesFor(deps, c, docQuery, done ? 2 : 4);
  if (!done && passages.length === 0) {
    const hit = await resolveName(deps, p.topic || p.text);
    if (hit && (await itemInfo(deps, c))) done = true;
  }
  if (!done && c.sections.length === 0 && c.tables.length === 0) return noAnswer(p, ctx);
  if (c.sections.length === 0 && c.tables.length === 0) return noAnswer(p, ctx);
  if (!c.sections.some((s) => s.heading === 'Liens entre fiches')) await relatedEntries(deps, c, [...c.used.keys()].slice(0, 3));

  const entries = [...c.used.values()];
  const warn = findWarnings(entries);
  const weights = entries.map((e) => Math.min(trustWeight(e.reliability, e.verifiedAt, now), e.outdatedNote ? 0.4 : 1));
  if (!c.title) c.title = c.sections.length ? 'Ce que dit l’encyclopédie' : 'Réponse';
  if (c.summary.length === 0) c.summary.push('Voici ce que l’encyclopédie documente sur ce sujet.');
  if (!c.followUps.length) c.followUps.push('Quels sont les conseils pour débuter ?', 'Quel braquage pour un débutant ?');
  return {
    engine: ENGINE_ID,
    status: 'ANSWER',
    intent: p.intent,
    title: c.title,
    summary: c.summary.join(' '),
    sections: c.sections,
    tables: c.tables,
    sources: sourcesOf(c.used),
    assumptions: c.assumptions,
    warnings: [...new Set(warn.map((w) => w.text))].slice(0, 6),
    followUps: [...new Set(c.followUps)].slice(0, 4),
    confidence: confidenceOf(weights),
    context: nextContext(ctx, p, [...c.used.keys()]),
  };
}
