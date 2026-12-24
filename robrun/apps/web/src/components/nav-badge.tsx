'use client';

import { useEffect, useState } from 'react';
import { NOTIF_CHANGED } from './notifications-center';

/** Pastille de notifications non lues de la navigation : relevé léger (compteur seul) toutes les 90 s et à chaque changement. */
export function NavBadge() {
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const res = await fetch('/api/notifications/count', { credentials: 'same-origin' });
        if (!res.ok) return;
        const b = (await res.json()) as { unread?: number };
        if (alive && typeof b.unread === 'number') setN(b.unread);
      } catch {
        /* hors ligne : on garde la valeur précédente */
      }
    };
    void poll();
    const t = setInterval(() => void poll(), 90_000);
    const onChange = () => void poll();
    window.addEventListener(NOTIF_CHANGED, onChange);
    return () => {
      alive = false;
      clearInterval(t);
      window.removeEventListener(NOTIF_CHANGED, onChange);
    };
  }, []);
  if (n <= 0) return null;
  return (
    <span
      className="ml-auto rounded-full bg-crimson px-1.5 text-xs font-medium tabular-nums text-fg group-data-[collapsed=true]/shell:lg:hidden"
      aria-label={`${n} non lue${n > 1 ? 's' : ''}`}
    >
      {n > 99 ? '99+' : n}
    </span>
  );
}
