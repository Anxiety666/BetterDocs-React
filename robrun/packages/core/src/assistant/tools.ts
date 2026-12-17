import type { PrismaClient } from '@robrun/db';
import { RELIABILITY_LABELS_FR } from '../knowledge/constants';
import { planHeist, planLoadout, fmtMoney, difficultyOf } from '../strategy/calculators';
import { loadStrategyData } from '../strategy/data';
import { searchAcademy } from '../academy/service';
import type { StrategyData } from '../strategy/types';
import { queryTerms } from '../knowledge/normalize';
import { foldFr } from './understanding';
import { ENGINE_ID, type Answer, type AssistantContext, type AnswerSource } from './types';

/**
 * Outils spécialisés que l'assistant UTILISE réellement pendant une conversation (phase 13.2.1). Ils réutilisent les calculateurs
 * de ZOBIUM STRATEGY et les services de l'Académie. GARANTIES : lecture seule (aucune écriture, aucun effet sur finances, permissions
 * ou données du clan), calculs exacts et reproductibles, jamais de valeur inventée (prix absent = « non documenté »).
 */
export const ASSISTANT_TOOLS = ['cost', 'loadout', 'composition', 'academy'] as const;
export type AssistantTool = (typeof ASSISTANT_TOOLS)[number];
export interface ToolCall {
  tool: AssistantTool;
}

const num = (s: string): number => Number(s.replace(/[\s\u00a0.]/g, '').replace(',', '.'));

/** Détection par règles du besoin d'un outil. Les questions encyclopédiques ordinaires restent au moteur documentaire. */
export function detectTool(question: string): ToolCall | null {
  const f = foldFr(question);
  if (/\bacademie\b.*\b(module|cours|parcours|lecon|apprendre)|\b(module|cours|parcours|lecon)\b.*\bacademie\b/.test(f))
    return { tool: 'academy' };
  if (
    /\b(calcule|combien (?:me )?(?:coute|coutent)|cout total|prix total|total de)\b.*\b\d+\s+[a-z]/.test(f) &&
    /\b\d+\s+[a-z]+/.test(f) &&
    !/\bbudget\b/.test(f)
  )
    return { tool: 'cost' };
  if (
    /\bque (?:peut|puis|pourrais|pourrait)[- ]?(?:on|je|-je)?\b.*\b(acheter|prendre|equiper)\b.*\b\d/.test(f) ||
    /\b(equipement|kit|loadout)\b.*\b(budget|\d+\s*(k|\$|dollars))/.test(f)
  )
    return { tool: 'loadout' };
  if (
    /\b(composition|compo|equipe|repartition|roles?)\b.*\b(braquage|heist)\b|\b(braquage|heist)\b.*\b(composition|equipe de \d|roles?)\b/.test(
      f,
    )
  )
    return { tool: 'composition' };
  return null;
}

const source = (slug: string, title: string, kind: string, reliability: string): AnswerSource => ({
  slug,
  title,
  kind,
  reliability,
  reliabilityLabel: (RELIABILITY_LABELS_FR as Record<string, string | undefined>)[reliability] ?? reliability,
  outdated: reliability === 'OUTDATED',
});

function base(intent: Answer['intent'], tool: AssistantTool, ctx: AssistantContext): Answer {
  return {
    engine: ENGINE_ID,
    status: 'ANSWER',
    intent,
    title: '',
    summary: '',
    sections: [],
    tables: [],
    sources: [],
    assumptions: [],
    warnings: [],
    followUps: [],
    confidence: 'HIGH',
    context: ctx,
    route: 'calculator',
    tool,
  };
}

// ---------------------------------------------------------------- coût

interface CatalogRow {
  slug: string;
  name: string;
  kind: string;
  buy: number | null;
  reliability: string;
}
export function catalogOf(d: StrategyData): CatalogRow[] {
  return [
    ...d.weapons.map((w) => ({ slug: w.slug, name: w.name, kind: 'WEAPON', buy: w.buy, reliability: w.reliability })),
    ...d.gear.map((g) => ({ slug: g.slug, name: g.name, kind: 'ITEM', buy: g.buy, reliability: g.reliability })),
    ...d.vehicles.map((v) => ({ slug: v.slug, name: v.name, kind: 'VEHICLE', buy: v.buy, reliability: v.reliability })),
  ];
}
const sing = (w: string): string => (w.length > 3 ? w.replace(/(x|s)$/, '') : w);
const words = (s: string): string[] =>
  foldFr(s)
    .replace(/[^a-z0-9' ]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^(l|d|j|n)'/, ''))
    .filter((w) => w.length >= 3 && !['les', 'des', 'une', 'pour', 'avec', 'mes', 'mon', 'dans', 'sur'].includes(w))
    .map(sing);

/** Un mot demandé et ses équivalents (lexique FR/EN de l'encyclopédie) : « gilet » ↔ « armor », « bijouterie » ↔ « jewelry »… */
const alternatives = (w: string): string[] => [...new Set([w, ...queryTerms(w).expanded.map(sing)])];
const nameHas = (haveWords: readonly string[], w: string): boolean =>
  alternatives(w).some((alt) => haveWords.some((h) => h === alt || (alt.length >= 5 && h.startsWith(alt))));

/** Meilleure fiche dont le nom contient TOUS les mots demandés (mots entiers, singulier/pluriel tolérés) ; ex æquo = nom le plus court. */
export function resolveItem(label: string, catalog: readonly CatalogRow[]): CatalogRow | null {
  const want = words(label);
  if (!want.length) return null;
  let best: CatalogRow | null = null;
  let bestExtra = Infinity;
  for (const row of catalog) {
    const have = words(row.name);
    if (!want.every((w) => nameHas(have, w))) continue;
    const extra = have.length - want.length;
    if (extra < bestExtra) {
      best = row;
      bestExtra = extra;
    }
  }
  return best;
}

export interface ParsedItem {
  qty: number;
  label: string;
}
export function parseItems(question: string): ParsedItem[] {
  const out: ParsedItem[] = [];
  const re = /(\d{1,3})\s*(?:x\s*)?([a-zà-ÿ0-9’' -]{2,50}?)(?=\s*(?:,| et | puis |\?|\.|$))/gi;
  for (const m of question.matchAll(re)) {
    const label = (m[2] ?? '').replace(/^(de|d'|des|du)\s+/i, '').trim();
    if (label && !/^(joueurs?|personnes?|\$|dollars?)/i.test(label)) out.push({ qty: Math.min(num(m[1] ?? '1'), 500), label });
  }
  return out.slice(0, 12);
}

export function costTool(data: StrategyData, question: string, ctx: AssistantContext): Answer {
  const items = parseItems(question);
  const catalog = catalogOf(data);
  const a = base('PROFIT', 'cost', ctx);
  a.title = 'Calcul du coût';
  if (!items.length) {
    return {
      ...a,
      status: 'CLARIFY',
      summary: 'Quels objets et quelles quantités ?',
      clarify: { question: 'Indiquez les quantités, par exemple « 3 gilets légers et 2 plaques d’acier ».', choices: [] },
      confidence: 'LOW',
    };
  }
  const rows: { cells: string[]; slug?: string }[] = [];
  let total = 0;
  const missing: string[] = [];
  const unpriced: string[] = [];
  for (const it of items) {
    const r = resolveItem(it.label, catalog);
    if (!r) {
      missing.push(it.label);
      continue;
    }
    if (r.buy === null) {
      unpriced.push(r.name);
      rows.push({ cells: [r.name, String(it.qty), 'non documenté', '—'], slug: r.slug });
    } else {
      total += r.buy * it.qty;
      rows.push({ cells: [r.name, String(it.qty), fmtMoney(r.buy), fmtMoney(r.buy * it.qty)], slug: r.slug });
    }
    a.sources.push(source(r.slug, r.name, r.kind, r.reliability));
  }
  if (!rows.length) {
    return {
      ...a,
      status: 'NO_ANSWER',
      title: 'Pas de réponse fiable',
      summary: `Je ne retrouve pas ${missing.map((m) => `« ${m} »`).join(', ')} dans l’encyclopédie : je ne peux pas chiffrer sans prix publié.`,
      confidence: 'LOW',
    };
  }
  a.tables = [{ caption: 'Détail du calcul (prix d’achat publiés)', columns: ['Objet', 'Quantité', 'Prix unitaire', 'Sous-total'], rows }];
  a.summary = `Total : ${fmtMoney(total)} pour ${rows.length} référence${rows.length > 1 ? 's' : ''} (somme des prix d’achat publiés × quantités).`;
  if (unpriced.length) a.warnings.push(`Prix d’achat non documenté (exclu du total) : ${unpriced.join(', ')}.`);
  if (missing.length) a.warnings.push(`Objet non retrouvé dans l’encyclopédie, non compté : ${missing.join(', ')}.`);
  a.assumptions.push('Calcul exact et reproductible : prix d’achat de l’encyclopédie, aucune remise ni variation de marché.');
  a.confidence = unpriced.length || missing.length ? 'MEDIUM' : 'HIGH';
  a.followUps = ['Quelle arme acheter avec ce budget ?'];
  return a;
}

// ---------------------------------------------------------------- équipement par budget

export function loadoutTool(data: StrategyData, question: string, ctx: AssistantContext): Answer {
  const m = /(\d[\d\s\u00a0.,]*)\s*(k\b|000|\$|dollars?)?/i.exec(question.replace(/[’`]/g, "'"));
  let budget = m ? num(m[1] ?? '') : (ctx.budget ?? 0);
  if (m && /^k$/i.test(m[2] ?? '')) budget *= 1000;
  if (!Number.isFinite(budget) || budget <= 0) budget = ctx.budget ?? 0;
  const a = base('WEAPON_BUDGET', 'loadout', { ...ctx, budget: budget || ctx.budget });
  if (!budget)
    return {
      ...a,
      status: 'CLARIFY',
      title: 'Une précision, s’il vous plaît',
      summary: 'Quel est votre budget ?',
      clarify: { question: 'Quel est votre budget ?', choices: ['10 000 $', '30 000 $', '100 000 $'] },
      confidence: 'LOW',
    };
  const style =
    ctx.range === 'LONG' ? 'longue' : ctx.range === 'SHORT' ? 'courte' : ctx.experience === 'BEGINNER' ? 'economique' : 'polyvalent';
  const l = planLoadout(data, { budget, style });
  a.title = `Équipement pour ${fmtMoney(budget)}`;
  a.summary = `Pour ${fmtMoney(budget)}, voici un équipement cohérent : ${fmtMoney(l.total)} dépensés, ${fmtMoney(l.remaining)} restants.`;
  a.tables = [
    {
      caption: `Équipement proposé (style : ${style})`,
      columns: ['Poste', 'Choix', 'Coût'],
      rows: l.lines.map((x) => ({
        cells: [x.slot, x.name, x.cost === null ? 'non documenté' : fmtMoney(x.cost)],
        ...(x.slug ? { slug: x.slug } : {}),
      })),
    },
  ];
  for (const x of l.lines) if (x.slug) a.sources.push(source(x.slug, x.name, 'ITEM', 'MULTI_SOURCE'));
  a.warnings = l.warnings;
  a.assumptions = l.assumptions;
  if (ctx.equipment?.length)
    a.assumptions.push(`Vous avez indiqué posséder déjà : ${ctx.equipment.join(', ')} — ces postes peuvent être économisés.`);
  a.followUps = ['Compare les deux premières armes proposées', 'Quel braquage rentabilise cet équipement ?'];
  return a;
}

// ---------------------------------------------------------------- composition d'équipe

export function compositionTool(data: StrategyData, question: string, ctx: AssistantContext): Answer {
  const f = foldFr(question);
  const pm = /\b(?:equipe|groupe|joueurs?)\s*(?:de\s*)?(\d)\b|\b(\d)\s*(?:joueurs?|personnes?)\b|\bde\s+(\d)\b/.exec(f);
  const players = Number(pm?.[1] ?? pm?.[2] ?? pm?.[3] ?? ctx.players ?? 0);
  const qw = new Set(words(question));
  let heist = null as StrategyData['heists'][number] | null;
  let bestScore = 0;
  for (const h of data.heists) {
    const hw = words(h.name);
    const score = [...qw].filter((w) => nameHas(hw, w)).length;
    if (score > bestScore) {
      bestScore = score;
      heist = h;
    }
  }
  const a = base('HEIST_ADVICE', 'composition', ctx);
  if (!heist)
    return {
      ...a,
      status: 'CLARIFY',
      title: 'Une précision, s’il vous plaît',
      summary: 'Quel braquage ?',
      clarify: {
        question: 'Pour quel braquage voulez-vous une composition d’équipe ?',
        choices: data.heists.slice(0, 4).map((h) => h.name),
      },
      confidence: 'LOW',
    };
  if (players < 1)
    return {
      ...a,
      status: 'CLARIFY',
      title: 'Une précision, s’il vous plaît',
      summary: 'Combien de joueurs ?',
      clarify: { question: `Combien de joueurs pour « ${heist.name} » ?`, choices: ['1', '2', '3', '4'] },
      confidence: 'LOW',
    };
  const plan = planHeist(heist, { players, budget: ctx.budget });
  a.title = `${plan.name} — équipe de ${plan.players}`;
  a.summary = `Répartition proposée pour ${plan.players} joueur${plan.players > 1 ? 's' : ''} (difficulté : ${difficultyOf(heist)}). Matériel à acheter : ${fmtMoney(plan.gearCost)}.`;
  a.tables = [
    {
      caption: 'Rôles proposés',
      columns: ['Joueur', 'Tâches'],
      rows: plan.responsibilities.map((r) => ({ cells: [`Joueur ${r.player}`, r.task] })),
    },
  ];
  a.sections = [{ heading: 'Liste de contrôle', lines: plan.checklist.slice(0, 10) }];
  a.warnings = plan.warnings;
  a.assumptions = ['Répartition par rotation du matériel : une proposition d’organisation, pas une règle du jeu.'];
  a.sources.push(source(plan.slug, plan.name, 'HEIST', heist.reliability));
  a.confidence = plan.unconfirmed ? 'MEDIUM' : 'HIGH';
  return a;
}

// ---------------------------------------------------------------- Académie

export async function academyTool(prisma: PrismaClient, question: string, ctx: AssistantContext): Promise<Answer> {
  const q = question.replace(
    /\b(quel|quels|quelle|module|modules|de|l'acad[eé]mie|academie|pour|apprendre|conseille[- ]moi|recommande)\b/gi,
    ' ',
  );
  const found = (await searchAcademy(prisma, q)).slice(0, 3);
  const a = base('GUIDE', 'academy', ctx);
  if (!found.length)
    return {
      ...a,
      status: 'NO_ANSWER',
      title: 'Pas de réponse fiable',
      summary: 'Aucun module de l’Académie ne correspond à ce sujet.',
      confidence: 'LOW',
    };
  a.title = 'Modules de l’Académie recommandés';
  a.summary = `Je vous recommande « ${found[0]!.title} » (${found[0]!.summary.slice(0, 160)}).`;
  a.tables = [
    {
      caption: 'Modules proches de votre demande',
      columns: ['Module', 'Résumé'],
      rows: found.map((m) => ({ cells: [m.title, m.summary.slice(0, 140)], slug: m.slug })),
    },
  ];
  a.sources = found.map((m) => ({
    ...source(m.slug, m.title, 'ACADEMY_MODULE', 'OFFICIAL'),
    href: `/academie/${m.slug}`,
    reliabilityLabel: 'Module de l’Académie',
  }));
  a.assumptions = ['Choix par recherche dans les modules publiés ; aucune progression n’est modifiée.'];
  a.followUps = ['Un autre module sur le même thème ?'];
  return a;
}

export async function runTool(prisma: PrismaClient, call: ToolCall, question: string, ctx: AssistantContext): Promise<Answer> {
  if (call.tool === 'academy') return academyTool(prisma, question, ctx);
  const data = await loadStrategyData(prisma);
  if (call.tool === 'cost') return costTool(data, question, ctx);
  if (call.tool === 'loadout') return loadoutTool(data, question, ctx);
  return compositionTool(data, question, ctx);
}
