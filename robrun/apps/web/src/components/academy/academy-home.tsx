'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client-api';
import { ACADEMY_ICON } from '@/lib/premium-art';
import { GameIcon } from '../ui/game-icon';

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

/**
 * Carnet d'accomplissement : jalons calculés UNIQUEMENT depuis la progression réelle (modules validés, meilleurs scores de quiz).
 * Aucun titre n'est attribué à Discord, aucun rôle n'est modifié : c'est un repère personnel, effacé avec la progression.
 */
function Milestones({ tracks, doneCount, totalModules }: { tracks: Track[]; doneCount: number; totalModules: number }) {
  const perfect = tracks.some((t) => t.modules.some((m) => m.bestMax !== null && m.bestScore === m.bestMax));
  const trackDone = tracks.filter((t) => t.modules.length > 0 && t.done === t.modules.length).length;
  const steps = [
    { id: 'first', label: 'Premier module validé', ok: doneCount >= 1 },
    { id: 'perfect', label: 'Quiz sans faute', ok: perfect },
    { id: 'track', label: 'Un parcours terminé', ok: trackDone >= 1 },
    { id: 'half', label: 'La moitié de l’Académie', ok: totalModules > 0 && doneCount * 2 >= totalModules },
    { id: 'all', label: 'Académie complète', ok: totalModules > 0 && doneCount === totalModules },
  ];
  const got = steps.filter((x) => x.ok).length;
  const nextStep = steps.find((x) => !x.ok);
  return (
    <section aria-labelledby="ac-jalons" className="da-raised p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="ac-jalons" className="sec-title flex items-center gap-3">
          <GameIcon
            id={got === steps.length ? ACADEMY_ICON.podium : trackDone >= 1 ? ACADEMY_ICON.diploma : ACADEMY_ICON.target}
            size={48}
            className="ac-carnet-icon"
          />
          Votre carnet
        </h2>
        <p className="text-sm text-dim tabular-nums">
          {got} jalon{got > 1 ? 's' : ''} sur {steps.length}
        </p>
      </div>
      <ol className="ac-jalons mt-4">
        {steps.map((x) => (
          <li key={x.id} data-ok={x.ok ? 'oui' : 'non'}>
            <span className="ac-jalon-mark" aria-hidden="true">
              {x.ok ? '✓' : ''}
            </span>
            <span>
              {x.label}
              <span className="sr-only">{x.ok ? ' : atteint' : ' : à venir'}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm text-dim">
        {got === steps.length
          ? 'Toute l’Académie est validée : vous pouvez rouvrir un module pour réviser à votre rythme.'
          : nextStep
            ? `Prochain jalon : ${nextStep.label.toLowerCase()}.`
            : ''}
      </p>
    </section>
  );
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
  const totalModules = data.tracks.reduce((s, t) => s + t.modules.length, 0);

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
    <div className="space-y-6 sm:space-y-8">
      {data.next && (
        <section className="da-board da-brackets flex flex-wrap items-center justify-between gap-4 p-6 sm:p-8" aria-label="Reprendre">
          <div className="flex items-center gap-4">
            <div
              className="ring !w-16"
              style={{ '--p': totalModules ? Math.round((doneCount / totalModules) * 100) : 0 } as React.CSSProperties}
              role="img"
              aria-label={`${doneCount} modules validés sur ${totalModules}`}
            >
              <span>
                {doneCount}/{totalModules}
              </span>
            </div>
            <div>
              <p className="da-label">{doneCount > 0 ? 'PROCHAINE ÉTAPE' : 'VOTRE PREMIER PAS'}</p>
              <p className="display mt-1 text-2xl sm:text-3xl">{data.next.title}</p>
              <p className="text-sm text-dim">
                {doneCount > 0 ? 'Bien joué, la suite est prête.' : 'Quatre à cinq minutes, un quiz corrigé à la fin.'}
              </p>
            </div>
          </div>
          <Link href={`/academie/${data.next.slug}`} className="btn btn-primary !min-h-12 !px-5">
            {doneCount > 0 ? 'Continuer' : 'Commencer le parcours'}
          </Link>
        </section>
      )}

      <Milestones tracks={data.tracks} doneCount={doneCount} totalModules={totalModules} />

      <nav aria-label="Les cinq parcours" className="da-raised p-5 sm:p-6">
        <p className="da-label mb-4">LES CINQ PARCOURS</p>
        <ol className="scroll-snap-row -mx-1 items-stretch sm:!grid sm:grid-cols-5 sm:overflow-visible">
          {data.tracks.map((t, i) => {
            const pct = t.modules.length ? Math.round((t.done / t.modules.length) * 100) : 0;
            const here = data.next ? t.modules.some((m) => m.slug === data.next!.slug) : false;
            return (
              <li key={t.id} className="relative w-[44%] px-1 sm:w-auto">
                <a href={`#tr-${t.id}`} className={`da-step ${here ? 'da-step-on' : ''} ${pct === 100 ? 'da-step-done' : ''}`}>
                  <span className="da-step-n" aria-hidden="true">
                    {pct === 100 ? '✓' : i + 1}
                  </span>
                  <span className="block font-medium leading-snug">{t.title}</span>
                  <span className="block text-xs text-dim">{LEVELS.find((l) => l.id === t.level)?.label}</span>
                  <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                    <span className="block h-full rounded-full bg-[var(--u)]" style={{ width: `${pct}%` }} />
                  </span>
                  <span className="mt-1 block text-xs tabular-nums text-muted">
                    {t.done} / {t.modules.length}
                  </span>
                </a>
              </li>
            );
          })}
        </ol>
      </nav>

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

      {favorites.length > 0 && (
        <section aria-labelledby="ac-fav" className="space-y-2">
          <h2 id="ac-fav" className="sec-title">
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
          <section key={t.id} id={`tr-${t.id}`} aria-labelledby={`tr-${t.id}-h`} className="scroll-mt-20 space-y-3">
            <div className="da-raised p-5 sm:p-6">
              <h2 id={`tr-${t.id}-h`} className="display text-2xl sm:text-3xl">
                {t.title} <span className="ml-2 font-sans text-xs font-normal text-dim">{LEVELS.find((l) => l.id === t.level)?.label}</span>
              </h2>
              <div
                className="my-3 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-white/10"
                role="progressbar"
                aria-label={`Progression du parcours ${t.title}`}
                aria-valuemin={0}
                aria-valuemax={t.modules.length}
                aria-valuenow={t.done}
              >
                <div
                  className="h-full rounded-full bg-[var(--u)]"
                  style={{ width: `${t.modules.length ? Math.round((t.done / t.modules.length) * 100) : 0}%` }}
                />
              </div>
              <p className="text-sm text-dim">{t.promise}</p>
              <p className="text-xs text-dim">
                Pour : {t.audience} · {t.done} / {t.modules.length} terminé{t.done > 1 ? 's' : ''}
              </p>
            </div>
            <details className="card px-4 text-sm">
              <summary className="flex py-3 cursor-pointer items-center font-medium">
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
            <ol className="relative space-y-3 before:absolute before:bottom-6 before:left-[1.4rem] before:top-6 before:w-px before:bg-white/10">
              {t.modules.map((m, i) => (
                <li key={m.slug} className="relative pl-14">
                  <span
                    className={`absolute left-0 top-3 grid size-11 place-items-center rounded-full text-sm font-semibold ${m.done ? 'bg-ok/20 text-ok' : data.next?.slug === m.slug ? 'bg-[var(--u)] text-ink' : 'bg-panel-3 text-dim'}`}
                    aria-hidden="true"
                  >
                    {m.done ? '✓' : i + 1}
                  </span>
                  <Link
                    href={`/academie/${m.slug}`}
                    className={`block min-h-11 p-4 transition-colors ${data.next?.slug === m.slug ? 'da-board' : 'card hover:bg-panel-3'}`}
                  >
                    {!m.done && data.next?.slug === m.slug && <span className="da-label mb-1 block">PROCHAINE ÉTAPE</span>}
                    <span className="flex items-start justify-between gap-2">
                      <span className="font-medium">{m.title}</span>
                      {m.done && (
                        <span className="shrink-0 text-xs text-ok" title="Terminé">
                          terminé
                        </span>
                      )}
                    </span>
                    <span className="mt-1 block text-sm text-dim">{m.summary}</span>
                    <span className="mt-2 block text-xs tabular-nums text-muted">
                      {m.minutes} min{m.bestScore !== null && m.bestMax ? ` · quiz ${m.bestScore}/${m.bestMax}` : ''}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        ))}

      <details className="rounded-xl bg-ok/10 px-4 text-sm shadow-[inset_3px_0_0_var(--color-ok)]" open>
        <summary className="flex py-3 cursor-pointer items-center font-medium">À savoir sur les parcours</summary>
        <p className="pb-4" role="note">
          Les parcours sont des niveaux de lecture : ils <strong>n’attribuent aucun rôle Discord</strong> et ne donnent aucun droit. Votre
          progression n’est enregistrée que si vous le demandez, à la fin d’un module.
        </p>
      </details>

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
