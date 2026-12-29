import Link from 'next/link';

export interface AdminGuideProps {
  /** À quoi sert la page, en une phrase simple. */
  purpose: string;
  /** Ce qui se passe quand on agit (conséquence concrète). */
  effect: string;
  /** Garde-fous : ce qui n'arrive jamais sans confirmation. */
  safety: string;
  /** Actions les plus courantes, en premier. */
  actions?: { label: string; href: string }[];
}

/**
 * Bandeau d'aide des pages d'administration, pour une personne non technique : à quoi ça sert, ce que ça change, ce qui est protégé.
 * Replié sur téléphone (pour ne pas repousser l'essentiel sous la ligne de flottaison), ouvert sur grand écran.
 */
export function AdminGuide({ purpose, effect, safety, actions }: AdminGuideProps) {
  const body = (
    <dl className="grid gap-3 text-sm md:grid-cols-3">
      <div>
        <dt className="text-xs text-muted">À quoi ça sert</dt>
        <dd className="mt-0.5 text-dim">{purpose}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted">Ce que ça change</dt>
        <dd className="mt-0.5 text-dim">{effect}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted">Ce qui est protégé</dt>
        <dd className="mt-0.5 text-dim">{safety}</dd>
      </div>
    </dl>
  );
  return (
    <aside aria-label="Aide sur cette page" className="mb-5 space-y-3" data-u="admin">
      {/* Replié partout : l'essentiel (l'action) passe en premier ; l'explication reste à un clic. */}
      <details className="group/guide rounded-xl bg-white/[0.03] px-4">
        <summary className="flex min-h-11 cursor-pointer select-none list-none items-center gap-2 text-sm text-dim hover:text-fg [&::-webkit-details-marker]:hidden">
          <span aria-hidden="true" className="inline-block transition-transform duration-150 group-open/guide:rotate-90">
            ›
          </span>
          À quoi sert cette page ?
        </summary>
        <div className="pb-3 pt-1">{body}</div>
      </details>
      {actions && actions.length > 0 && (
        <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0" aria-label="Actions courantes">
          {actions.map((a) => (
            <li key={a.href} className="shrink-0">
              <Link href={a.href} className="chip chip-u !min-h-11 hover:brightness-125 lg:!min-h-9">
                {a.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
