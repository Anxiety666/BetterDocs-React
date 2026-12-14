import Link from 'next/link';

export interface SetupItem {
  id: string;
  title: string;
  /** Pourquoi c'est utile, en une phrase, sans jargon. */
  why: string;
  done: boolean;
  href: string;
  action: string;
}

/**
 * « Premiers réglages » du centre d'administration : ce qu'il reste à configurer pour que le bot soit utile, dans l'ordre conseillé.
 * Lecture seule : chaque ligne mène à la page qui fait le réglage ; rien n'est modifié ici et rien n'est activé automatiquement.
 */
export function SetupChecklist({ items }: { items: SetupItem[] }) {
  if (items.length === 0) return null;
  const done = items.filter((i) => i.done).length;
  const allDone = done === items.length;
  const next = items.find((i) => !i.done);
  return (
    <section aria-labelledby="setup-title" className="card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="setup-title" className="text-lg font-display font-medium">
          Premiers réglages
        </h2>
        <p className="text-sm text-dim" role="status">
          {allDone ? 'Tout est en place.' : `${done} sur ${items.length} terminés`}
        </p>
      </div>
      <div
        className="mt-3 h-1.5 overflow-hidden rounded-full bg-line"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={items.length}
        aria-valuenow={done}
        aria-label="Avancement des premiers réglages"
      >
        <div className="h-full rounded-full bg-signal" style={{ width: `${(done / items.length) * 100}%` }} />
      </div>
      {next && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--u-soft)] p-4">
          <div className="min-w-0">
            <p className="text-xs text-dim">Prochaine étape</p>
            <p className="text-sm font-medium">{next.title}</p>
            <p className="text-sm text-dim">{next.why}</p>
          </div>
          <Link href={next.href} className="btn btn-primary flex min-h-11 items-center lg:min-h-9">
            {next.action}
          </Link>
        </div>
      )}
      <details className="group mt-3">
        <summary className="flex min-h-11 cursor-pointer list-none items-center text-sm text-dim [&::-webkit-details-marker]:hidden">
          <span className="group-open:hidden">Voir toutes les étapes ({items.length})</span>
          <span className="hidden group-open:inline">Masquer les étapes</span>
        </summary>
        <ul className="divide-y divide-line">
          {items.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="flex min-w-0 items-start gap-3">
                <span
                  aria-hidden
                  className={`mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full text-xs ${i.done ? 'bg-signal/20 text-signal' : 'border border-line-strong text-dim'}`}
                >
                  {i.done ? '✓' : ''}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {i.title}
                    <span className="sr-only"> : {i.done ? 'fait' : 'à faire'}</span>
                  </p>
                  <p className="text-sm text-dim">{i.why}</p>
                </div>
              </div>
              {!i.done && (
                <Link href={i.href} className="btn flex min-h-11 items-center lg:min-h-9">
                  {i.action}
                </Link>
              )}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
