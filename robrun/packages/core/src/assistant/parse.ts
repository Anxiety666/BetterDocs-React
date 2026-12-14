import { fold } from '../knowledge/normalize';
import type { AssistantContext, Intent, ParsedQuestion, RangePref, WipePhase } from './types';
import type { Difficulty } from '../knowledge/constants';

export const MAX_QUESTION = 400;
const MAX_BUDGET = 1_000_000_000_000;

/** Distance d'édition bornée à 1 : tolère une faute de frappe sur les mots d'intention de 5 lettres et plus. */
function within1(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1 || a.length < 6) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

/** Vrai si un des mots correspond (exactement, par préfixe pour les racines `x*`, ou à une faute près) à l'un des mots-clés. */
export function hasWord(words: string[], keys: readonly string[]): boolean {
  return keys.some((k) => {
    if (k.endsWith('*')) {
      const root = k.slice(0, -1);
      return words.some((w) => w.startsWith(root));
    }
    return words.some((w) => within1(w, k));
  });
}

const NUM = String.raw`\d{1,3}(?:[\s.,]\d{3})+|\d+(?:[.,]\d+)?`;
const AMOUNT = new RegExp(
  String.raw`(${NUM})\s*(?:(k|m|mille|milliers?|millions?|mio)(?![\p{L}\d]))?\s*(\$|dollars?|usd|€|euros?)?`,
  'giu',
);

function toNumber(raw: string): number | null {
  const grouped = /^\d{1,3}(?:[\s.,]\d{3})+$/.test(raw);
  const clean = grouped ? raw.replace(/[\s.,]/g, '') : raw.replace(',', '.');
  const n = Number(clean);
  return Number.isFinite(n) ? n : null;
}

/** Montant virtuel du jeu (« 50 000 $ », « 50k », « 1,5 million »). Un nombre nu n'est un budget que s'il est introduit par « avec/budget » ou ≥ 1000. */
export function extractBudget(raw: string): { value: number; span: string } | null {
  const text = raw.toLowerCase();
  const hasBudgetCue = /\b(avec|budget|dispose|ai|possede|pour|de)\b/u.test(fold(text));
  for (const m of text.matchAll(AMOUNT)) {
    const numRaw = m[1];
    if (!numRaw) continue;
    const suffix = (m[2] ?? '').toLowerCase();
    const cur = m[3];
    const after = text.slice(m.index + m[0].length).trimStart();
    // « 3 joueurs », « 2 fois », « 4 heures » : jamais un montant
    if (
      !cur &&
      !suffix &&
      /^(joueurs?|players?|personnes?|potes?|amis|fois|x\b|heures?|h\b|min|minutes?|jours?|armes?|cles?|braquages?)/u.test(fold(after))
    )
      continue;
    let value = toNumber(numRaw);
    if (value === null) continue;
    if (suffix === 'k' || /^milli?e?r?s?$/.test(suffix) || suffix === 'mille') value *= 1000;
    else if (suffix === 'm' || suffix.startsWith('million') || suffix === 'mio') value *= 1_000_000;
    else if (!cur && !(value >= 1000 && hasBudgetCue)) {
      if (value < 1000) continue;
    }
    value = Math.round(value);
    if (value < 1 || value > MAX_BUDGET) continue;
    return { value, span: m[0] };
  }
  return null;
}

const SOLO: Record<string, number> = { solo: 1, seul: 1, duo: 2, trio: 3, quatuor: 4 };

const NUMBER_WORDS: Record<string, number> = {
  un: 1,
  une: 1,
  deux: 2,
  trois: 3,
  quatre: 4,
  cinq: 5,
  six: 6,
  sept: 7,
  huit: 8,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
};

export function extractPlayers(raw: string): number | undefined {
  const f = fold(raw)
    .split(' ')
    .map((w) =>
      NUMBER_WORDS[w] !== undefined && /\b(joueurs?|players?|personnes?|potes?|amis)\b/u.test(fold(raw)) ? String(NUMBER_WORDS[w]) : w,
    )
    .join(' ');
  const m =
    /(?:a|en|avec|pour|on est|nous sommes|equipe de|groupe de)?\s*(\d{1,2})\s*(?:joueurs?|players?|personnes?|potes?|amis|coequipiers?|membres?)/u.exec(
      f,
    );
  if (m?.[1]) {
    const n = Number(m[1]);
    if (n >= 1 && n <= 16) return n;
  }
  for (const w of f.split(' ')) {
    const v = SOLO[w];
    if (v !== undefined) return v;
  }
  const g = /(?:groupe|equipe|team|squad|party|bande)\s+(?:de\s+)?(\d{1,2})\b/u.exec(f);
  if (g?.[1]) {
    const n = Number(g[1]);
    if (n >= 1 && n <= 16) return n;
  }
  const end = /\ba\s+(\d)\s*\??\s*$/u.exec(f);
  if (end?.[1] && Number(end[1]) >= 1 && /rentab|gagn|braqu|heist|equipe|faire|jou/u.test(f)) return Number(end[1]);
  const on = /\bon\s+(?:est|sera|serait|sommes)\s+(\d{1,2})\b/u.exec(f);
  if (on?.[1] && Number(on[1]) >= 1 && Number(on[1]) <= 16) return Number(on[1]);
  const play = /\b(?:je|on|nous|j)\s*(?:joue|jouons|joues|suis|sommes|sera|serons)\s+(?:a|en)\s+(\d{1,2})\b/u.exec(f);
  if (play?.[1] && Number(play[1]) >= 1 && Number(play[1]) <= 16) return Number(play[1]);
  const m2 = /(?<!\p{L})à\s*(\d{1,2})(?!\d)/u.exec(raw.toLowerCase());
  if (m2?.[1] && /braqu|heist|equipe/u.test(f)) {
    const n = Number(m2[1]);
    if (n >= 1 && n <= 16) return n;
  }
  return undefined;
}

function experienceOf(words: string[]): Difficulty | undefined {
  if (hasWord(words, ['debutant', 'novice', 'beginner', 'nouveau', 'commence*', 'commencer'])) return 'BEGINNER';
  if (hasWord(words, ['expert', 'confirme', 'veteran', 'avance', 'advanced'])) return 'EXPERT';
  if (hasWord(words, ['intermediaire', 'moyen'])) return 'INTERMEDIATE';
  return undefined;
}
function wipeOf(f: string): WipePhase | undefined {
  if (/(debut|start|lancement|reset|apres le wipe|nouveau wipe|premier jour|premieres heures)/u.test(f) && /wipe|reset|saison/u.test(f))
    return 'START';
  if (/(fin de wipe|fin du wipe|avant le wipe|end of wipe|dernier jours)/u.test(f)) return 'LATE';
  if (/milieu de wipe|mi wipe|mid wipe/u.test(f)) return 'MID';
  return undefined;
}
function rangeOf(f: string): RangePref | undefined {
  if (/(longue distance|longue portee|loin|sniper|long range|a distance|precision)/u.test(f)) return 'LONG';
  if (/(courte distance|courte portee|proche|close|cqc|corps a corps|interieur)/u.test(f)) return 'SHORT';
  return undefined;
}

interface Rule {
  intent: Intent;
  keys: readonly string[];
  /** Priorité : plus grand = testé d'abord. */
  rank: number;
}
const RULES: readonly Rule[] = [
  {
    intent: 'COMPARE',
    keys: ['compare', 'comparer', 'comparaison', 'versus', 'vs', 'contre', 'difference'],
    rank: 90,
  },
  {
    intent: 'STRATEGY',
    keys: ['strategie', 'strategies', 'optimiser', 'optimise', 'investir', 'progression', 'progresser', 'planifier', 'plan'],
    rank: 70,
  },
  { intent: 'PRISON', keys: ['prison', 'jail', 'evader', 'evasion', 'incarcere', 'arrete'], rank: 80 },
  { intent: 'POLICE', keys: ['police', 'flic', 'flics', 'cop', 'cops', 'recherche policiere', 'wanted', 'poursuite'], rank: 80 },
  { intent: 'RESEARCH', keys: ['recherche', 'recherches', 'research', 'debloquer', 'debloque', 'deblocage', 'unlock', 'arbre'], rank: 75 },
  { intent: 'BASE', keys: ['base', 'maison', 'cachette', 'stockage', 'coffre', 'house'], rank: 60 },
  { intent: 'VEHICLE', keys: ['vehicule', 'vehicules', 'voiture', 'voitures', 'camion', 'camionnette', 'van', 'car', 'moto'], rank: 65 },
  { intent: 'MAP', keys: ['carte', 'map', 'localisation', 'emplacement', 'lieu', 'lieux', 'trouver'], rank: 40 },
  { intent: 'LOOT', keys: ['loot', 'butin', 'drop', 'drops', 'contient', 'trouve', 'recompense'], rank: 55 },
  {
    intent: 'PROFIT',
    keys: [
      'rentable',
      'rentabilite',
      'rentabiliser',
      'gagner',
      'revenu',
      'revenus',
      'profit',
      'argent',
      'farmer',
      'farm',
      'income',
      'cash',
    ],
    rank: 58,
  },
  {
    intent: 'HEIST_ADVICE',
    keys: ['braquage', 'braquages', 'braquer', 'heist', 'heists', 'cambriolage', 'hold', 'holdup', 'robbery'],
    rank: 62,
  },
  { intent: 'KEY_INFO', keys: ['cle', 'cles', 'clef', 'clefs', 'key', 'keys', 'usb', 'badge'], rank: 66 },
  {
    intent: 'WEAPON_BUDGET',
    keys: [
      'arme',
      'armes',
      'weapon',
      'weapons',
      'fusil',
      'pistolet',
      'shotgun',
      'sniper',
      'smg',
      'rifle',
      'mitrailleur',
      'degats',
      'dps',
      'acheter',
      'achat',
    ],
    rank: 61,
  },
  {
    intent: 'BEGINNER',
    keys: [
      'debutant',
      'debutants',
      'novice',
      'beginner',
      'started',
      'beginners',
      'newbie',
      'erreur',
      'erreurs',
      'conseils',
      'investissement',
      'investissements',
      'investir',
    ],
    rank: 50,
  },
  { intent: 'TIP', keys: ['astuce', 'astuces', 'tip', 'tips', 'conseil'], rank: 45 },
  { intent: 'GUIDE', keys: ['blanchi*', 'blanchir', 'laundering', 'launder'], rank: 70 },
  { intent: 'GUIDE', keys: ['guide', 'guides', 'tutoriel', 'apprendre', 'expliquer', 'explique', 'fonctionne'], rank: 30 },
];

const INTENT_WORDS = new Set(
  RULES.flatMap((r) => r.keys.map((k) => k.replace('*', ''))).concat([
    'cheapest',
    'cheap',
    'expensive',
    'what',
    'which',
    'best',
    'way',
    'get',
    'suis',
    'conseilles',
    'conseille',
    'recommandes',
    'recommande',
    'quelle',
    'quel',
    'quels',
    'quelles',
    'acheter',
    'meilleur',
    'meilleure',
    'meilleurs',
    'rapport',
    'qualite',
    'prix',
    'avec',
    'budget',
    'faire',
    'dois',
    'peux',
    'puis',
    'veux',
    'vaut',
    'vaut-il',
    'conseille',
    'recommande',
    'recommandes',
    'donne',
    'dis',
    'moi',
    'montre',
    'joueurs',
    'joueur',
    'players',
    'player',
    'equipe',
    'pour',
    'sur',
    'dans',
    'avec',
    'sans',
    'solo',
    'duo',
    'trio',
    'dollars',
    'dollar',
    'debut',
    'fin',
    'milieu',
    'longue',
    'courte',
    'distance',
    'portee',
    'combattre',
    'combat',
    'faut',
    'garder',
    'premier',
    'premiere',
    'et',
    'ou',
    'ce',
    'cet',
    'cette',
    'ces',
    'mon',
    'ma',
    'mes',
    'je',
    'tu',
    'on',
    'il',
    'elle',
    'nous',
    'si',
    'ne',
    'pas',
    'plus',
    'moins',
    'comment',
    'pourquoi',
    'combien',
    'quand',
    'est',
    'sont',
    'sera',
    'caracteristique',
    'quest',
    'cest',
    'laquelle',
    'lequel',
    'lesquelles',
    'lesquels',
    'apres',
    'avant',
    'pendant',
    'lors',
    'ensuite',
    'depuis',
    'vers',
    'chez',
    'entre',
    'fiable',
    'fiables',
    'fiabilite',
    'perime',
    'perimes',
    'perimee',
    'perimees',
    'rapporte',
    'rapporter',
    'precisement',
    'exactement',
    'utiliser',
    'utilise',
    'servent',
    'servir',
    'bloque',
    'doit',
    'faut-il',
    'puis-je',
    'caracteristiques',
    'statistique',
    'statistiques',
    'stats',
    'infos',
    'informations',
    'details',
    'parle',
    'parler',
    'sert',
    'marche',
    'perd',
    'coute',
    'tout',
    'toute',
    'tous',
    'alors',
    'quoi',
    'chose',
    'truc',
    'sais',
    'aussi',
    'ai',
    'as',
    'a',
    'va',
    'vais',
    'fait',
    'peut',
    'deja',
    'encore',
  ]),
);

export const KNOWN_WORDS: ReadonlySet<string> = INTENT_WORDS;

/** Verbes qui posent une question de mécanique (mort, vol, réparation, sauvegarde) et non un choix d'équipement. */
const QUESTION_VERBS = [
  'mort',
  'mourir',
  'meurs',
  'meurt',
  'perd',
  'perds',
  'perdre',
  'perdu',
  'die',
  'death',
  'dead',
  'voler',
  'vole',
  'vol',
  'steal',
  'reparer',
  'repare',
  'repair',
  'sauvegarder',
  'sauvegarde',
] as const;

export function detectIntent(words: string[]): Intent | null {
  const found = RULES.filter((r) => hasWord(words, r.keys)).sort((a, b) => b.rank - a.rank);
  return found[0]?.intent ?? null;
}

/** Sépare « A vs B », « A ou B », « A contre B », « entre A et B ». */
export function splitCompare(raw: string): string[] {
  const t = raw
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[?!.]+$/u, '')
    .replace(
      /^(?:(?:quelle|quel)\s+(?:est\s+)?(?:la\s+|le\s+)?)?(?:(?:la\s+)?compare[rz]?|comparaison|difference|quel est le meilleur|lequel est mieux)\s*(?:entre\s+)?/iu,
      '',
    )
    .replace(/^entre\s+/iu, '')
    .replace(/\s*[:?]?\s*(?:lequel|laquelle)\b.*$/iu, '')
    .replace(/\s+(?:de|du|des)\s+meilleur.*$/iu, '');
  const parts = t
    .split(/\s+(?:vs\.?|versus|contre|ou|et|,|\/)\s+|\s*,\s*/iu)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  return parts.slice(0, 4);
}

export const FOLLOWUP_RE = /^(et|alors|sinon|mais|plus|moins|pareil|idem)\b/u;

/**
 * Analyse d'une question en français (ou mêlée d'anglais) : intention, montants, nombre de joueurs, expérience, moment du Wipe, portée.
 * Les champs absents sont repris du contexte du tour précédent (« Et pour combattre à longue distance ? » garde le budget).
 */
export function parseQuestion(rawInput: string, ctx: AssistantContext = {}): ParsedQuestion {
  const text = rawInput.replace(/\s+/g, ' ').trim().slice(0, MAX_QUESTION);
  const f = fold(text);
  const words = f.split(' ').filter(Boolean);
  const budget = extractBudget(text);
  const players = extractPlayers(text);
  const experience = experienceOf(words);
  const wipePhase = wipeOf(f);
  const range = rangeOf(f);
  let intent = detectIntent(words);
  // « A ou B ? » (deux noms courts) : comparaison, même sans le mot « comparer ».
  if ((intent === null || intent === 'GENERAL') && /\s(ou|vs|contre)\s/u.test(` ${f} `)) {
    const parts = f.split(/\s(?:ou|vs|contre)\s/u);
    if (parts.length === 2 && parts.every((x) => x.split(' ').length <= 5 && x.length >= 3)) intent = 'COMPARE';
  }
  // « Perd-on ses armes en mourant ? », « Peut-on voler une voiture ? » : un mot d'objet ne doit pas déclencher le comparateur chiffré.
  if (
    budget === null &&
    (intent === 'WEAPON_BUDGET' || intent === 'VEHICLE' || intent === 'LOOT' || intent === 'MAP') &&
    hasWord(words, QUESTION_VERBS)
  )
    intent = 'GENERAL';
  if (/(que|quoi) faire|par (ou|quoi) commencer|comment (bien )?(demarrer|debuter)/u.test(f) && (intent === null || intent === 'STRATEGY'))
    intent = 'STRATEGY';
  // « Quoi acheter en premier ? » sans budget : ordre de priorité des investissements, pas un comparatif chiffré.
  if (
    budget === null &&
    !/\b(vehicules?|voitures?|armes?|gun|sacs?|armures?|gilets?|cles?)\b/u.test(f) &&
    /\b(achet\w*|invest\w*|depens\w*)\b.*\b(premier|premiere|priorite|d abord)\b/u.test(f)
  )
    intent = 'BEGINNER';
  let inherited = false;
  const fromContext: (keyof AssistantContext)[] = [];
  // Une question sans intention ou qui commence par « et… » prolonge la précédente.
  const looksFollowUp = FOLLOWUP_RE.test(f) || intent === null;
  const hasEntitiesOnly =
    budget !== null || players !== undefined || experience !== undefined || wipePhase !== undefined || range !== undefined;
  const contentWords = words.filter((w) => !INTENT_WORDS.has(w) && !/^\d+$/.test(w) && w.length > 2);
  // Sujet nouveau (mots de contenu inconnus des règles) : l'intention de la question précédente n'est pas reprise.
  const newTopic = intent === null && contentWords.length > 0 && !FOLLOWUP_RE.test(f);
  if (
    !newTopic &&
    ctx.intent &&
    (intent === null || (FOLLOWUP_RE.test(f) && hasEntitiesOnly && !hasWord(words, ['comparer', 'compare'])))
  ) {
    if (looksFollowUp && (hasEntitiesOnly || intent === null)) {
      intent = ctx.intent;
      inherited = true;
    }
  }
  const resolved = intent ?? 'GENERAL';
  const out: ParsedQuestion = {
    text,
    intent: resolved,
    inherited,
    names: [],
    topic: '',
    fromContext,
  };
  const take = <K extends 'budget' | 'players' | 'experience' | 'wipePhase' | 'range'>(key: K, v: ParsedQuestion[K] | undefined) => {
    if (v !== undefined) out[key] = v;
    else if (ctx[key] !== undefined) {
      out[key] = ctx[key] as ParsedQuestion[K];
      fromContext.push(key);
    }
  };
  take('budget', budget?.value);
  take('players', players);
  take('experience', experience);
  take('wipePhase', wipePhase);
  take('range', range);
  // Sujet : la question sans montant ni mots d'intention.
  let rest = text;
  if (budget) rest = rest.replace(budget.span, ' ');
  const topicWords = fold(rest)
    .split(' ')
    .filter((w) => w.length > 2 && !INTENT_WORDS.has(w) && !/^\d+$/.test(w) && !(w.length > 6 && w.endsWith('ment')));
  out.topic = topicWords
    .filter((w) => w !== 'wipe' || !wipePhase)
    .join(' ')
    .slice(0, 120);
  if (resolved === 'COMPARE') out.names = splitCompare(rest);
  return out;
}

/** Contexte à conserver pour le tour suivant. */
export function nextContext(prev: AssistantContext, p: ParsedQuestion, slugs: string[]): AssistantContext {
  const c: AssistantContext = { ...prev, intent: p.intent === 'GENERAL' ? prev.intent : p.intent, slugs: slugs.slice(0, 6) };
  if (p.budget !== undefined) c.budget = p.budget;
  if (p.players !== undefined) c.players = p.players;
  if (p.experience) c.experience = p.experience;
  if (p.wipePhase) c.wipePhase = p.wipePhase;
  if (p.range) c.range = p.range;
  return c;
}
