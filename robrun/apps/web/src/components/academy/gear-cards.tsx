'use client';

import Link from 'next/link';
import { useState } from 'react';
import { GameItemVisual, useGameImage } from '../assets/game-images';
import { glyphKindOf } from '../../lib/glyph-kind';

export interface GearCardView {
  slug: string;
  name: string;
  category: string;
  itemType: string | null;
  hasEntry: boolean;
  strategyTab: 'armes' | 'vehicules' | 'equipement' | null;
}
export interface VisualQuestionView {
  imageSlug: string;
  choices: { slug: string; name: string }[];
  answer: number;
}

const TAB_LABEL = { armes: 'Comparer dans STRATEGY', vehicules: 'Voir dans STRATEGY', equipement: 'Composer dans STRATEGY' } as const;

/** Fiches d'équipement d'un module : l'image du catalogue central si elle est validée, sinon la silhouette originale (signalée). */
export function GearCards({ cards }: { cards: GearCardView[] }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Matériel du module">
      {cards.map((c) => (
        <li key={c.slug} className="card flex gap-3 p-3" data-gear={c.slug}>
          <div className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-black/25">
            <GameItemVisual slug={c.slug} kind={glyphKindOf(c.itemType ?? '', c.category)} className="size-14 text-dim" label={c.name} />
          </div>
          <div className="min-w-0 space-y-1">
            <p className="font-display text-sm font-medium leading-tight">{c.name}</p>
            <p className="text-xs text-muted">{c.itemType ?? 'Objet'}</p>
            <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
              {c.hasEntry && (
                <Link href={`/encyclopedie/${c.slug}`} className="underline underline-offset-2">
                  Fiche
                </Link>
              )}
              {c.strategyTab && (
                <Link
                  href={`/strategie?onglet=${c.strategyTab}&ajout=${encodeURIComponent(c.slug)}`}
                  className="underline underline-offset-2"
                >
                  {TAB_LABEL[c.strategyTab]}
                </Link>
              )}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Picture({ slug }: { slug: string }) {
  const src = useGameImage(slug);
  // eslint-disable-next-line @next/next/no-img-element -- fichier local du catalogue central
  return src ? <img src={src} alt="Objet à reconnaître" width={192} height={192} className="mx-auto size-40 object-contain" /> : null;
}

/** Quiz de reconnaissance visuelle : actif seulement si le serveur a fourni des questions (≥ 4 images validées), sinon note d'attente. */
export function VisualQuiz({ questions }: { questions: VisualQuestionView[] }) {
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  if (questions.length === 0)
    return (
      <section aria-labelledby="vq" className="card p-5" data-visual-quiz="inactive">
        <h2 id="vq" className="font-display text-lg font-medium">
          Reconnaissance visuelle
        </h2>
        <p className="mt-2 text-sm text-dim">
          Ce quiz s’activera automatiquement lorsque les images authentiques des objets de ce module seront disponibles. Il n’utilise jamais
          les silhouettes de repli.
        </p>
      </section>
    );
  const q = questions[i];
  if (!q)
    return (
      <section aria-labelledby="vq" className="card p-5" data-visual-quiz="done">
        <h2 id="vq" className="font-display text-lg font-medium">
          Reconnaissance visuelle
        </h2>
        <p className="mt-2 text-sm">
          Résultat : {score} / {questions.length}
        </p>
      </section>
    );
  return (
    <section aria-labelledby="vq" className="card space-y-3 p-5" data-visual-quiz="active">
      <h2 id="vq" className="font-display text-lg font-medium">
        Reconnaissance visuelle · {i + 1} / {questions.length}
      </h2>
      <Picture slug={q.imageSlug} />
      <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Quel est cet objet ?">
        {q.choices.map((c, k) => (
          <button
            key={c.slug}
            type="button"
            className="btn min-h-11"
            disabled={picked !== null}
            aria-pressed={picked === k}
            onClick={() => {
              setPicked(k);
              if (k === q.answer) setScore((s) => s + 1);
            }}
          >
            {c.name}
          </button>
        ))}
      </div>
      {picked !== null && (
        <p role="status" className="text-sm">
          {picked === q.answer ? 'Bonne réponse.' : `Non : c’était « ${q.choices[q.answer]?.name} ».`}{' '}
          <button
            type="button"
            className="btn btn-primary ml-2 min-h-11"
            onClick={() => {
              setI((x) => x + 1);
              setPicked(null);
            }}
          >
            Suivant
          </button>
        </p>
      )}
    </section>
  );
}
