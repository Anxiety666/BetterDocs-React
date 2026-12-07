'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './icons';

const KEY = 'robrun.guide.v1';
const OPEN_EVENT = 'robrun:open-guide';

export interface GuideStep {
  title: string;
  body: string;
  /** Page à visiter pour cette étape (facultatif). */
  href?: string;
  cta?: string;
}

/**
 * Guide de première connexion : étapes courtes adaptées aux accès du membre, ignorable à tout moment, rouvrable depuis l'aide ou le menu.
 * L'état « déjà vu » est mémorisé dans ce navigateur uniquement (aucune donnée personnelle envoyée au serveur).
 */
export function WelcomeGuide({ steps }: { steps: GuideStep[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);

  useEffect(() => {
    let seen = false;
    try {
      seen = localStorage.getItem(KEY) === 'done';
    } catch {
      /* stockage indisponible : on propose le guide une fois par visite */
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!seen) setOpen(true);
    const reopen = () => {
      setI(0);
      setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, reopen);
    return () => window.removeEventListener(OPEN_EVENT, reopen);
  }, []);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const finish = () => {
    try {
      localStorage.setItem(KEY, 'done');
    } catch {
      /* sans importance */
    }
    setOpen(false);
  };
  const step = steps[i];
  if (!step) return null;
  const last = i === steps.length - 1;
  return (
    <dialog
      ref={ref}
      aria-labelledby="guide-titre"
      onCancel={(e) => {
        e.preventDefault();
        finish();
      }}
      className="card m-auto w-[min(34rem,calc(100vw-1.5rem))] !bg-panel p-0 text-fg backdrop:bg-black/70"
    >
      <div className="space-y-5 p-6">
        <div className="flex items-start justify-between gap-4">
          <p className="text-sm text-dim tabular-nums">
            Guide · étape {i + 1} sur {steps.length}
          </p>
          <button type="button" className="btn !p-2" aria-label="Fermer le guide" onClick={finish}>
            <Icon name="close" className="size-4" />
          </button>
        </div>
        <div>
          <h2 id="guide-titre" className="text-xl font-display font-medium">
            {step.title}
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-dim">{step.body}</p>
          {step.href && (
            <Link href={step.href} onClick={finish} className="mt-3 inline-block text-sm underline hover:text-signal">
              {step.cta ?? 'Ouvrir la page'}
            </Link>
          )}
        </div>
        <div className="flex gap-1.5" aria-hidden="true">
          {steps.map((s, n) => (
            <span key={s.title} className={`h-1 flex-1 rounded-full ${n <= i ? 'bg-crimson' : 'bg-line'}`} />
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" className="text-sm text-dim underline hover:text-fg" onClick={finish}>
            Passer le guide
          </button>
          <div className="flex gap-2">
            {i > 0 && (
              <button type="button" className="btn" onClick={() => setI(i - 1)}>
                Précédent
              </button>
            )}
            <button type="button" className="btn btn-primary" onClick={() => (last ? finish() : setI(i + 1))}>
              {last ? 'Terminer' : 'Suivant'}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}

/** Bouton qui rouvre le guide (menu, page d'aide). */
export function GuideButton({ children, className = 'btn', label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <button
      type="button"
      className={className}
      aria-label={label}
      title={label}
      onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
    >
      {children}
    </button>
  );
}
