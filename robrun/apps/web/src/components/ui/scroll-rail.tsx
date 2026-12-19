'use client';

import { useEffect, useRef, type ReactNode, type RefObject } from 'react';

/**
 * Rail de navigation à défilement horizontal (onglets, puces de catégories) avec indication de défilement : un dégradé de bord
 * n'apparaît que du côté où il reste du contenu (`data-more-start` / `data-more-end`), et l'élément courant (`aria-current`)
 * est amené dans la vue au chargement. Purement présentationnel : aucune règle, aucune permission.
 */
export function useScrollHints<T extends HTMLElement>(ref: RefObject<T | null>, currentSelector = '[aria-current]') {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      el.toggleAttribute('data-more-start', el.scrollLeft > 4);
      el.toggleAttribute('data-more-end', max > 4 && el.scrollLeft < max - 4);
    };
    const current = el.querySelector<HTMLElement>(currentSelector);
    if (current) {
      const target = current.offsetLeft - (el.clientWidth - current.offsetWidth) / 2;
      el.scrollLeft = Math.max(0, target);
    }
    update();
    el.addEventListener('scroll', update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', update);
      ro.disconnect();
    };
  }, [ref, currentSelector]);
}

export function ScrollRail({ label, className = '', children }: { label: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useScrollHints(ref);
  return (
    <nav ref={ref} aria-label={label} className={`scroll-rail ${className}`}>
      {children}
    </nav>
  );
}
