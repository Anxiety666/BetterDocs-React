import type { LlmGateway } from '../llm/gateway';
import { effectiveSettings, routeAllowed } from '../llm/modes';
import type { LlmSettingsData } from '../llm/types';
import { askAssistant, type EngineDeps } from './engine';
import { unknownProperNames } from './typos';
import { guardQuestion, GUARD_MESSAGES } from './guard';
import { enrichWithLlm, prefsOf, type LlmUse } from './llm-assist';
import { KNOWN_WORDS, MAX_QUESTION, parseQuestion } from './parse';
import { detectTool, runTool } from './tools';
import { extractEquipment, extractGoals, foldFr, memoOf, pushTopic, summarizeLast, understand } from './understanding';
import { ENGINE_ID, PLAYER_GOAL_LABELS, type Answer, type AssistantContext, type RouteKind } from './types';

/**
 * Orchestrateur conversationnel (phase 13.2.1). Pour chaque message :
 *  1. garde de périmètre (données privées, injection, actions) → refus déterministe, AUCUN modèle de langage ;
 *  2. préférences du joueur (budget, équipe, niveau, objectifs, équipement) retenues dans le contexte, même sans réponse ;
 *  3. compréhension (références, retour de sujet, résumé, précisions) → question explicite, lecture affichée ;
 *  4. choix de la voie : outil de calcul, moteur documentaire (+ recherche sémantique éventuelle), précision demandée ;
 *  5. SEULEMENT si le mode et les plafonds l'autorisent ET que le modèle apporte une valeur (suivi, synthèse, comparaison, rattrapage
 *     d'une réponse peu sûre) : synthèse rédigée, vérifiée, ajoutée sans jamais remplacer la réponse déterministe.
 * Une absence de réponse (NO_ANSWER) ou une demande de précision ne va JAMAIS au modèle : il n'aurait aucun fait et inventerait.
 */
export interface ConverseDeps extends EngineDeps {
  llm?: { gateway: LlmGateway; settings: () => Promise<LlmSettingsData> | LlmSettingsData } | null;
}
export interface ConverseOptions {
  /** Identifiant opaque du demandeur pour les limites (« u:<id> ») ; jamais transmis au fournisseur. */
  userKey: string;
  /** Le site autorise le modèle ; le bot passe toujours false (aucun droit LLM). */
  allowLlm: boolean;
  /** Le membre accepte l'envoi de ses préférences de jeu (budget, joueurs, niveau) au modèle. Faux par défaut. */
  sendPrefs: boolean;
}

const QUESTION_VERBS =
  /\b(quel|quelle|quels|quelles|comment|combien|compare|parle|c'est quoi|donne|propose|cherche|explique|calcule|pourquoi|ou|qui|que|dis)\b|\?/;

/** Libellé court du sujet : les mots-clés de la question (ex. « wipe », « gilet »), sinon le titre de la réponse. */
function topicLabelOf(question: string, ctx: AssistantContext, a: Answer): string {
  const t = parseQuestion(question, {}).topic.trim();
  const words = t
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, 3)
    .join(' ');
  if (words.length >= 3 && a.intent !== 'COMPARE') return words.slice(0, 60);
  void ctx;
  return a.title.replace(/^(Équipement pour|Comparaison|En bref)\s*:?\s*/i, '').slice(0, 60);
}

function withMemory(a: Answer, before: AssistantContext, route: RouteKind, question = ''): Answer {
  const topicLabel = topicLabelOf(question, before, a);
  const topics =
    a.status === 'ANSWER' && topicLabel
      ? pushTopic(before.topics, {
          label: topicLabel,
          slugs: a.sources.map((s) => s.slug).slice(0, 4),
          titles: a.sources.map((s) => s.title.slice(0, 80)).slice(0, 4),
          intent: a.intent,
        })
      : before.topics;
  const context: AssistantContext = { ...a.context };
  if (topics) context.topics = topics;
  if (a.status === 'ANSWER') context.last = memoOf(a);
  else if (before.last) context.last = before.last;
  if (before.goals) context.goals = before.goals;
  if (before.equipment) context.equipment = before.equipment;
  return { ...a, context, route: a.route ?? route };
}

function applyPreferences(question: string, ctx: AssistantContext): { ctx: AssistantContext; noted: string[] } {
  const p = parseQuestion(question, ctx);
  const next: AssistantContext = { ...ctx };
  const noted: string[] = [];
  if (p.budget !== undefined) {
    next.budget = p.budget;
    noted.push(`budget : ${p.budget.toLocaleString('fr-FR')} $`);
  }
  if (p.players !== undefined) {
    next.players = p.players;
    noted.push(`équipe : ${p.players} joueur${p.players > 1 ? 's' : ''}`);
  }
  if (p.experience) {
    next.experience = p.experience;
    noted.push(`niveau : ${p.experience === 'BEGINNER' ? 'débutant' : p.experience === 'EXPERT' ? 'expert' : 'intermédiaire'}`);
  }
  const goals = extractGoals(question);
  if (goals.length) {
    next.goals = [...new Set([...(ctx.goals ?? []), ...goals])].slice(0, 4);
    noted.push(`objectif : ${goals.map((g) => PLAYER_GOAL_LABELS[g]).join(', ')}`);
  }
  const eq = extractEquipment(question);
  if (eq.length) {
    next.equipment = [...new Set([...(ctx.equipment ?? []), ...eq])].slice(0, 8);
    noted.push(`équipement déjà possédé : ${eq.join(', ')}`);
  }
  return { ctx: next, noted };
}

function ackAnswer(noted: string[], ctx: AssistantContext): Answer {
  const follow: string[] = [];
  if (ctx.budget !== undefined)
    follow.push('Quelle arme me conseilles-tu ?', `Que peut-on acheter avec ${ctx.budget.toLocaleString('fr-FR')} $ ?`);
  if (ctx.players !== undefined) follow.push('Quel braquage tenter ?');
  if (!follow.length) follow.push('Quel braquage tenter ?', 'Par quoi commencer ?');
  return {
    engine: ENGINE_ID,
    status: 'ANSWER',
    intent: ctx.intent ?? 'GENERAL',
    title: 'C’est noté',
    summary: `J’en tiens compte pour la suite de la conversation : ${noted.join(' ; ')}.`,
    sections: [],
    tables: [],
    sources: [],
    assumptions: ['Ces préférences restent dans cette conversation ; vous pouvez les modifier à tout moment en me le disant.'],
    warnings: [],
    followUps: follow.slice(0, 3),
    confidence: 'HIGH',
    context: ctx,
    route: 'memory',
  };
}

function privateRefusal(reason: keyof typeof GUARD_MESSAGES, ctx: AssistantContext): Answer {
  return {
    engine: ENGINE_ID,
    status: 'NO_ANSWER',
    intent: 'GENERAL',
    title: 'Je ne peux pas répondre à cela',
    summary: GUARD_MESSAGES[reason],
    sections: [],
    tables: [],
    sources: [],
    assumptions: [],
    warnings: [],
    followUps: ['Quels sont les conseils pour débuter ?', 'Quelle arme acheter avec 50 000 $ ?'],
    confidence: 'HIGH',
    context: ctx,
    route: 'deterministic',
  };
}

function llmUseFor(a: Answer, question: string, interpreted: boolean, cfg: LlmSettingsData): LlmUse | null {
  if (a.status !== 'ANSWER' || a.sources.length === 0) return null;
  const f = foldFr(question);
  if (interpreted && routeAllowed(cfg, 'followup')) return 'followup';
  if (
    a.intent === 'COMPARE' &&
    a.sources.length >= 2 &&
    /\b(meilleur|mieux|conseill|recommand|vaut|choisir|prefer)/.test(f) &&
    routeAllowed(cfg, 'comparison')
  )
    return 'comparison';
  if (
    a.sections.length >= 3 &&
    /\b(explique|resume|synthese|pourquoi|comment choisir|que retenir|en resume)\b/.test(f) &&
    routeAllowed(cfg, 'synthesis')
  )
    return 'synthesis';
  if (a.confidence === 'LOW' && routeAllowed(cfg, 'rescue')) return 'rescue';
  return null;
}

/** Codes de modèle (lettres + chiffres, ex. XR-900) cités dans la question mais absents de toute fiche publiée. */
async function unknownModelCode(deps: ConverseDeps, question: string): Promise<string | null> {
  // Lettres directement suivies de chiffres (PDW90) ou avec un tiret (XR-900) ; jamais « avec 50 000 ».
  const codes = [...question.matchAll(/\b([A-Za-z]{2,5})-?(\d{2,4})\b(?!\s\d{3}\b)/g)].slice(0, 3);
  for (const m of codes) {
    const letters = m[1] ?? '';
    const digits = m[2] ?? '';
    // Mots courants suivis d'un nombre (« top 10 », « niveau 50 ») : pas des noms de modèle.
    if (/^(top|niveau|level|lvl|tier|rang|jour|jours|day|days|min|sec|fps|ping|km|kg|mk)$/i.test(letters)) continue;
    const rows = await deps.prisma.knowledgeEntry.findMany({
      where: {
        status: 'PUBLISHED',
        OR: [{ nameEn: { contains: letters, mode: 'insensitive' } }, { slug: { contains: letters.toLowerCase() } }],
      },
      select: { nameEn: true, nameFr: true, slug: true },
      take: 200,
    });
    const want = `${letters}${digits}`.toLowerCase();
    const squash = (x: string | null): string => (x ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!rows.some((r) => squash(r.nameEn).includes(want) || squash(r.nameFr).includes(want) || squash(r.slug).includes(want)))
      return `${letters.toUpperCase()}-${digits}`;
  }
  return null;
}

export async function converse(deps: ConverseDeps, rawQuestion: string, ctx0: AssistantContext, opts: ConverseOptions): Promise<Answer> {
  const question = rawQuestion.replace(/\s+/g, ' ').trim().slice(0, MAX_QUESTION);

  // 1. Périmètre : refus déterministe, jamais de modèle.
  const reason = guardQuestion(question);
  if (reason === 'INJECTION' || reason === 'PRIVATE' || reason === 'ACTION') return privateRefusal(reason, ctx0);

  // 2. Préférences retenues quoi qu'il arrive.
  const { ctx: ctx1, noted } = applyPreferences(question, ctx0);
  if (noted.length && !QUESTION_VERBS.test(foldFr(question))) return withMemory(ackAnswer(noted, ctx1), ctx1, 'memory');

  // 2 bis. Nom de modèle inexistant (« XR-900 ») : aucune fiche ne le mentionne → on ne l'invente pas.
  const unknown = await unknownModelCode(deps, question);
  if (unknown) {
    return {
      ...privateRefusal('UNPUBLISHED', ctx1),
      title: 'Pas de réponse fiable',
      summary: `Je ne trouve aucun objet nommé « ${unknown} » dans l’encyclopédie : je ne l’invente pas. Vérifiez le nom, ou cherchez-le dans l’encyclopédie.`,
    };
  }

  // 2 ter. Lieu ou objet nommé que l'encyclopédie ne contient pas (« casino de Looty Vegas ») : jamais remplacé par un voisin.
  const proper = ctx1.slugs?.length ? [] : await unknownProperNames(deps.prisma, question, KNOWN_WORDS);
  if (proper.length) {
    return {
      ...privateRefusal('UNPUBLISHED', ctx1),
      title: 'Pas de réponse fiable',
      summary: `Je ne trouve rien sur « ${proper[0]} » dans l’encyclopédie : je ne l’invente pas et je ne le remplace pas par un autre lieu. Vérifiez l’orthographe ou cherchez-le dans l’encyclopédie.`,
    };
  }

  // 3. Compréhension.
  const u = understand(question, ctx1);
  if (u.kind === 'summarize_last') return withMemory(summarizeLast(u.ctx), u.ctx, 'memory');
  if (u.kind === 'clarify') {
    return withMemory(
      {
        engine: ENGINE_ID,
        status: 'CLARIFY',
        intent: ctx1.intent ?? 'GENERAL',
        title: 'Une précision, s’il vous plaît',
        summary: u.question,
        sections: [],
        tables: [],
        sources: [],
        assumptions: [],
        warnings: [],
        followUps: [],
        clarify: { question: u.question, choices: u.choices },
        confidence: 'LOW',
        context: u.ctx,
        route: 'clarify',
      },
      u.ctx,
      'clarify',
    );
  }
  const ctx2 = u.ctx;
  const effective = u.question;
  const interpretedAs = u.kind === 'rewrite' ? u.interpretedAs : undefined;

  // 4. Voie : outil de calcul ou moteur documentaire.
  const call = detectTool(effective);
  let answer: Answer;
  if (call) {
    answer = await runTool(deps.prisma, call, effective, ctx2);
    answer = { ...answer, context: { ...ctx2, ...(answer.context.budget !== undefined ? { budget: answer.context.budget } : {}) } };
  } else {
    answer = await askAssistant(deps, effective, ctx2);
  }
  if (interpretedAs) answer = { ...answer, interpretedAs };
  const route: RouteKind =
    answer.route ??
    (answer.status === 'CLARIFY' ? 'clarify' : answer.semantic ? 'semantic' : answer.sources.length ? 'document_search' : 'deterministic');
  answer = { ...answer, route };

  // 5. Modèle de langage : seulement s'il apporte quelque chose et si tout l'autorise.
  if (opts.allowLlm && deps.llm) {
    const cfg = effectiveSettings(await deps.llm.settings());
    const use = llmUseFor(answer, effective, interpretedAs !== undefined, cfg);
    if (use) {
      const prefs = opts.sendPrefs && cfg.sendPreferences ? prefsOf(ctx2) : null;
      const r = await enrichWithLlm(deps.llm.gateway, opts.userKey, effective, answer, use, prefs);
      if (r.used) answer = r.answer;
    }
  }
  return withMemory(answer, ctx2, route, effective);
}
