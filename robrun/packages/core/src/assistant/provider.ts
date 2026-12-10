import type { Answer, AssistantContext, Intent } from './types';
import { ENGINE_ID } from './types';
import { askAssistant, type EngineDeps } from './engine';

/**
 * Point d'extension pour un futur modèle de langage (RAG) : aucune dépendance, aucun service payant n'est branché aujourd'hui.
 * Un fournisseur doit déclarer honnêtement `usesLanguageModel`. L'interface web et les commandes Discord ne dépendent que de `Answer`.
 */
export interface AnswerProvider {
  readonly id: string;
  readonly usesLanguageModel: boolean;
  answer(question: string, ctx: AssistantContext, opts?: { forceIntent?: Intent }): Promise<Answer>;
}

export function rulesProvider(deps: EngineDeps): AnswerProvider {
  return { id: ENGINE_ID, usesLanguageModel: false, answer: (q, ctx, opts) => askAssistant(deps, q, ctx, opts) };
}

/**
 * Contexte « RAG » qu'un futur fournisseur LLM recevrait : uniquement des extraits de fiches publiées, avec leur fiabilité. Il ne contient
 * ni identité ni donnée de clan, et c'est l'appelant qui décide de l'envoyer (ou non) à un service externe, avec autorisation expresse.
 */
export interface RagContext {
  question: string;
  facts: string[];
  sources: { slug: string; title: string; reliability: string }[];
}
export function ragContextOf(question: string, a: Answer): RagContext {
  return {
    question: question.slice(0, 400),
    facts: [a.summary, ...a.sections.flatMap((s) => s.lines)].slice(0, 20),
    sources: a.sources.map((s) => ({ slug: s.slug, title: s.title, reliability: s.reliability })),
  };
}
