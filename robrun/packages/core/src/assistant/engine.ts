import type { PrismaClient } from '@robrun/db';
import { RELIABILITY_LABELS_FR, type KnowledgeKind } from '../knowledge/constants';
import { fold, queryTerms } from '../knowledge/normalize';
import { searchKnowledge, searchPassages, type PassageHit, type SearchHit } from '../knowledge/service';
import { parseQuestion, nextContext, KNOWN_WORDS, FOLLOWUP_RE } from './parse';
import { correctTypos, unknownWords } from './typos';
import { GUARD_MESSAGES, guardQuestion } from './guard';
import { knowledgeReadiness } from '../knowledge/bootstrap';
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

import type { TextEncoder } from '../knowledge/embeddings';
import { withRelatedResources } from './related';
import { getSharedSemanticEncoder } from './semantic-shared';
import { withSemanticAssist, type SemanticThresholds } from './semantic-assist';

export interface EngineDeps {
  prisma: PrismaClient;
  now?: () => Date;
  /** Appelé (sans attendre) quand la base de connaissances est vide : le site et le bot y branchent l'initialisation automatique. */
  onEmpty?: () => void;
  /** Encodeur sémantique (phase 13.2) : absent ou en panne = moteur à règles seul, sans aucune différence visible. */
  semantic?: TextEncoder | null;
  semanticThresholds?: Partial<SemanticThresholds>;
}

// Stocké sur globalThis : Next.js peut charger ce module plusieurs fois (une copie par route) ; le crochet doit être partagé.
const hookStore = globalThis as unknown as { __robrunEmptyKnowledgeHook?: (() => void) | null };
/** Enregistre (une fois par processus : site ou bot) l'initialisation automatique déclenchée quand la base de connaissances est vide. */
export function setEmptyKnowledgeHook(fn: (() => void) | null): void {
  hookStore.__robrunEmptyKnowledgeHook = fn;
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
  /** Fiches du tour précédent quand la question est un suivi : leurs passages passent en premier. */
  anchorSlugs?: string[];
  /** Radicaux (5 lettres) du nom de la fiche suivie : les fiches voisines (« police » → « policiers ») sont favorisées. */
  anchorStems?: string[];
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
  const fastest = /\b(rapide|rapidement|vite|plus court|rapidite)\b/u.test(fold(p.text));
  const base = rankHeists(rows, { budget: p.budget, safest: safest || p.experience === 'BEGINNER' });
  const ranked = (fastest ? [...base].sort((a, b) => (a.openSeconds ?? 1e9) - (b.openSeconds ?? 1e9)) : base).slice(0, 8);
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
  return hit >= Math.min(2, Math.ceil(words.length / 2)) && hit * 3 >= words.length;
}
const covers = (h: PassageHit, topic: string): boolean => coversText(`${h.nameEn} ${h.nameFr ?? ''} ${h.heading} ${h.text}`, topic);

/** Pour ces intentions, le passage doit parler du sujet lui-même (police, prison, recherches) : pas de guide « à peu près ». */
const MUST_MENTION = new Set<Intent>(['PRISON', 'RESEARCH']);
const mentions = (h: PassageHit, word: string): boolean => {
  const hay = fold(`${h.nameEn} ${h.nameFr ?? ''} ${h.heading} ${h.text}`);
  return queryTerms(word).expanded.some((x) => hay.includes(x));
};

/**
 * Langage familier et SMS → forme courante (jamais lié à une question précise : table de vocabulaire générale).
 * Appliqué mot entier, après la correction des fautes.
 */
const FAMILIAR: Record<string, string> = {
  keuf: 'police',
  keufs: 'police',
  poulets: 'police',
  koi: 'quoi',
  kwa: 'quoi',
  pr: 'pour',
  pk: 'pourquoi',
  pcq: 'parce que',
  jfais: 'je fais',
  jfé: 'je fais',
  jpeux: 'je peux',
  jsuis: 'je suis',
  gun: 'arme',
  guns: 'armes',
  flingue: 'arme',
  flingues: 'armes',
  pétoire: 'arme',
  fric: 'argent',
  thune: 'argent',
  dargen: 'd’argent',
  dargent: 'd’argent',
  blanchimen: 'blanchiment',
  bcp: 'beaucoup',
  qq: 'quelques',
  tt: 'tout',
};
export function familiarize(text: string): string {
  return text
    .replace(/prot[eè]ge(?:nt)?\s+(?:le\s+|la\s+)?(?:mieux\s+)?(?:des?|contre\s+(?:les?|des?))\s+balles?/giu, 'meilleur gilet')
    .replace(/(?:gilet\s+)?pare[-\s]balles?/giu, 'gilet')
    .replace(/[\p{L}]+/gu, (w) => FAMILIAR[w.toLowerCase()] ?? w);
}

/** Suivi sans sujet propre : commence par « et… », contient un pronom (« il », « celui-là ») ou se réduit à un mot ou deux. */
function isFollowUpOfEntity(p: ParsedQuestion, question: string): boolean {
  const f = fold(question);
  return (
    FOLLOWUP_RE.test(f) || /\b(il|elle|ils|elles|lui|celui|celle|ceux|ca|cela)\b/u.test(f) || p.topic.split(' ').filter(Boolean).length <= 2
  );
}

/** Questions sur une caractéristique (« Combien de caméras ? ») : elles portent sur la fiche du tour précédent. */
const ATTRIBUTE_WORDS = new Set([
  'camera',
  'cameras',
  'alarme',
  'alarmes',
  'ouverture',
  'cle',
  'cles',
  'prix',
  'cout',
  'degats',
  'portee',
  'cadence',
  'butin',
  'materiel',
  'gain',
  'gains',
  'rapporte',
  'loot',
  'serrure',
  'joueurs',
  'joueur',
  'equipe',
]);
const FOLLOW_PRONOUNS = new Set(['celui', 'celle', 'ceux', 'celles', 'il', 'elle', 'ils', 'elles', 'lui']);
async function followAttribute(d: EngineDeps, c: Ctx, prev: string[]): Promise<boolean> {
  if (prev.length === 0) return false;
  const text = fold(c.p.text).split(' ').filter(Boolean);
  const pronoun = FOLLOWUP_RE.test(fold(c.p.text)) || text.some((w) => FOLLOW_PRONOUNS.has(w));
  const words = fold(c.p.topic).split(' ').filter(Boolean);
  const onlyAttributes = words.length > 0 && words.every((w) => ATTRIBUTE_WORDS.has(w));
  // « Combien de joueurs faut-il pour celui-là ? » : un pronom renvoie à la fiche précédente et la question porte sur une de ses caractéristiques.
  const pronounAttribute =
    pronoun && text.some((w) => ATTRIBUTE_WORDS.has(w)) && words.every((w) => ATTRIBUTE_WORDS.has(w) || FOLLOW_PRONOUNS.has(w));
  if (!onlyAttributes && !pronounAttribute) return false;
  const e = (await loadSlugs(d.prisma, prev)).find((x) => x.kind === 'HEIST' || x.kind === 'WEAPON' || x.kind === 'VEHICLE');
  return e ? itemInfo(d, c, undefined, e.slug) : false;
}

/** Police et prison : les fiches dont le NOM porte le sujet (peine, arrestation, évasion, police) passent avant un guide qui n'en parle qu'en passant. */
const SLUG_TOPIC: Partial<Record<Intent, RegExp>> = {
  PRISON: /peine|prison|evasion|arrest|jail/u,
  POLICE: /police|arrest|peine|wanted|corrupt|pot-de-vin|confisc/u,
  KEY_INFO: /(?:^|-)cles?(?:-|$)|keycard|decodeur/u,
};
/** Mots trop courants pour désigner une fiche à eux seuls. */
/** Demande d'une valeur chiffrée précise : jamais de fiche « approchante » choisie sur son seul titre. */
const QUANTITY_RE = /\b(taux|pourcentage|probabilite|chances?|exact|exacte|exactement|combien de temps)\b/u;
/** Intentions documentaires : seules à choisir une fiche d'après un mot de son identifiant (les autres passent par les tableaux et noms). */
const TITLE_BOOST_INTENTS = new Set<Intent>([
  'GENERAL',
  'GUIDE',
  'BEGINNER',
  'STRATEGY',
  'TIP',
  'POLICE',
  'PRISON',
  'BASE',
  'RESEARCH',
  'KEY_INFO',
]);
const GENERIC_WORDS = new Set([
  // trop présents dans les identifiants pour désigner une fiche précise
  'braquage',
  'braquages',
  'armes',
  'vehicule',
  'vehicules',
  'police',
  'banque',
  'joueurs',
  'joueur',
  'argent',
  'equipement',
  'debutant',
  'debute',
  // demande d'une valeur exacte : jamais de fiche « approchante »
  'exact',
  'exacte',
  'exactement',
  'pourcentage',
  'probabilite',
  'precis',
  'precise',
  'precisement',
  'quelle',
  'quelles',
  'faire',
  'comment',
  'quand',
  'combien',
  'pourquoi',
  'jouer',
  'avoir',
  'peut',
  'faut',
]);

async function passagesFor(d: EngineDeps, c: Ctx, query: string, max = 3): Promise<PassageHit[]> {
  // Mots de la question (≥ 6 lettres) présents dans l'identifiant d'une fiche (« erreurs » → guide-erreurs-courantes) : la fiche porte sur ce sujet.
  const qWords =
    QUANTITY_RE.test(fold(c.p.text)) || !TITLE_BOOST_INTENTS.has(c.p.intent)
      ? []
      : fold(c.p.text)
          .split(' ')
          .filter((w) => w.length >= 6 && !GENERIC_WORDS.has(w));
  const raw = await searchPassages(d.prisma, query, 20, ['GUIDE', 'TIP', 'MECHANIC', 'GLOSSARY']);
  // Fiches dont l'identifiant reprend un mot de la question (« erreurs » → guide-erreurs-courantes) : ajoutées aux candidates.
  const own = qWords;
  if (c.anchorSlugs?.length) {
    const prior = await loadSlugs(d.prisma, c.anchorSlugs);
    const name = prior[0] ? (prior[0].nameFr ?? prior[0].nameEn) : '';
    if (name)
      for (const h of await searchPassages(d.prisma, `${name} ${c.p.topic}`.trim(), 12, ['GUIDE', 'TIP', 'MECHANIC', 'GLOSSARY']))
        if (c.anchorSlugs.includes(h.slug) || c.anchorStems?.some((w) => h.slug.includes(w))) raw.push(h);
    for (const h of await searchPassages(d.prisma, name, 6, ['GUIDE', 'TIP', 'MECHANIC', 'GLOSSARY']))
      if (c.anchorSlugs.includes(h.slug)) raw.push(h);
  }
  if (own.length) {
    const extra = await searchPassages(d.prisma, own.join(' '), 10, ['GUIDE', 'TIP', 'MECHANIC', 'GLOSSARY']);
    for (const h of extra)
      if (own.some((w) => h.slug.includes(w)) && !raw.some((r) => r.slug === h.slug && r.heading === h.heading)) raw.push(h);
  }
  const topicWords = fold(c.p.topic)
    .split(' ')
    .filter((w) => w.length >= 4);
  const slugRe = SLUG_TOPIC[c.p.intent];
  const slugBoost = (slug: string): number =>
    (slugRe?.test(slug) ? 2 : 0) +
    (c.anchorSlugs?.includes(slug) ? 4 : 0) +
    (c.anchorStems?.some((w) => slug.includes(w)) ? 3 : 0) +
    (qWords.some((w) => slug.includes(w)) ? 3 : 0);
  const score = (h: PassageHit) => {
    const hay = fold(`${h.nameEn} ${h.nameFr ?? ''} ${h.heading} ${h.text}`);
    return topicWords.filter((w) => queryTerms(w).expanded.some((x) => hay.includes(x))).length + slugBoost(h.slug);
  };
  const hits = dedupePassages(
    raw
      .filter((h) => slugBoost(h.slug) > 0 || covers(h, c.p.topic))
      .filter((h) => !MUST_MENTION.has(c.p.intent) || mentions(h, INTENT_QUERY[c.p.intent] ?? ''))
      .map((h, i) => ({ h, i, n: score(h) }))
      .sort((a, b) => b.n - a.n || a.i - b.i)
      .map((x) => x.h),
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

/** Lacunes CONNUES de l'encyclopédie : sujets que le jeu ne documente pas (ou que l'assistant ne doit pas deviner). Réponse honnête plutôt qu'approximation. */
const KNOWN_GAPS: RegExp[] = [
  /\bprix (?:du|d un|de la) wipe\b/u,
  /\b(?:tresor|butin|coffre|objet)s? (?:cache|secret|enfoui)s?\b/u,
  /\bdate (?:exacte )?(?:du|de la) (?:prochain|prochaine) (?:wipe|reset)\b/u,
  /\b(?:meilleur|premier|top)e? (?:joueur|clan)s? (?:du|de|sur le) (?:serveur|jeu)\b/u,
  /\b(?:sortir|sortie|disponible|version|portage)\b.*\b(?:console|ps4|ps5|xbox|switch|mobile|android|ios)\b/u,
];
const knownGap = (text: string): boolean => KNOWN_GAPS.some((r) => r.test(fold(text)));

const GENERIC_ENTRY_WORDS = new Set([
  'guide',
  'comment',
  'quel',
  'quelle',
  'quels',
  'quelles',
  'faire',
  'fonctionne',
  'fonctionnement',
  'jeu',
  'avec',
  'pour',
  'dans',
  'plus',
  'choisir',
  'existe',
  'peut',
  'mais',
  'sont',
  'cette',
  'comme',
  'entre',
  'veux',
  'veut',
  'pendant',
  'apres',
  'avant',
  'tout',
  'tous',
  'mode',
]);
const stem = (w: string): string => (w.length > 4 ? w.replace(/(?:s|x)$/u, '') : w);

/** Fiches (guides, mécaniques, protections) dont le NOM correspond aux mots de la question (synonymes inclus) : passe avant la recherche plein texte. */
async function entriesByName(d: EngineDeps, c: Ctx): Promise<boolean> {
  const words = fold(c.p.topic || c.p.text)
    .split(' ')
    .filter((w) => w.length >= 4 && !GENERIC_ENTRY_WORDS.has(w) && !/^\d+$/u.test(w));
  if (words.length === 0) return false;
  const rows = await loadKinds(d.prisma, ['GUIDE', 'MECHANIC', 'ARMOR']);
  const scored = rows
    .map((e) => {
      const nameWords = new Set(
        fold(`${e.slug.replace(/-/gu, ' ')} ${e.nameEn} ${e.nameFr ?? ''}`)
          .split(' ')
          .map(stem),
      );
      const base = words.filter((w) => queryTerms(w).expanded.some((x) => nameWords.has(stem(x)))).length;
      // Police et prison : la fiche dont le nom porte le sujet accompagne celle qui n'en parle que dans son titre.
      const hit = base > 0 && SLUG_TOPIC[c.p.intent]?.test(e.slug) ? base + 1 : base;
      return { e, hit };
    })
    .filter((x) => x.hit > 0)
    .sort((a, b) => b.hit - a.hit || a.e.slug.localeCompare(b.e.slug));
  if (scored.length === 0) return false;
  const best = scored[0]!.hit;
  // Les mots de la question doivent être couverts en majorité par le nom de la fiche (pas de correspondance isolée sur un mot courant).
  if (best * 2 < words.length && best < 2) return false;
  const picked = scored.filter((x) => x.hit === best).slice(0, 4);
  const lines: string[] = [];
  for (const { e } of picked) {
    note(c, e);
    const text = (e.summary || (e.body ?? '').replace(/^#.*$/gmu, '').replace(/\s+/gu, ' ').trim()).trim();
    const price = typeof e.data?.buy === 'number' ? ` (${money(e.data.buy)})` : '';
    lines.push(`« ${titleOf(e)} »${price} — ${text.length > 420 ? `${text.slice(0, 417)}…` : text}`);
  }
  c.sections.push({ heading: picked.length > 1 ? 'Fiches correspondantes' : 'Ce que dit la fiche', lines });
  return true;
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

/**
 * Nom EXACT d'une fiche (casse, accents et ponctuation ignorés) : « Cottage No. 4 » est la fiche n° 4, jamais la n° 3 « à peu près ».
 * Utilisé en premier : la valeur choisie dans l'autocomplétion d'une commande retrouve toujours sa fiche.
 */
async function exactEntry(d: EngineDeps, text: string, kinds?: KnowledgeKind[]): Promise<SearchHit | null> {
  const want = fold(text);
  if (want.length < 3) return null;
  const rows = await d.prisma.knowledgeEntry.findMany({
    where: { status: 'PUBLISHED', ...(kinds ? { kind: { in: kinds } } : {}) },
    select: { slug: true, nameEn: true, nameFr: true, summary: true },
  });
  const hit = rows.find((r) => fold(r.nameEn) === want || (r.nameFr !== null && fold(r.nameFr) === want));
  return hit ? ({ slug: hit.slug, score: 9, nameEn: hit.nameEn, nameFr: hit.nameFr, summary: hit.summary } as SearchHit) : null;
}

async function resolveName(d: EngineDeps, name: string, kinds?: KnowledgeKind[]): Promise<SearchHit | null> {
  const exact = await exactEntry(d, name, kinds);
  if (exact) return exact;
  const hits = await searchKnowledge(d.prisma, name, { kinds, limit: 3 });
  const top = hits[0];
  return top && top.score >= 1 ? top : null;
}

const GENERIC_NAME_WORDS = new Set(['store', 'shop', 'the', 'of', 'mk1', 'mk2', 'mk3', 'no', 'looty', 'bay']);
/** Tous les mots caractéristiques du nom de la fiche figurent dans la question (synonymes inclus) : évite « Sunny Beach » → la mauvaise boutique. */
function nameCovered(h: SearchHit, text: string): boolean {
  const q = new Set([...queryTerms(text).expanded, ...fold(text).split(' ')]);
  const words = fold(h.nameEn)
    .split(' ')
    .filter((w) => w.length >= 2 && !GENERIC_NAME_WORDS.has(w));
  return words.length > 0 && words.every((w) => q.has(w) || [...q].some((x) => x.length >= 4 && w.startsWith(x)));
}

/**
 * Retrouve une fiche dont le NOM est contenu dans la question, même entourée d'autres mots (« quelles clés servent au Grand Hôtel et où… ») :
 * essaie les suites de mots les plus longues d'abord. Un nom de deux mots ou plus doit correspondre fortement (nom exact ou contenu).
 */
async function resolveLoose(d: EngineDeps, text: string, kinds?: KnowledgeKind[]): Promise<SearchHit | null> {
  const words = queryTerms(text).words.slice(0, 12);
  const tried = new Set<string>();
  for (let n = Math.min(4, words.length); n >= 2; n--) {
    for (let i = 0; i + n <= words.length; i++) {
      const phrase = words.slice(i, i + n).join(' ');
      if (tried.has(phrase)) continue;
      tried.add(phrase);
      const hits = await searchKnowledge(d.prisma, phrase, { kinds, limit: 5 });
      const ok = hits.find((h) => h.score >= 1 && nameCovered(h, text));
      if (ok) return ok;
    }
  }
  // Un seul mot (« la banque ») : accepté seulement si UNE fiche a tous ses mots caractéristiques dans la question.
  for (const w of words.filter((x) => x.length >= 4)) {
    const covered = (await searchKnowledge(d.prisma, w, { kinds, limit: 6 })).filter((h) => h.score >= 1 && nameCovered(h, text));
    if (covered.length === 1) return covered[0]!;
  }
  return null;
}

/** Plusieurs fiches de même famille (ex. trois supérettes) : tableau de braquages au lieu d'une fiche arbitraire. */
async function heistFamily(d: EngineDeps, c: Ctx, text: string): Promise<boolean> {
  const hits = (await searchKnowledge(d.prisma, queryTerms(text).words.join(' '), { kinds: ['HEIST'], limit: 6 })).filter(
    (h) => h.score >= 0.4,
  );
  if (hits.length === 0) return false;
  const top = hits[0]!;
  const family = hits.filter((h) => h.score >= top.score * 0.75);
  if (family.length < 2) return itemInfo(d, c, undefined, top.slug);
  const entries = await loadSlugs(
    d.prisma,
    family.map((h) => h.slug),
  );
  for (const e of entries) note(c, e);
  const rows = rankHeists(heistRows(entries, c.p.players), { budget: undefined, safest: false });
  c.title = 'Braquages correspondants';
  c.tables.push({
    caption: 'Fiches correspondant à votre question',
    columns: ['Braquage', 'Butin potentiel', 'Gain net estimé', 'Caméras', 'Alarmes', 'Ouverture (s)'],
    rows: rows.map((r) => ({
      slug: r.slug,
      cells: [r.name, fmt(r.potential), r.net !== null ? money(r.net) : '—', String(r.cameras), String(r.alarms), fmt(r.openSeconds)],
    })),
  });
  c.summary.push(`${rows.length} braquages portent ce nom : précisez le lieu pour le détail d'une fiche.`);
  c.assumptions.push('Gain net estimé = butin POTENTIEL (maximum listé par la source, jamais garanti) − prix d’achat du matériel listé.');
  return true;
}

/** « Tous les types de clés » : aperçu par famille (Room Key, Safe Key…) quand aucune clé précise n'est demandée. */
async function keyOverview(d: EngineDeps, c: Ctx): Promise<boolean> {
  const keys = await loadKinds(d.prisma, ['KEY']);
  if (keys.length === 0) return false;
  const byName = new Map<string, EntryLite[]>();
  for (const k of keys) byName.set(k.nameEn, [...(byName.get(k.nameEn) ?? []), k]);
  for (const k of [...byName.values()].map((v) => v[0]!).slice(0, 6)) note(c, k);
  c.title = 'Les types de clés du jeu';
  c.sections.push({
    heading: 'Familles de clés',
    lines: [...byName.entries()].map(
      ([name, list]) => `${name} — ${list.length} fiche${list.length > 1 ? 's' : ''} (ex. « ${titleOf(list[0]!)} »)`,
    ),
  });
  c.summary.push(`${keys.length} clés sont documentées, réparties en ${byName.size} familles.`);
  c.followUps.push('À quoi sert la Yacht Key ?', 'Quelles clés pour le Grand Hôtel ?');
  return true;
}

/** Clés d'une famille (« clé de coffre » → toutes les clés de coffre) quand aucune fiche n'est nommée précisément. */
async function keyFamily(d: EngineDeps, c: Ctx): Promise<boolean> {
  const hits = (await searchKnowledge(d.prisma, queryTerms(c.p.topic || c.p.text).words.join(' '), { kinds: ['KEY'], limit: 8 })).filter(
    (h) => h.score > 0,
  );
  if (hits.length === 0) return false;
  const entries = await loadSlugs(
    d.prisma,
    hits.map((h) => h.slug),
  );
  for (const e of entries) note(c, e);
  c.title = 'Clés correspondantes';
  c.sections.push({ heading: 'Clés', lines: entries.slice(0, 8).map((e) => `${titleOf(e)} — ${e.summary}`) });
  c.summary.push(`${entries.length} clé(s) de la base correspondent ; ouvrez une fiche pour son usage et ses lieux documentés.`);
  c.followUps.push('Quels braquages exigent des clés ?');
  return true;
}

async function compare(d: EngineDeps, c: Ctx, prevSlugs: string[] = []): Promise<boolean> {
  const names = c.p.names.length >= 2 ? c.p.names : [];
  const hits: SearchHit[] = [];
  for (const n of names) {
    const h = await resolveName(d, n);
    if (h && !hits.some((x) => x.slug === h.slug)) hits.push(h);
  }
  // « Laquelle pour 100 000 $ ? » : on reprend les fiches comparées au tour précédent.
  if (hits.length < 2 && names.length < 2 && prevSlugs.length >= 2)
    for (const slug of prevSlugs.slice(0, 4)) hits.push({ slug, score: 9 } as SearchHit);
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
  if (c.p.budget !== undefined) {
    const budget = c.p.budget;
    const priced = ordered.filter((e) => typeof e.data?.buy === 'number');
    const within = priced.filter((e) => (e.data!.buy as number) <= budget).map(titleOf);
    const over = priced.filter((e) => (e.data!.buy as number) > budget).map(titleOf);
    if (priced.length > 0)
      c.summary.push(
        `Avec ${money(budget)} : ${within.length ? `achetable${within.length > 1 ? 's' : ''} → ${within.join(', ')}` : 'aucune de ces fiches n’est achetable'}${over.length ? ` ; hors budget → ${over.join(', ')}` : ''}.`,
      );
  }
  c.followUps.push(`Où trouver « ${titleOf(ordered[0]!)} » ?`, 'Quel est le meilleur rapport qualité/prix ?');
  return true;
}

async function itemInfo(d: EngineDeps, c: Ctx, kinds?: KnowledgeKind[], forcedSlug?: string): Promise<boolean> {
  let hit: SearchHit | null;
  if (forcedSlug) {
    hit = { slug: forcedSlug, score: 9 } as SearchHit;
  } else {
    const q = c.p.topic || c.p.text;
    hit = (await exactEntry(d, c.p.text, kinds)) ?? (await resolveName(d, q, kinds));
    if (!hit) return false;
    // Une correspondance de nom approximative doit aussi recouvrir la question : pas de fiche « à peu près ».
    if (hit.score < 2 && !coversText(`${hit.nameEn} ${hit.nameFr ?? ''} ${hit.summary}`, c.p.topic)) return false;
  }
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

/** Nom d'une fiche cité presque tel quel dans la question (arme, braquage, véhicule, clé…) : prioritaire sur les passages de guides. */
async function strongName(d: EngineDeps, c: Ctx): Promise<SearchHit | null> {
  const candidates = [...new Set([c.p.topic, queryTerms(c.p.text).words.join(' ')].filter((x) => x.length >= 3))];
  const kinds: KnowledgeKind[] = ['WEAPON', 'HEIST', 'VEHICLE', 'KEY', 'ARMOR', 'ITEM'];
  const whole = await exactEntry(d, c.p.text, kinds);
  if (whole) return whole;
  for (const q of candidates) {
    const hit = await resolveName(d, q, kinds);
    if (hit && hit.score >= 2.5 && nameCovered(hit, c.p.text)) return hit;
  }
  return resolveLoose(d, c.p.text, kinds);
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
async function askCore(
  deps: EngineDeps,
  question: string,
  ctx: AssistantContext = {},
  opts: { forceIntent?: Intent } = {},
): Promise<Answer> {
  const now = (deps.now ?? (() => new Date()))();
  const refused = guardQuestion(question);
  if (refused) {
    const base = noAnswer(parseQuestion('', ctx), ctx);
    return { ...base, title: 'Hors du périmètre de l’assistant', summary: GUARD_MESSAGES[refused] };
  }
  if (knownGap(question)) return { ...noAnswer(parseQuestion('', ctx), ctx), knownGap: true };
  const fixed = await correctTypos(deps.prisma, question, KNOWN_WORDS, now.getTime());
  fixed.text = fixed.text.replace(
    /\b(gun shop|equipment store|jewelry store|electronics store|armurerie|bijouterie)\s+(est|ouest)\b/giu,
    (_m, a: string, b: string) => `${a} ${b.toLowerCase() === 'est' ? 'east' : 'west'}`,
  );
  fixed.text = familiarize(fixed.text);
  const p0 = parseQuestion(fixed.text, ctx);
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

  if (
    p.intent === 'GENERAL' &&
    !p.inherited &&
    !p.topic &&
    p.names.length === 0 &&
    p.budget === undefined &&
    p.players === undefined &&
    // Suivi (« Où est-il ? », « Combien de joueurs faut-il ? ») : le sujet est celui de la réponse précédente, pas de précision à demander.
    !(ctx.slugs?.length && fold(question).split(' ').length >= 2)
  ) {
    return clarify(
      p,
      'Sur quel sujet voulez-vous des informations ? Donnez le nom d’une arme, d’un braquage, d’une clé ou d’une mécanique du jeu.',
      ['Quelle arme acheter avec 50 000 $ ?', 'Quel braquage pour un débutant ?', 'Comment fonctionne la police ?'],
      nextContext(ctx, p, []),
    );
  }
  // Pronom de suivi (« qu'est-ce qu'il achète ? ») : la question porte sur le sujet précédent, pas sur un comparatif chiffré.
  if (
    ctx.slugs?.length &&
    p.budget === undefined &&
    /\b(il|elle|lui|celui|celle)\b/u.test(fold(question)) &&
    ['WEAPON_BUDGET', 'VEHICLE', 'LOOT', 'MAP'].includes(p.intent)
  )
    p.intent = 'GENERAL';
  if (NEEDS_BUDGET.includes(p.intent) && p.budget === undefined && p.players === undefined && !p.topic) {
    return clarify(
      p,
      'Quel est votre budget (en dollars du jeu) ?',
      ['10 000 $', '50 000 $', '100 000 $', '500 000 $'],
      nextContext(ctx, p, []),
    );
  }
  if (p.intent === 'COMPARE' && p.names.length < 2 && (ctx.slugs?.length ?? 0) < 2) {
    return clarify(
      p,
      'Quelles fiches voulez-vous comparer ? Donnez deux noms (par exemple « Fukurou Tensa vs Longhorn Van »).',
      [],
      nextContext(ctx, p, ctx.slugs ?? []),
    );
  }

  let done = false;
  let byName = false;
  switch (p.intent) {
    case 'WEAPON_BUDGET': {
      // Une arme nommée (« Caractéristiques du SR Reaper Mk3 ») passe avant le comparatif par budget.
      const named = p.budget === undefined ? await strongName(deps, c) : null;
      if (named) {
        done = await itemInfo(deps, c, undefined, named.slug);
        byName = done;
      } else {
        await weaponBudget(deps, c);
        done = c.tables.length > 0;
      }
      if (!done && p.topic) done = await itemInfo(deps, c, ['WEAPON', 'ARMOR', 'ITEM']);
      break;
    }
    case 'COMPARE':
      done = await compare(deps, c, ctx.slugs ?? []);
      break;
    case 'VEHICLE':
      await vehicle(deps, c);
      done = c.tables.length > 0;
      break;
    case 'HEIST_ADVICE':
    case 'PROFIT':
    case 'STRATEGY': {
      if ((p.intent === 'HEIST_ADVICE' || p.intent === 'PROFIT') && p.topic) {
        // Un nom de lieu inconnu ne doit jamais produire un classement général « à peu près » : sans fiche, pas de réponse chiffrée.
        const strong = await strongName(deps, c);
        if (strong) done = await itemInfo(deps, c, undefined, strong.slug);
        else done = await heistFamily(deps, c, p.topic);
        byName = done;
      }
      // « Que faire dans la première heure ? » : question de démarrage (guides), pas un classement de braquages.
      const startOnly = p.intent === 'STRATEGY' && p.budget === undefined && !/braqu|heist|rentab|butin|gain|argent/u.test(fold(p.text));
      if (!done && !startOnly) {
        await heists(deps, c, false);
        done = c.tables.length > 0;
      }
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
    }
    case 'KEY_INFO': {
      // « Quelles clés faut-il ? » après un braquage : on reprend la fiche du braquage du tour précédent.
      const prevHeist =
        !p.topic && ctx.slugs?.length ? (await loadSlugs(deps.prisma, ctx.slugs)).find((e) => e.kind === 'HEIST') : undefined;
      done = prevHeist ? await itemInfo(deps, c, undefined, prevHeist.slug) : await itemInfo(deps, c, ['KEY', 'ITEM', 'HEIST']);
      if (!done) done = await keyFamily(deps, c);
      if (!done && /\b(tous|toutes|types?|liste|familles?)\b/u.test(fold(p.text))) done = await keyOverview(deps, c);
      break;
    }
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
  let docQuery = [p.topic, ranks].filter(Boolean).join(' ') || p.text.replace(/\d+/g, ' ');
  // Question de suivi (« Et le matériel nécessaire ? », « Qu’est-ce qu’il achète ? ») sans nom propre : elle porte sur la fiche du tour précédent.
  if (!done && p.intent !== 'COMPARE' && ctx.slugs?.length && isFollowUpOfEntity(p, question)) {
    const prior = await loadSlugs(deps.prisma, ctx.slugs);
    const anchor = prior.find((e) => e.kind !== 'GUIDE' && e.kind !== 'TIP' && e.kind !== 'MECHANIC') ?? prior[0];
    if (anchor && !(await strongName(deps, c))) {
      docQuery = `${anchor.nameFr ?? anchor.nameEn} ${docQuery}`;
      c.anchorSlugs = [anchor.slug];
      c.anchorStems = fold(`${anchor.nameFr ?? anchor.nameEn}`)
        .split(' ')
        .filter((w) => w.length >= 5)
        .map((w) => w.slice(0, 5));
      c.assumptions.push(`Question comprise comme portant sur « ${anchor.nameFr ?? anchor.nameEn} » (sujet de votre question précédente).`);
    }
  }
  if (!done && p.intent !== 'COMPARE' && (await followAttribute(deps, c, ctx.slugs ?? []))) {
    done = true;
    byName = true;
  }
  if (!done && p.intent !== 'COMPARE') {
    const named = await strongName(deps, c);
    if (named) {
      done = await itemInfo(deps, c, undefined, named.slug);
      byName = done;
    }
  }
  if (!done && ['GENERAL', 'GUIDE', 'POLICE', 'PRISON', 'BASE', 'BEGINNER', 'ITEM_INFO'].includes(p.intent) && !p.inherited) {
    done = await entriesByName(deps, c);
    byName = done;
  }
  const passages = await passagesFor(deps, c, docQuery, done ? 2 : 4);
  if (!done && passages.length === 0) {
    const hit = await resolveName(deps, p.topic || p.text);
    if (hit && (await itemInfo(deps, c))) done = true;
  }
  if (!done && c.sections.length === 0 && c.tables.length === 0) return noAnswer(p, ctx);
  if (c.sections.length === 0 && c.tables.length === 0) return noAnswer(p, ctx);
  // Un mot inconnu de toute l'encyclopédie (« château », « élection ») : la réponse ne porterait pas sur ce que l'on demande.
  if (!p.inherited && (await unknownWords(deps.prisma, fixed.text, KNOWN_WORDS, now.getTime())).length > 0 && !byName)
    return noAnswer(p, ctx);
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

const VAGUE =
  /^(aide(-| )?moi|explique(-moi)?|je fais quoi|que faire|help|et (celui|celle|ceux)(-| )(l[àa]|ci)|et (ça|ca)|donne(-moi)? (un )?(conseil|truc)s?)\s*[?!.]*$/i;
export function isContentless(question: string, ctx: AssistantContext): boolean {
  if (ctx.slugs?.length) return false;
  return VAGUE.test(question.trim());
}

export async function askAssistant(
  deps: EngineDeps,
  question: string,
  ctx: AssistantContext = {},
  opts: { forceIntent?: Intent } = {},
): Promise<Answer> {
  const now = (deps.now ?? (() => new Date()))();
  const ready = await knowledgeReadiness(deps.prisma, now.getTime());
  if (ready === 'EMPTY' || ready === 'NO_INDEX') {
    (deps.onEmpty ?? hookStore.__robrunEmptyKnowledgeHook)?.();
    const base = noAnswer(parseQuestion('', ctx), ctx);
    return {
      ...base,
      title: ready === 'EMPTY' ? 'Encyclopédie en cours d’initialisation' : 'Index de recherche en cours de reconstruction',
      summary:
        ready === 'EMPTY'
          ? 'L’encyclopédie ROB RUN n’a pas encore été chargée sur ce serveur : je n’ai donc aucune fiche à consulter. Ce n’est pas que ma recherche échoue sur votre question. L’initialisation automatique vient d’être lancée ; réessayez dans une ou deux minutes. Si le message persiste, un administrateur peut l’importer depuis Administration → Encyclopédie.'
          : 'Les fiches existent mais leur index de recherche est vide : je ne peux pas encore les consulter. La reconstruction est lancée ; réessayez dans une ou deux minutes, ou demandez à un administrateur de relancer l’import.',
      clarify: undefined,
      followUps: [],
      sources: [],
    };
  }
  // Entrée trop vague (aucun sujet, aucun contexte de conversation) : on demande une précision plutôt que de deviner une fiche.
  if (isContentless(question, ctx)) {
    return clarify(
      parseQuestion('', ctx),
      'Sur quel sujet voulez-vous de l’aide ? Citez par exemple une arme, un braquage, un véhicule ou une mécanique.',
      ['Une arme', 'Un braquage', 'Un véhicule', 'Bien débuter'],
      ctx,
    );
  }
  const sem = deps.semantic === undefined ? await getSharedSemanticEncoder() : deps.semantic;
  const assisted = await withSemanticAssist({ ...deps, semantic: sem }, question, ctx, await askCore(deps, question, ctx, opts), (q) =>
    askCore({ ...deps, semantic: null }, q, ctx, opts),
  );
  const answer = await withRelatedResources(deps.prisma, assisted);
  if (ready === 'PARTIAL' && answer.status === 'NO_ANSWER' && answer.title === 'Pas de réponse fiable')
    return {
      ...answer,
      summary: `${answer.summary} À noter : les données de jeu (objets, armes, prix, braquages) ne sont pas encore chargées sur ce serveur ; leur import automatique est en cours, réessayez dans une ou deux minutes.`,
    };
  return answer;
}
