'use client';

import { useEffect, useState, type ReactNode } from 'react';

const KEY = 'robrun.nav.groups.v1';

function readAll(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

/**
 * Catégorie repliable du menu. L'état (ouvert/fermé) est mémorisé dans ce navigateur ; la catégorie qui contient la page
 * courante est toujours ouverte au chargement (on ne cache jamais l'endroit où l'on se trouve).
 */
export function NavSection({
  id,
  title,
  hasCurrent,
  defaultOpen,
  children,
}: {
  id: string;
  title: string;
  hasCurrent: boolean;
  defaultOpen: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen || hasCurrent);
  useEffect(() => {
    const saved = readAll()[id];
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lecture unique du navigateur au montage
    if (typeof saved === 'boolean') setOpen(hasCurrent ? true : saved);
  }, [id, hasCurrent]);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...readAll(), [id]: next }));
    } catch {
      /* stockage indisponible : l'état reste valable pour cette page */
    }
  };
  return (
    <section aria-label={title}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={`nav-g-${id}`}
        className="nav-cat group-data-[collapsed=true]/shell:lg:sr-only mb-1 mt-1 flex min-h-9 w-full items-center justify-between text-left"
      >
        <span>{title}</span>
        <span aria-hidden="true" className={`text-xs transition-transform duration-150 ${open ? 'rotate-90' : ''}`}>
          ›
        </span>
      </button>
      <div id={`nav-g-${id}`} hidden={!open} className="group-data-[collapsed=true]/shell:lg:!block">
        {children}
      </div>
    </section>
  );
}
