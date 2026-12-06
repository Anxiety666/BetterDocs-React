'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from '../icons';

/** Fenêtre modale native (<dialog>) : focus piégé, Échap, fermeture au clic sur le fond. */
export function Modal({ title, onClose, children, labelId }: { title: string; onClose: () => void; children: ReactNode; labelId: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={labelId}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      className="card m-auto max-h-[92vh] w-[min(34rem,calc(100vw-1rem))] overflow-y-auto !bg-panel p-0 text-fg backdrop:bg-black/70"
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <h2 id={labelId} className="text-lg font-black uppercase tracking-wide">
            {title}
          </h2>
          <button type="button" className="btn !p-2" aria-label="Fermer" onClick={() => ref.current?.close()}>
            <Icon name="close" className="size-4" />
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </dialog>
  );
}
