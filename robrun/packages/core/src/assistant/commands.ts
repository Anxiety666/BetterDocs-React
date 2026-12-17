import type { PrismaClient } from '@robrun/db';
import { KIND_LABELS_FR, type KnowledgeKind } from '../knowledge/constants';
import { searchKnowledge } from '../knowledge/service';
import { checkAssistantUse, recordQuestion } from './admin';
import { askAssistant, type EngineDeps } from './engine';
import { extractBudget } from './parse';
import type { Answer, AssistantContext, Intent } from './types';

/**
 * Commandes Discord de ZOBIUM INTELLIGENCE : les 17 commandes sont de simples façons de poser une question au MÊME moteur que le site.
 * Aucune règle métier ici : on traduit les options en question + intention imposée, puis on appelle `askAssistant`.
 */
export interface AssistantCommandOptions {
  texte?: string | null;
  nom?: string | null;
  sujet?: string | null;
  a?: string | null;
  b?: string | null;
  lieu?: string | null;
  budget?: string | null;
  joueurs?: number | null;
  portee?: string | null;
  niveau?: string | null;
}
export type BuiltQuestion = { ok: true; question: string; intent?: Intent } | { ok: false; message: string };

const clean = (s: string | null | undefined, max = 120): string => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

function budgetText(raw: string | null | undefined): { ok: true; text: string } | { ok: false; message: string } {
  const t = clean(raw, 20);
  if (!t) return { ok: true, text: '' };
  const parsed = extractBudget(`avec ${t} $`);
  if (!parsed) return { ok: false, message: 'Budget non compris : écrivez par exemple `50000`, `50 000` ou `50k` (dollars du jeu).' };
  return { ok: true, text: `avec ${parsed.value} $` };
}

export function questionFor(command: string, o: AssistantCommandOptions): BuiltQuestion {
  const nom = clean(o.nom);
  const sujet = clean(o.sujet);
  const b = budgetText(o.budget);
  if (!b.ok) return b;
  const players = o.joueurs ? `${o.joueurs} joueurs` : '';
  const topicQ = (word: string, intent: Intent): BuiltQuestion => ({ ok: true, question: `${word} ${sujet}`.trim(), intent });
  switch (command) {
    case 'question': {
      const t = clean(o.texte, 300);
      return t.length >= 2 ? { ok: true, question: t } : { ok: false, message: 'Écrivez votre question (2 caractères au minimum).' };
    }
    case 'guide':
      return topicQ('guide', 'GUIDE');
    case 'item':
      return nom ? { ok: true, question: nom, intent: 'ITEM_INFO' } : { ok: false, message: 'Indiquez le nom de l’objet.' };
    case 'cle':
      return nom ? { ok: true, question: nom, intent: 'KEY_INFO' } : { ok: false, message: 'Indiquez le nom de la clé.' };
    case 'arme': {
      if (nom) return { ok: true, question: nom, intent: 'WEAPON_BUDGET' };
      const range = o.portee === 'longue' ? 'longue distance' : o.portee === 'courte' ? 'courte distance' : '';
      return { ok: true, question: `arme ${b.text} ${range}`.trim(), intent: 'WEAPON_BUDGET' };
    }
    case 'comparer': {
      const x = clean(o.a);
      const y = clean(o.b);
      return x && y
        ? { ok: true, question: `${x} vs ${y}`, intent: 'COMPARE' }
        : { ok: false, message: 'Indiquez les deux fiches à comparer.' };
    }
    case 'braquage': {
      if (nom) return { ok: true, question: nom, intent: 'HEIST_ADVICE' };
      const lvl = o.niveau === 'debutant' ? 'débutant' : o.niveau === 'expert' ? 'expert' : '';
      return { ok: true, question: `braquage ${players} ${b.text} ${lvl}`.replace(/\s+/g, ' ').trim(), intent: 'HEIST_ADVICE' };
    }
    case 'loot':
      return nom ? { ok: true, question: nom, intent: 'LOOT' } : { ok: false, message: 'Indiquez le nom du braquage.' };
    case 'rentabilite':
      return { ok: true, question: `rentabilité ${players} ${b.text}`.replace(/\s+/g, ' ').trim(), intent: 'PROFIT' };
    case 'vehicule':
      return nom ? { ok: true, question: nom, intent: 'VEHICLE' } : { ok: true, question: `véhicule ${b.text}`.trim(), intent: 'VEHICLE' };
    case 'base':
      return topicQ('base', 'BASE');
    case 'recherche':
      return topicQ('recherche', 'RESEARCH');
    case 'carte': {
      const lieu = clean(o.lieu);
      return lieu ? { ok: true, question: lieu, intent: 'MAP' } : { ok: false, message: 'Indiquez un lieu, un objet ou un braquage.' };
    }
    case 'astuce':
      return topicQ('astuce', 'TIP');
    case 'debutant':
      return topicQ('débutant', 'BEGINNER');
    case 'police':
      return topicQ('police', 'POLICE');
    case 'prison':
      return topicQ('prison', 'PRISON');
    default:
      return { ok: false, message: 'Commande inconnue.' };
  }
}

export const ASSISTANT_COMMAND_NAMES = [
  'question',
  'guide',
  'item',
  'cle',
  'arme',
  'comparer',
  'braquage',
  'loot',
  'rentabilite',
  'vehicule',
  'base',
  'recherche',
  'carte',
  'astuce',
  'debutant',
  'police',
  'prison',
] as const;
export const isAssistantCommand = (n: string): boolean => (ASSISTANT_COMMAND_NAMES as readonly string[]).includes(n);

export async function runAssistantCommand(
  deps: EngineDeps,
  command: string,
  options: AssistantCommandOptions,
  ctx: AssistantContext,
  /** Discord : contrôle d'usage (assistant activé, limites par membre) et journal des questions sans identifiant. */
  usage?: { userKey: string },
): Promise<{ ok: true; answer: Answer; question: string } | { ok: false; message: string }> {
  const q = questionFor(command, options);
  if (!q.ok) return q;
  if (usage) {
    const v = await checkAssistantUse(deps, 'DISCORD', usage.userKey);
    if (!v.ok) {
      await recordQuestion(deps.prisma, { channel: 'DISCORD', question: q.question, answer: null, latencyMs: 0 });
      return { ok: false, message: v.message };
    }
  }
  const start = Date.now();
  // Le bot n'a aucun droit sur les vecteurs : pas de second avis sémantique (ni de modèle chargé pour rien).
  const answer = await askAssistant({ ...deps, semantic: null }, q.question, ctx, q.intent ? { forceIntent: q.intent } : {});
  if (usage) await recordQuestion(deps.prisma, { channel: 'DISCORD', question: q.question, answer, latencyMs: Date.now() - start });
  return { ok: true, answer, question: q.question };
}

// ───────────────────────────── saisie assistée

const KINDS: Record<string, KnowledgeKind[]> = {
  item: ['ITEM', 'ARMOR', 'WEAPON'],
  cle: ['KEY'],
  arme: ['WEAPON'],
  comparer: ['WEAPON', 'VEHICLE', 'ITEM', 'ARMOR', 'KEY'],
  braquage: ['HEIST'],
  loot: ['HEIST'],
  vehicule: ['VEHICLE'],
  carte: ['HEIST', 'KEY', 'ITEM', 'LOCATION'],
  guide: ['GUIDE', 'MECHANIC'],
  base: ['GUIDE', 'MECHANIC'],
  recherche: ['GUIDE', 'MECHANIC'],
  astuce: ['TIP', 'GUIDE'],
  debutant: ['GUIDE', 'TIP'],
  police: ['GUIDE', 'MECHANIC', 'TIP'],
  prison: ['GUIDE', 'MECHANIC', 'TIP'],
};

/** Suggestions de saisie assistée (25 maximum, noms ≤ 100 caractères, valeur = nom de la fiche). Jamais de donnée de membre. */
export async function assistantChoices(prisma: PrismaClient, command: string, query: string): Promise<{ name: string; value: string }[]> {
  const kinds = KINDS[command];
  if (!kinds) return [];
  const hits = await searchKnowledge(prisma, query.slice(0, 60), { kinds, limit: 25 });
  const seen = new Set<string>();
  const out: { name: string; value: string }[] = [];
  for (const h of hits) {
    const title = (h.nameFr ?? h.nameEn).slice(0, 80);
    if (seen.has(title)) continue;
    seen.add(title);
    const label = `${title} · ${(KIND_LABELS_FR as Record<string, string | undefined>)[h.kind] ?? h.kind}`;
    out.push({ name: label.slice(0, 100), value: title.slice(0, 100) });
  }
  return out;
}
