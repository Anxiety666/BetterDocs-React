'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

/**
 * Infobulle explicative accessible : un bouton « ? » qui ouvre une courte explication (clic, toucher, clavier ; Échap ou clic
 * ailleurs pour fermer). Le texte reste lisible par un lecteur d'écran (`aria-describedby`). Aucune dépendance.
 */
export function Hint({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', close);
    return () => {
      document.removeEventListener('keydown', close);
      document.removeEventListener('pointerdown', close);
    };
  }, [open]);
  return (
    <span ref={root} className="relative inline-flex align-middle">
      <button
        type="button"
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        aria-label={`Explication : ${label}`}
        onClick={() => setOpen((o) => !o)}
        className="relative ml-1.5 inline-flex size-5 items-center after:absolute after:-inset-2 after:content-[''] justify-center rounded-full border border-line-strong text-xs text-dim transition-colors hover:border-fg hover:text-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
      >
        ?
      </button>
      {open && (
        <span
          id={id}
          role="tooltip"
          className="absolute left-0 top-full z-30 mt-2 w-72 max-w-[80vw] rounded-lg border border-line-strong bg-panel-2 p-3 text-left text-sm font-normal normal-case leading-relaxed tracking-normal text-fg shadow-lg"
        >
          {children}
        </span>
      )}
    </span>
  );
}
