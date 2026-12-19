'use client';

import { useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/client-api';
import { ACADEMY_ICON } from '@/lib/premium-art';
import { GameIcon } from '../ui/game-icon';
import { useFeedback } from '../feedback';

interface Result {
  score: number;
  max: number;
  results: { correct: boolean; chosen: number | null; answer: number; explain: string }[];
}
export interface PlayerProps {
  csrfToken: string;
  slug: string;
  questions: { q: string; choices: string[] }[];
  checklist: string[];
  initialFavorite: boolean;
  alreadyDone: boolean;
  /** Suite naturelle une fois le module terminé : module suivant et fiches à lire (jamais d'impasse). */
  next?: { following: { slug: string; title: string } | null; reading: { slug: string; title: string }[] };
}

/** Liste de contrôle (locale), quiz corrigé avec explications, favori et enregistrement facultatif de la progression. */
export function ModulePlayer({ csrfToken, slug, questions, checklist, initialFavorite, alreadyDone, next }: PlayerProps) {
  const fb = useFeedback();
  const [checked, setChecked] = useState<boolean[]>(() => checklist.map(() => false));
  const [answers, setAnswers] = useState<(number | null)[]>(() => questions.map(() => null));
  const [result, setResult] = useState<Result | null>(null);
  const [save, setSave] = useState(false);
  const [saved, setSaved] = useState(alreadyDone);
  const [fav, setFav] = useState(initialFavorite);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const r = await api<{ result: Result | null; saved: boolean }>(`/api/academy/modules/${slug}`, csrfToken, {
      method: 'POST',
      json: { answers: questions.length ? answers : null, save },
    });
    setBusy(false);
    if (!r.ok) return setErr(r.message);
    setResult(r.data.result);
    if (r.data.saved) {
      setSaved(true);
      fb.success('Progression enregistrée.');
    }
  }
  async function toggleFav() {
    const r = await api(`/api/academy/favorites`, csrfToken, { method: 'POST', json: { kind: 'MODULE', ref: slug, on: !fav } });
    if (r.ok) {
      setFav(!fav);
      fb.success(fav ? 'Module retiré de vos favoris.' : 'Module ajouté à vos favoris.');
    } else setErr(r.message);
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn min-h-11" aria-pressed={fav} onClick={() => void toggleFav()}>
          {fav ? '★ Dans mes favoris' : '☆ Ajouter aux favoris'}
        </button>
      </div>

      {checklist.length > 0 && (
        <section aria-labelledby="mp-check" className="card p-5">
          <h2 id="mp-check" className="text-lg font-display font-medium">
            Liste de contrôle
          </h2>
          <ul className="mt-3 space-y-1">
            {checklist.map((c, i) => (
              <li key={c}>
                <label className="flex min-h-11 items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    className="size-5 accent-[var(--color-crimson)]"
                    checked={checked[i] ?? false}
                    onChange={() => setChecked((cur) => cur.map((v, j) => (j === i ? !v : v)))}
                  />
                  {c}
                </label>
              </li>
            ))}
          </ul>
          <p className="hint">Cochez pour votre confort : cette liste n’est pas enregistrée.</p>
        </section>
      )}

      <form onSubmit={(e) => void submit(e)} className="card space-y-5 p-5" aria-labelledby="mp-quiz">
        <h2 id="mp-quiz" className="text-lg font-display font-medium">
          {questions.length ? 'Quiz' : 'Terminer le module'}
        </h2>
        {questions.map((q, i) => (
          <fieldset key={q.q} className="space-y-2" disabled={result !== null}>
            <legend className="font-medium">
              {i + 1}. {q.q}
            </legend>
            {q.choices.map((c, j) => {
              const r = result?.results[i];
              const tone = r ? (j === r.answer ? 'border-ok' : j === r.chosen ? 'border-crimson' : 'border-line') : 'border-line';
              return (
                <label key={c} className={`flex min-h-11 items-center gap-3 rounded-lg border px-3 text-sm ${tone}`}>
                  <input
                    type="radio"
                    name={`q${i}`}
                    checked={answers[i] === j}
                    onChange={() => setAnswers((cur) => cur.map((v, k) => (k === i ? j : v)))}
                  />
                  {c}
                </label>
              );
            })}
            {result?.results[i] && (
              <p className="text-sm" role="status">
                <strong>{result.results[i].correct ? 'Correct.' : 'Pas tout à fait.'}</strong> {result.results[i].explain}
              </p>
            )}
          </fieldset>
        ))}
        {result === null && (
          <>
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <input type="checkbox" className="size-5" checked={save} onChange={(e) => setSave(e.target.checked)} />
              Enregistrer ma progression (facultatif)
            </label>
            <button className="btn btn-primary min-h-11" disabled={busy}>
              {questions.length ? 'Corriger mes réponses' : 'Marquer comme terminé'}
            </button>
          </>
        )}
        {result && (
          <p className="flex items-center gap-3 text-lg font-display" role="status">
            <GameIcon id={ACADEMY_ICON.target} size={40} />
            Score : {result.score} / {result.max}
            {saved ? ' — progression enregistrée.' : ''}
          </p>
        )}
        {result === null && saved && <p className="text-sm text-dim">Ce module figure déjà dans votre progression.</p>}
        {(result !== null || saved) && next && (
          <div className="rounded-2xl bg-[var(--u-soft)] p-4">
            <p className="font-display text-base">Et maintenant ?</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {next.following && (
                <Link href={`/academie/${next.following.slug}`} className="btn btn-primary min-h-11">
                  Module suivant : {next.following.title} →
                </Link>
              )}
              {!next.following && (
                <Link href="/academie" className="btn btn-primary min-h-11">
                  Choisir un autre parcours
                </Link>
              )}
              {next.reading.slice(0, 2).map((r) => (
                <Link key={r.slug} href={`/encyclopedie/${r.slug}`} className="btn min-h-11">
                  Lire : {r.title}
                </Link>
              ))}
              <Link href="/strategie" className="btn min-h-11">
                Mettre en pratique dans STRATEGY
              </Link>
            </div>
          </div>
        )}
        {err && (
          <p role="alert" className="text-sm text-signal">
            {err}
          </p>
        )}
      </form>
    </div>
  );
}
