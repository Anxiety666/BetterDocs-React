import { fold, queryTerms } from '../knowledge/normalize';
import { TRACK_IDS, type ModuleStatus, type QuizQuestion } from './types';

/** Fonctions pures de ZOBIUM ACADEMY (testables sans base). */

export interface QuizResult {
  score: number;
  max: number;
  /** Une correction par question, TOUJOURS expliquée. */
  results: { correct: boolean; chosen: number | null; answer: number; explain: string }[];
}

/** Note un quiz. Une réponse absente ou hors bornes compte comme fausse (jamais d'exception). */
export function gradeQuiz(quiz: QuizQuestion[], answers: readonly (number | null | undefined)[]): QuizResult {
  const results = quiz.map((question, i) => {
    const raw = answers[i];
    const chosen = typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw < question.choices.length ? raw : null;
    return { correct: chosen === question.answer, chosen, answer: question.answer, explain: question.explain };
  });
  return { score: results.filter((r) => r.correct).length, max: quiz.length, results };
}

export interface ModuleInput {
  slug: string;
  trackId: string;
  position: number;
  title: string;
  summary: string;
  objectives: string[];
  body: string;
  tips: string[];
  checklist: string[];
  quiz: QuizQuestion[];
  readingSlugs: string[];
  minutes: number;
  status: ModuleStatus;
}

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,80}$/u;
const ENTRY_SLUG_RE = /^[a-z0-9][a-z0-9._-]{0,120}$/u;
const HAS_LINK = /(https?:\/\/|www\.|discord\.gg|<[a-z/!][^>]*>)/iu;

/** Valide un module (création/édition par le staff). Retourne la liste des problèmes (vide = valide). Jamais de lien ni de HTML. */
export function validateModule(m: Partial<ModuleInput>): string[] {
  const out: string[] = [];
  const text = (label: string, v: string | undefined, max: number, min = 0) => {
    if (typeof v !== 'string') {
      out.push(`${label} : valeur absente.`);
      return;
    }
    const t = v.trim();
    if (t.length < min) out.push(`${label} : au moins ${min} caractères.`);
    if (t.length > max) out.push(`${label} : ${max} caractères au plus.`);
    if (HAS_LINK.test(v)) out.push(`${label} : ni lien ni HTML (indiquez plutôt le nom d’une fiche de l’encyclopédie).`);
  };
  if (!m.slug || !SLUG_RE.test(m.slug)) out.push('Identifiant : minuscules, chiffres et tirets (80 caractères au plus).');
  if (!m.trackId || !(TRACK_IDS as readonly string[]).includes(m.trackId)) out.push('Parcours inconnu.');
  if (!Number.isInteger(m.position) || (m.position ?? -1) < 0 || (m.position ?? 0) > 99) out.push('Position : entier de 0 à 99.');
  if (!Number.isInteger(m.minutes) || (m.minutes ?? 0) < 1 || (m.minutes ?? 0) > 60) out.push('Durée : 1 à 60 minutes.');
  text('Titre', m.title, 80, 3);
  text('Résumé', m.summary, 300);
  text('Contenu', m.body, 8000);
  const list = (label: string, v: string[] | undefined, maxItems: number, maxLen: number) => {
    if (!Array.isArray(v)) {
      out.push(`${label} : liste absente.`);
      return;
    }
    if (v.length > maxItems) out.push(`${label} : ${maxItems} éléments au plus.`);
    for (const s of v) text(label, s, maxLen, 1);
  };
  list('Objectifs', m.objectives, 6, 200);
  list('Astuces', m.tips, 8, 300);
  list('Liste de contrôle', m.checklist, 10, 160);
  if (!Array.isArray(m.readingSlugs) || m.readingSlugs.length > 8 || m.readingSlugs.some((s) => !ENTRY_SLUG_RE.test(s)))
    out.push('Lectures : 8 fiches au plus, identifiants valides.');
  if (!Array.isArray(m.quiz) || m.quiz.length > 10) out.push('Quiz : 10 questions au plus.');
  else
    m.quiz.forEach((q, i) => {
      const at = `Question ${i + 1}`;
      text(`${at} (énoncé)`, q.q, 240, 5);
      text(`${at} (correction)`, q.explain, 600, 5);
      if (!Array.isArray(q.choices) || q.choices.length < 2 || q.choices.length > 5) out.push(`${at} : de 2 à 5 choix.`);
      else {
        q.choices.forEach((c) => text(`${at} (choix)`, c, 140, 1));
        if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.choices.length)
          out.push(`${at} : la bonne réponse doit être l’un des choix.`);
      }
    });
  return out;
}

export interface SearchableModule {
  slug: string;
  trackId: string;
  title: string;
  summary: string;
  objectives: string[];
  tips: string[];
  body: string;
}

/** Recherche intelligente : mots normalisés (accents, casse), synonymes FR/EN de l'encyclopédie, titre > résumé > objectifs > astuces > texte. */
export function searchModules<T extends SearchableModule>(modules: readonly T[], query: string, limit = 8): { module: T; score: number }[] {
  const { words, expanded } = queryTerms(query);
  if (words.length === 0) return [];
  const terms = [...new Set([...words, ...expanded])];
  const scored = modules.map((module) => {
    const title = fold(module.title);
    const summary = fold(module.summary);
    const rest = fold([...module.objectives, ...module.tips].join(' '));
    const body = fold(module.body);
    let score = 0;
    for (const w of words) {
      if (title.includes(w)) score += 6;
      if (summary.includes(w)) score += 4;
      if (rest.includes(w)) score += 3;
      if (body.includes(w)) score += 1;
    }
    for (const t of terms) {
      if (words.includes(t)) continue;
      if (title.includes(t)) score += 2;
      else if (summary.includes(t) || rest.includes(t)) score += 1;
    }
    return { module, score };
  });
  return scored
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.module.slug.localeCompare(b.module.slug))
    .slice(0, limit);
}

/** Ordre de lecture proposé : le premier module non terminé du parcours le plus bas, sinon rien. */
export function nextModule<T extends { slug: string; trackId: string; position: number }>(
  modules: readonly T[],
  done: ReadonlySet<string>,
): T | null {
  const order = (t: string) => (TRACK_IDS as readonly string[]).indexOf(t);
  const sorted = [...modules].sort((a, b) => order(a.trackId) - order(b.trackId) || a.position - b.position);
  return sorted.find((m) => !done.has(m.slug)) ?? null;
}
