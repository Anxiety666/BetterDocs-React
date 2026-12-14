'use client';

import { useFeedback } from '../feedback';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Icon } from '../icons';

/** Favoris et consultations récentes : stockés dans le navigateur (aucune donnée personnelle côté serveur). */
const FAV_STORE = 'robrun.wiki.fav.v1';
const REC_STORE = 'robrun.wiki.recent.v1';
interface Ref {
  slug: string;
  name: string;
  kind: string;
}
const listeners = new Set<() => void>();
const parse = (raw: string): Ref[] => {
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v)
      ? (v as (Partial<Ref> | null)[]).filter((r): r is Ref => typeof r?.slug === 'string' && typeof r.name === 'string').slice(0, 60)
      : [];
  } catch {
    return [];
  }
};
const write = (store: string, v: Ref[]) => {
  localStorage.setItem(store, JSON.stringify(v.slice(0, 60)));
  listeners.forEach((l) => l());
};
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  window.addEventListener('storage', cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener('storage', cb);
  };
};
/** Instantané = chaîne stockée (stable tant que rien ne change) ; le tableau est dérivé par useMemo. */
const useStored = (store: string): Ref[] => {
  const raw = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(store) ?? '[]',
    () => '[]',
  );
  return useMemo(() => parse(raw), [raw]);
};

export function FavoriteButton({ entry }: { entry: Ref }) {
  const favs = useStored(FAV_STORE);
  const fb = useFeedback();
  const on = favs.some((f) => f.slug === entry.slug);
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => {
        write(FAV_STORE, on ? favs.filter((f) => f.slug !== entry.slug) : [entry, ...favs]);
        fb.success(on ? 'Retirée de vos favoris.' : 'Ajoutée à vos favoris (enregistrés sur cet appareil).');
      }}
      className="btn min-h-11"
    >
      {on ? '★ Dans mes favoris' : '☆ Ajouter aux favoris'}
    </button>
  );
}

/** Enregistre la fiche consultée dans « récemment consultés » (navigateur uniquement). */
export function TrackView({ entry }: { entry: Ref }) {
  const { slug, name, kind } = entry;
  useEffect(() => {
    const rec = parse(localStorage.getItem(REC_STORE) ?? '[]').filter((r) => r.slug !== slug);
    write(REC_STORE, [{ slug, name, kind }, ...rec].slice(0, 12));
  }, [slug, name, kind]);
  return null;
}

const KIND_FR: Record<string, string> = {
  ITEM: 'Objet',
  KEY: 'Clé',
  WEAPON: 'Arme',
  ARMOR: 'Protection',
  VEHICLE: 'Véhicule',
  HEIST: 'Braquage',
  GUIDE: 'Guide',
  TIP: 'Astuce',
  GLOSSARY: 'Glossaire',
  MECHANIC: 'Mécanique',
  LOCATION: 'Lieu',
};

export function MyShortcuts() {
  const favs = useStored(FAV_STORE);
  const recents = useStored(REC_STORE);
  if (favs.length === 0 && recents.length === 0) return null;
  const list = (title: string, items: Ref[]) =>
    items.length > 0 && (
      <div className="min-w-0">
        <h2 className="text-sm font-medium text-dim">{title}</h2>
        <ul className="mt-2 flex flex-wrap gap-2">
          {items.slice(0, 8).map((r) => (
            <li key={r.slug}>
              <Link
                href={`/encyclopedie/${r.slug}`}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-panel px-3 text-sm hover:text-fg lg:min-h-9"
              >
                <span className="truncate">{r.name}</span>
                <span className="text-xs text-muted">{KIND_FR[r.kind] ?? ''}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <section aria-label="Mes raccourcis" className="grid gap-4 sm:grid-cols-2">
      {list('Mes favoris', favs)}
      {list('Consultés récemment', recents)}
    </section>
  );
}

interface Suggestion {
  slug: string;
  kind: string;
  name: string;
  nameEn: string;
}
/** Champ de recherche avec autocomplétion (clavier : flèches, Entrée, Échap). Sans JavaScript, le formulaire reste fonctionnel (GET). */
export function WikiSearchBox({ initial = '', autoFocus = false }: { initial?: string; autoFocus?: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState(initial);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const listId = useId();
  const seq = useRef(0);

  useEffect(() => {
    if (q.trim().length < 2) return;
    const n = ++seq.current;
    const t = setTimeout(() => {
      fetch(`/api/wiki/suggest?q=${encodeURIComponent(q.trim())}`)
        .then((r) => (r.ok ? (r.json() as Promise<{ suggestions: Suggestion[] }>) : { suggestions: [] }))
        .then((d) => {
          if (n === seq.current) {
            setItems(d.suggestions);
            setActive(-1);
          }
        })
        .catch(() => undefined);
    }, 160);
    return () => clearTimeout(t);
  }, [q]);
  const shown = open && q.trim().length >= 2 ? items : [];

  return (
    <form action="/encyclopedie/recherche" role="search" className="relative" onSubmit={() => setOpen(false)}>
      <label htmlFor={`${listId}-q`} className="sr-only">
        Rechercher dans l’encyclopédie
      </label>
      <div className="flex items-center gap-3 rounded-xl border border-line-strong bg-panel px-4 focus-within:border-signal">
        <Icon name="search" className="size-5 shrink-0 text-dim" />
        <input
          id={`${listId}-q`}
          name="q"
          value={q}
          autoFocus={autoFocus}
          autoComplete="off"
          maxLength={80}
          role="combobox"
          aria-expanded={shown.length > 0}
          aria-controls={listId}
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          placeholder="Une clé, une arme, un braquage…"
          onChange={(ev) => {
            setQ(ev.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(ev) => {
            const pressed = ev.key;
            if (pressed === 'ArrowDown' && shown.length) {
              ev.preventDefault();
              setActive((a) => Math.min(a + 1, shown.length - 1));
            } else if (pressed === 'ArrowUp' && shown.length) {
              ev.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (pressed === 'Enter' && active >= 0 && shown[active]) {
              ev.preventDefault();
              router.push(`/encyclopedie/${shown[active].slug}`);
            } else if (pressed === 'Escape') setOpen(false);
          }}
          className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
        />
        <button type="submit" className="btn btn-primary min-h-11 shrink-0">
          Chercher
        </button>
      </div>
      {shown.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Suggestions"
          className="absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-xl border border-line-strong bg-panel shadow-2xl"
        >
          {shown.map((s, i) => (
            <li key={s.slug} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <Link
                href={`/encyclopedie/${s.slug}`}
                className={`flex min-h-12 items-center justify-between gap-3 px-4 py-2 ${i === active ? 'bg-panel-3' : ''}`}
                onMouseMove={() => setActive(i)}
              >
                <span className="min-w-0 truncate text-sm">{s.name}</span>
                <span className="shrink-0 text-xs text-muted">{KIND_FR[s.kind] ?? ''}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
