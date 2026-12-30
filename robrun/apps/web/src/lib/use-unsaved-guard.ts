'use client';

import { useEffect } from 'react';

export const UNSAVED_MESSAGE = 'Vous avez des modifications non enregistrées. Quitter cette page sans les enregistrer ?';

/**
 * Prévient avant de perdre un formulaire modifié : fermeture/rechargement de l'onglet (`beforeunload`)
 * ET clic sur un lien interne du site (navigation côté client qui ne déclenche pas `beforeunload`).
 * N'écrit rien, ne bloque jamais l'enregistrement ; sans modification (`dirty` faux), aucun effet.
 */
export function useUnsavedGuard(dirty: boolean): void {
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest('a[href]');
      if (!a) return;
      const href = a.getAttribute('href') ?? '';
      if (a.getAttribute('target') === '_blank' || href.startsWith('#') || !href.startsWith('/')) return;
      if (!window.confirm(UNSAVED_MESSAGE)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty]);
}
