'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client-api';

interface Mod {
  slug: string;
  title: string;
  summary: string;
  minutes: number;
  done: boolean;
  bestScore: number | null;
  bestMax: number | null;
  favorite: boolean;
}
type Level = 'DEBUTANT' | 'INTERMEDIAIRE' | 'EXPERT';
const LEVELS: { id: Level; label: string; hint: string }[] = [
  { id: 'DEBUTANT', label: 'Débutant', hint: 'Je découvre ROB RUN ou je reprends après un Wipe' },
  { id: 'INTERMEDIAIRE', label: 'Intermédiaire', hint: 'Je connais les bases et je veux braquer et gagner plus sûrement' },
  { id: 'EXPERT', label: 'Expert', hint: 'Je vise les grands braquages, la production ou l’organisation d’un clan' },
];
interface Track {
  id: string;
  level: Level;
  title: string;
  promise: string;
  audience: string;
  guide: {
    objective: string;
    learn: string[];
    order: string;
    example: string;
    exercise: string;
    next: string | null;
  };
  modules: Mod[];
  done: number;
}
interface Overview {
  tracks: Track[];
  next: { slug: string; title: string } | null;
  totalMinutes: number;
}
interface Hit {
  slug: string;
  title: string;
  summary: string;
}

/** Accueil de l'académie : cinq parcours, reprise, favoris et recherche. Le suivi est facultatif : rien n'est enregistré sans votre demande. */
export function AcademyHome({ initial, csrfToken }: { initial: Overview; csrfToken: string }) {
  const [data, setData] = useState(initial);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [level, setLevel] = useState<Level | 'ALL'>('ALL');

  useEffect(() => {
    if (q.trim().length < 2) return undefined;
    const t = setTimeout(() => {
      void api<{ results: Hit[] }>(`/api/academy?q=${encodeURIComponent(q.trim())}`, csrfToken).then((r) =>
        setHits(r.ok ? r.data.results : []),
      );
    }, 250);
    return () => clearTimeout(t);
  }, [q, csrfToken]);

  const favorites = data.tracks.flatMap((t) => t.modules.filter((m) => m.favorite));
  const doneCount = data.tracks.reduce((s, t) => s + t.done, 0);

  async function reset() {
    const r = await api<{ deleted: number }>('/api/academy/progress', csrfToken, { method: 'DELETE' });
    if (!r.ok) return setMsg(r.message);
    setMsg('Votre progression a été effacée.');
    setData((d) => ({
      ...d,
      next: d.tracks[0]?.modules[0] ? { slug: d.tracks[0].modules[0].slug, title: d.tracks[0].modules[0].title } : null,
      tracks: d.tracks.map((t) => ({
        ...t,
        done: 0,
        modules: t.modules.map((m) => ({ ...m, done: false, bestScore: null, bestMax: null })),
      })),
    }));
  }

  return (
    <div className="space-y-8">
      <p className="card border-ok/40 p-4 text-sm" role="note">
        Les parcours sont des niveaux de lecture : ils <strong>n’attribuent aucun rôle Discord</strong> et ne donnent aucun droit. Votre
        progression n’est enregistrée que si vous le demandez, à la fin d’un module.
      </p>

      <div>
        <label htmlFor="ac-search" className="label">
          Rechercher un module
        </label>
        <input
          id="ac-search"
          type="search"
          className="input"
          value={q}
          maxLength={80}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Ex. braquage, clé, blanchiment"
        />
        {q.trim().length >= 2 && hits && (
          <ul className="mt-2 space-y-2" aria-live="polite">
            {hits.length === 0 && (
              <li className="text-sm text-dim">Aucun module ne correspond. Essayez un autre mot, ou cherchez dans l’encyclopédie.</li>
            )}
            {hits.map((h) => (
              <li key={h.slug}>
                <Link href={`/academie/${h.slug}`} className="card block min-h-11 p-3 hover:border-signal">
                  <span className="font-medium">{h.title}</span>
                  <span className="block text-sm text-dim">{h.summary}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      {data.next && (
        <section className="card flex flex-wrap items-center justify-between gap-3 p-5" aria-label="Reprendre">
          <div>
            <p className="eyebrow">{doneCount > 0 ? 'Reprendre' : 'Commencer'}</p>
            <p className="text-lg font-display font-medium">{data.next.title}</p>
          </div>
          <Link href={`/academie/${data.next.slug}`} className="btn btn-primary min-h-11">
            {doneCount > 0 ? 'Continuer' : 'Commencer le parcours'}
          </Link>
        </section>
      )}

      {favorites.length > 0 && (
        <section aria-labelledby="ac-fav" className="space-y-2">
          <h2 id="ac-fav" className="text-lg font-display font-medium">
            Mes favoris
          </h2>
          <ul className="flex flex-wrap gap-2">
            {favorites.map((m) => (
              <li key={m.slug}>
                <Link href={`/academie/${m.slug}`} className="btn min-h-11">
                  ★ {m.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Choisir mon niveau" className="space-y-2">
        <p className="label">Mon niveau</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrer les parcours par niveau">
          {[{ id: 'ALL' as const, label: 'Tous les niveaux', hint: '' }, ...LEVELS].map((l) => (
            <button
              key={l.id}
              type="button"
              className={`btn min-h-11 ${level === l.id ? 'btn-primary' : ''}`}
              aria-pressed={level === l.id}
              onClick={() => setLevel(l.id)}
            >
              {l.label}
            </button>
          ))}
        </div>
        <p className="text-sm text-dim" aria-live="polite">
          {level === 'ALL'
            ? 'Trois niveaux, cinq parcours : commencez par Débutant si vous hésitez, chaque module prépare le suivant.'
            : LEVELS.find((l) => l.id === level)?.hint}
        </p>
      </section>

      {data.tracks
        .filter((t) => level === 'ALL' || t.level === level)
        .map((t) => (
          <section key={t.id} aria-labelledby={`tr-${t.id}`} className="space-y-3">
            <div>
              <h2 id={`tr-${t.id}`} className="text-xl font-display font-medium">
                {t.title} <span className="ml-2 font-sans text-xs font-normal text-dim">{LEVELS.find((l) => l.id === t.level)?.label}</span>
              </h2>
              <div
                className="my-2 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-line"
                role="progressbar"
                aria-label={`Progression du parcours ${t.title}`}
                aria-valuemin={0}
                aria-valuemax={t.modules.length}
                aria-valuenow={t.done}
              >
                <div
                  className="h-full bg-ok"
                  style={{ width: `${t.modules.length ? Math.round((t.done / t.modules.length) * 100) : 0}%` }}
                />
              </div>
              <p className="text-sm text-dim">{t.promise}</p>
              <p className="text-xs text-dim">
                Pour : {t.audience} · {t.done} / {t.modules.length} terminé{t.done > 1 ? 's' : ''}
              </p>
            </div>
            <details className="card px-4 text-sm">
              <summary className="flex min-h-11 cursor-pointer items-center font-medium">
                <span aria-hidden className="mr-2 text-dim">
                  +
                </span>
                Objectif, méthode et suite du parcours
              </summary>
              <div className="space-y-3 pb-4 pt-1">
                <p>
                  <span className="font-medium">À la fin, vous saurez :</span> {t.guide.objective}
                </p>
                <div>
                  <p className="font-medium">Au programme, dans l’ordre</p>
                  <ol className="ml-5 list-decimal text-dim">
                    {t.guide.learn.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ol>
                  <p className="mt-1 text-dim">{t.guide.order}</p>
                </div>
                <p>
                  <span className="font-medium">Exemple concret :</span> {t.guide.example}
                </p>
                <p>
                  <span className="font-medium">À essayer en jeu :</span> {t.guide.exercise}
                </p>
                <p className="text-dim">
                  Chaque module se termine par un quiz corrigé et une liste de contrôle. Ce parcours ne reprend que des informations
                  recoupées de l’encyclopédie ; les points encore incertains sont signalés dans la fiche « Points à confirmer ».
                  {t.guide.next && (
                    <>
                      {' '}
                      <span className="text-ink">Ensuite :</span> parcours{' '}
                      {data.tracks.find((x) => x.id === t.guide.next)?.title ?? t.guide.next}.
                    </>
                  )}
                </p>
              </div>
            </details>
            <ol className="grid gap-3 sm:grid-cols-2">
              {t.modules.map((m) => (
                <li key={m.slug}>
                  <Link href={`/academie/${m.slug}`} className="card block h-full min-h-11 p-4 hover:border-signal">
                    <span className="flex items-start justify-between gap-2">
                      <span className="font-medium">{m.title}</span>
                      {m.done && (
                        <span className="shrink-0 text-xs text-ok" title="Terminé">
                          ✓ terminé
                        </span>
                      )}
                    </span>
                    <span className="mt-1 block text-sm text-dim">{m.summary}</span>
                    <span className="mt-2 block text-xs tabular-nums text-dim">
                      {m.minutes} min{m.bestScore !== null && m.bestMax ? ` · quiz ${m.bestScore}/${m.bestMax}` : ''}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        ))}

      <section className="flex flex-wrap items-center gap-3 text-sm text-dim" aria-label="Ma progression">
        <span>
          {doneCount} module{doneCount > 1 ? 's' : ''} terminé{doneCount > 1 ? 's' : ''} · environ {data.totalMinutes} min au total.
        </span>
        {doneCount > 0 && (
          <button type="button" className="btn min-h-11" onClick={() => void reset()}>
            Effacer ma progression
          </button>
        )}
        {msg && <span role="status">{msg}</span>}
      </section>
    </div>
  );
}
