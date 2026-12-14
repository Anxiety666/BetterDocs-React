'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Icon } from './icons';
import { GuideButton } from './welcome-guide';

export interface HelpItem {
  key: string;
  category: string;
  title: string;
  text: string;
  /** Exemple concret (commande, action) affiché en police à chasse fixe. */
  example?: string;
  href?: string;
  hrefLabel?: string;
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Centre d'aide : recherche instantanée dans tous les sujets, catégories, démarrage guidé. Le contenu est préparé côté serveur d'après les droits du membre. */
export function HelpCenter({
  items,
  categories,
  steps,
}: {
  items: HelpItem[];
  categories: string[];
  steps: { title: string; text: string; href: string }[];
}) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string | null>(null);
  const terms = norm(q).split(/\s+/).filter(Boolean);
  const shown = useMemo(
    () =>
      items.filter(
        (i) =>
          (!cat || i.category === cat) && terms.every((t) => norm(`${i.title} ${i.text} ${i.example ?? ''} ${i.category}`).includes(t)),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, cat, q],
  );
  const searching = terms.length > 0 || cat !== null;
  return (
    <div className="space-y-8">
      <form
        role="search"
        onSubmit={(e) => e.preventDefault()}
        className="flex items-center gap-3 rounded-xl border border-line-strong bg-panel px-4 focus-within:border-signal"
      >
        <Icon name="search" className="size-5 shrink-0 text-dim" />
        <label htmlFor="help-q" className="sr-only">
          Rechercher dans l’aide
        </label>
        <input
          id="help-q"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Une page, une commande, un mot du jeu…"
          maxLength={80}
          autoComplete="off"
          enterKeyHint="search"
          className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
        />
        {q && (
          <button type="button" className="btn min-h-11" onClick={() => setQ('')}>
            Effacer
          </button>
        )}
      </form>

      <nav aria-label="Catégories d’aide" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ul className="flex min-w-max gap-2 pb-1 sm:min-w-0 sm:flex-wrap">
          {[null, ...categories].map((c) => (
            <li key={c ?? 'all'}>
              <button
                type="button"
                aria-pressed={cat === c}
                onClick={() => setCat(c)}
                className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm lg:min-h-9 ${cat === c ? 'border-signal bg-panel-3 text-fg' : 'border-line bg-panel text-dim hover:text-fg'}`}
              >
                {c ?? 'Tout'}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      {!searching && (
        <section aria-labelledby="help-start" className="space-y-3" data-u="academy">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="help-start" className="sec-title">
              Premiers pas
            </h2>
            <GuideButton className="btn btn-primary min-h-11">
              <Icon name="info" className="size-4" /> Lancer le guide de bienvenue
            </GuideButton>
          </div>
          <ol className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            {steps.map((s, i) => (
              <li key={s.href}>
                <Link href={s.href} className="tile h-full min-h-28">
                  <span className="stat-num u-text">{i + 1}</span>
                  <span className="font-medium">{s.title}</span>
                  <span className="text-xs text-dim">{s.text}</span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section aria-label="Sujets d’aide" className="space-y-3">
        <p className="text-sm text-dim tabular-nums" aria-live="polite">
          {shown.length} sujet{shown.length > 1 ? 's' : ''}
          {searching && ' correspondant à votre recherche'}
        </p>
        {shown.length === 0 ? (
          <div className="card space-y-2 p-5 text-sm text-dim">
            <p className="font-medium text-fg">Aucun sujet ne correspond.</p>
            <p>Essayez un mot plus simple, ou posez la question à l’assistant : il répond d’après l’encyclopédie.</p>
            <Link
              href={`/zobium-intelligence${q ? `?q=${encodeURIComponent(q.slice(0, 200))}` : ''}`}
              className="btn btn-primary min-h-11 w-fit"
            >
              Demander à ZOBIUM INTELLIGENCE
            </Link>
          </div>
        ) : (
          <ul className="space-y-2">
            {shown.map((i) => (
              <li key={i.key}>
                <details className="card group px-4 py-1" open={shown.length <= 3 && searching}>
                  <summary className="flex py-3 cursor-pointer list-none flex-wrap items-center justify-between gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
                    <span>{i.title}</span>
                    <span className="text-xs font-normal text-muted">{i.category}</span>
                  </summary>
                  <p className="mt-2 max-w-[68ch] text-sm leading-relaxed text-dim">{i.text}</p>
                  {i.example && (
                    <p className="mt-2 w-fit max-w-full overflow-x-auto rounded bg-panel-2 px-2 py-1 font-mono text-xs">{i.example}</p>
                  )}
                  {i.href && (
                    <Link href={i.href} className="btn mt-3 min-h-11 w-fit">
                      {i.hrefLabel ?? 'Ouvrir'}
                    </Link>
                  )}
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
