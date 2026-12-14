'use client';

import Link from 'next/link';
import { useNavPrefs } from '@/lib/nav-prefs';
import { useFeedback } from './feedback';

export interface ShortcutRoute {
  href: string;
  label: string;
}

/**
 * « Mes raccourcis » : pages épinglées puis pages récentes, propres à ce navigateur et à ce compte (jamais envoyées au serveur).
 * N'affiche que des pages que le menu autorise déjà : les préférences ne donnent aucun droit.
 */
export function MyShortcuts({ userId, routes }: { userId: string; routes: ShortcutRoute[] }) {
  const fb = useFeedback();
  const { pins, recents, togglePin } = useNavPrefs(userId);
  const byHref = new Map(routes.map((r) => [r.href, r]));
  const pinned = pins.flatMap((h) => byHref.get(h) ?? []);
  const recent = recents.flatMap((h) => (pins.includes(h) || h === '/tableau-de-bord' ? [] : (byHref.get(h) ?? []))).slice(0, 4);
  if (pinned.length === 0 && recent.length === 0) return null;
  return (
    <section aria-labelledby="my-sc" className="space-y-2">
      <h2 id="my-sc" className="sr-only">
        Mes raccourcis
      </h2>
      <ul className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {pinned.map((r) => (
          <li key={r.href} className="shrink-0">
            <span className="btn !gap-0 !p-0">
              <Link href={r.href} className="inline-flex min-h-11 items-center gap-2 pl-3 pr-2 text-sm">
                <span aria-hidden="true" className="u-text">
                  ★
                </span>
                {r.label}
              </Link>
              <button
                type="button"
                aria-label={`Retirer ${r.label} des favoris`}
                onClick={() => {
                  togglePin(r.href);
                  fb.info(`« ${r.label} » retiré de vos raccourcis.`);
                }}
                className="grid min-h-11 min-w-9 place-items-center pr-1 text-xs text-muted hover:text-fg"
              >
                ✕
              </button>
            </span>
          </li>
        ))}
        {recent.map((r) => (
          <li key={r.href} className="shrink-0">
            <Link href={r.href} className="btn inline-flex min-h-11 items-center gap-2 text-sm text-dim">
              <span className="text-xs text-muted">Récent</span>
              {r.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
