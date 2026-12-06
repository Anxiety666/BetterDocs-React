'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Icon } from './icons';

const KEY = 'robrun.sidebar.collapsed';
const Ctx = createContext<{ collapsed: boolean; toggle: () => void }>({ collapsed: false, toggle: () => undefined });

/** Cadre de l'application : gère l'état replié/déplié de la barre latérale (mémorisé dans ce navigateur uniquement). */
export function ShellFrame({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try {
      // Lecture après le premier rendu : le HTML serveur est toujours « déplié » (pas de décalage d'hydratation).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (localStorage.getItem(KEY) === '1') setCollapsed(true);
    } catch {
      /* stockage indisponible : on garde l'état par défaut */
    }
  }, []);
  const toggle = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem(KEY, c ? '0' : '1');
      } catch {
        /* sans importance */
      }
      return !c;
    });
  return (
    <Ctx.Provider value={{ collapsed, toggle }}>
      <div
        data-collapsed={collapsed}
        className="group/shell min-h-screen lg:grid lg:grid-cols-[17rem_1fr] lg:transition-[grid-template-columns] lg:duration-200 lg:data-[collapsed=true]:grid-cols-[4.75rem_1fr]"
      >
        {children}
      </div>
    </Ctx.Provider>
  );
}

export function SidebarToggle() {
  const { collapsed, toggle } = useContext(Ctx);
  return (
    <button
      type="button"
      onClick={toggle}
      aria-expanded={!collapsed}
      aria-controls="navigation-principale"
      className="btn hidden !p-2 lg:inline-flex"
      title={collapsed ? 'Déplier le menu' : 'Replier le menu'}
    >
      <Icon name={collapsed ? 'chevronRight' : 'chevronLeft'} className="size-4" />
      <span className="sr-only">{collapsed ? 'Déplier le menu latéral' : 'Replier le menu latéral'}</span>
    </button>
  );
}
