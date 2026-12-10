import type { Answer, AssistantContext } from '@robrun/core';

/**
 * Mémoire TEMPORAIRE de ZOBIUM INTELLIGENCE côté bot : rien n'est écrit en base (le rôle PostgreSQL du bot n'a aucun droit sur les tables
 * de l'assistant). Contexte par utilisateur (budget, équipe…) et réponses affichées (pour les boutons), tous deux perdus après 15 minutes
 * d'inactivité ou au redémarrage du bot : le bouton répond alors « réponse expirée ».
 */
export const SESSION_TTL_MS = 15 * 60_000;
const MAX_CONTEXTS = 2000;
const MAX_ANSWERS = 2000;

export interface AnswerSession {
  userId: string;
  command: string;
  question: string;
  answer: Answer;
  page: number;
  at: number;
}

export class AssistantSessions {
  private contexts = new Map<string, { ctx: AssistantContext; at: number }>();
  private answers = new Map<string, AnswerSession>();
  private seq = 0;
  constructor(private readonly clock: () => number = Date.now) {}

  private sweep(): void {
    const cut = this.clock() - SESSION_TTL_MS;
    for (const [k, v] of this.contexts) if (v.at < cut) this.contexts.delete(k);
    for (const [k, v] of this.answers) if (v.at < cut) this.answers.delete(k);
    for (const m of [this.contexts, this.answers] as Map<string, unknown>[]) {
      const max = m === (this.contexts as Map<string, unknown>) ? MAX_CONTEXTS : MAX_ANSWERS;
      while (m.size > max) m.delete(m.keys().next().value!);
    }
  }

  context(userId: string): AssistantContext {
    this.sweep();
    return this.contexts.get(userId)?.ctx ?? {};
  }
  setContext(userId: string, ctx: AssistantContext): void {
    this.contexts.set(userId, { ctx, at: this.clock() });
  }
  clearContext(userId: string): void {
    this.contexts.delete(userId);
  }

  /** Identifiant court (10 caractères a-z0-9) : le `custom_id` complet reste très en dessous de la limite de 100 caractères. */
  put(s: Omit<AnswerSession, 'at' | 'page'>): string {
    this.sweep();
    const sid =
      `${(this.clock() % 1_679_616).toString(36)}${(++this.seq % 1_679_616).toString(36)}${Math.random().toString(36).slice(2, 8)}`
        .replace(/[^a-z0-9]/g, '')
        .padEnd(10, '0')
        .slice(0, 10);
    this.answers.set(sid, { ...s, page: 0, at: this.clock() });
    return sid;
  }
  get(sid: string): AnswerSession | undefined {
    this.sweep();
    return this.answers.get(sid);
  }
  touch(sid: string, page: number): void {
    const s = this.answers.get(sid);
    if (s) {
      s.page = page;
      s.at = this.clock();
    }
  }
}
