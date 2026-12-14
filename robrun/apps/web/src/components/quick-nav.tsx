'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Icon } from './icons';

export interface QuickNavItem {
  href: string;
  label: string;
  description: string;
  group: string;
}

const EVENT = 'robrun:quicknav';
/** Insensible à la casse et aux accents (« operations » trouve « Opérations »). */
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
};

/** Bouton « Aller à une page » (barre latérale et menu mobile). */
export function QuickNavButton() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(EVENT))}
      aria-haspopup="dialog"
      title="Aller à une page (Ctrl + K)"
      className="flex min-h-11 w-full items-center gap-3 rounded-lg border border-line bg-panel px-3 text-sm text-dim transition-colors hover:text-fg lg:min-h-9"
    >
      <Icon name="search" className="size-4 shrink-0" />
      <span className="flex-1 text-left">Aller à une page</span>
      <kbd className="hidden rounded border border-line px-1.5 font-mono text-xs text-muted lg:inline">Ctrl K</kbd>
    </button>
  );
}

/** Bouton-icône de la barre supérieure du téléphone. */
export function QuickNavIconButton() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(EVENT))}
      aria-haspopup="dialog"
      aria-label="Rechercher une page"
      className="btn !min-h-11 !min-w-11 !rounded-full !p-0"
    >
      <Icon name="search" className="size-[18px]" />
    </button>
  );
}

/**
 * Recherche rapide de page : Ctrl/⌘ + K, ou « / » hors d'un champ de saisie. Flèches pour choisir, Entrée pour ouvrir, Échap pour fermer.
 * Ne propose que les pages déjà autorisées dans le menu ; le contrôle d'accès réel reste fait par chaque page, côté serveur.
 */
export function QuickNavDialog({ items, current }: { items: QuickNavItem[]; current: string }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();

  const results = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean);
    if (words.length === 0) return items;
    return items.filter((i) => {
      const hay = fold(`${i.label} ${i.description} ${i.group}`);
      return words.every((w) => hay.includes(w));
    });
  }, [items, q]);

  const close = () => ref.current?.close();
  const go = (href: string) => {
    close();
    if (href !== current) router.push(href);
  };

  useEffect(() => {
    const open = () => {
      setQ('');
      setActive(0);
      if (ref.current && !ref.current.open) ref.current.showModal();
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (ref.current?.open) ref.current.close();
        else open();
      } else if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !isTyping(e.target) && !ref.current?.open) {
        e.preventDefault();
        open();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener(EVENT, open);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(EVENT, open);
    };
  }, []);

  const safeActive = Math.min(active, Math.max(results.length - 1, 0));
  return (
    <dialog
      ref={ref}
      aria-label="Aller à une page"
      onClick={(e) => e.target === ref.current && close()}
      className="m-auto mt-[12vh] w-[min(36rem,calc(100vw-1.5rem))] rounded-xl border border-line bg-panel p-0 text-fg shadow-2xl backdrop:bg-black/60"
    >
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Icon name="search" className="size-4 shrink-0 text-dim" />
        <input
          autoFocus
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, results.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === 'Enter' && results[safeActive]) {
              e.preventDefault();
              go(results[safeActive].href);
            }
          }}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={results[safeActive] ? `${listId}-${safeActive}` : undefined}
          aria-label="Rechercher une page"
          placeholder="Finances, opérations, permissions…"
          className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
        />
        <button type="button" onClick={close} className="btn !min-h-9 !px-2.5 text-xs">
          Échap
        </button>
      </div>
      <ul id={listId} role="listbox" aria-label="Pages" className="max-h-[50vh] overflow-y-auto p-2">
        {results.length === 0 && <li className="px-3 py-6 text-center text-sm text-dim">Aucune page ne correspond à « {q} ».</li>}
        {results.map((r, i) => (
          <li
            key={r.href}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === safeActive}
            onMouseMove={() => setActive(i)}
            onClick={() => go(r.href)}
            className={`flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 ${
              i === safeActive ? 'bg-panel-3 text-fg' : 'text-dim'
            }`}
          >
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{r.label}</span>
              <span className="block truncate text-xs text-muted">{r.description}</span>
            </span>
            <span className="shrink-0 text-xs text-muted">{r.href === current ? 'Page actuelle' : r.group}</span>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
