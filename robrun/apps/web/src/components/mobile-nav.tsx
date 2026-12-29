'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './icons';

export interface TabItem {
  href: string;
  label: string;
  icon: IconName;
  /** Préfixes d'adresses qui rendent l'onglet actif (par défaut : son adresse). */
  match?: string[];
}

/**
 * Barre d'onglets du téléphone (zone du pouce) + feuille de menu complète. Les onglets ne sont rendus que pour les pages
 * déjà autorisées (calculé côté serveur) ; le contrôle d'accès réel reste fait par chaque page.
 */
export function MobileNav({ tabs, children }: { tabs: TabItem[]; children: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Ferme la feuille quand on change de page.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!open) return;
    // Fenêtre modale : le focus y entre, y reste (Tab/Maj+Tab bouclent) et revient au déclencheur à la fermeture.
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return setOpen(false);
      if (e.key !== 'Tab' || !sheet.current) return;
      const items = [
        ...sheet.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input, select, textarea, summary, [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((el) => el.offsetParent !== null);
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === sheet.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    sheet.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      opener?.focus();
    };
  }, [open]);

  // Clavier virtuel : pendant la saisie, la barre du bas s'efface pour laisser la place au champ et aux réponses.
  useEffect(() => {
    const typing = (el: EventTarget | null) =>
      el instanceof HTMLElement &&
      (el.matches('textarea, select') || (el instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit'].includes(el.type)));
    const on = (e: FocusEvent) => typing(e.target) && (document.documentElement.dataset.typing = '1');
    const off = () => delete document.documentElement.dataset.typing;
    document.addEventListener('focusin', on);
    document.addEventListener('focusout', off);
    return () => {
      document.removeEventListener('focusin', on);
      document.removeEventListener('focusout', off);
      off();
    };
  }, []);

  const isActive = (t: TabItem) => (t.match ?? [t.href]).some((p) => pathname === p || pathname.startsWith(`${p}/`));

  return (
    <div className="lg:hidden">
      {open && (
        <div className="fixed inset-0 z-40" role="presentation">
          <button type="button" aria-label="Fermer le menu" className="absolute inset-0 bg-black/70" onClick={() => setOpen(false)} />
          <div
            ref={sheet}
            id="menu-mobile"
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            tabIndex={-1}
            className="absolute inset-x-0 bottom-0 max-h-[88dvh] overflow-y-auto overscroll-contain pk-bg pk-couloir rounded-t-3xl bg-panel p-5 pb-28 shadow-[0_-20px_60px_-20px_rgb(0_0_0/0.9)] outline-none"
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/15" aria-hidden="true" />
            {children}
          </div>
        </div>
      )}
      <nav
        aria-label="Navigation rapide"
        className="tabbar fixed inset-x-0 bottom-0 z-50 border-t border-white/5 bg-ink/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl"
      >
        <ul className="mx-auto grid max-w-lg" style={{ gridTemplateColumns: `repeat(${tabs.length + 1}, minmax(0, 1fr))` }}>
          {tabs.map((t) => {
            const active = !open && isActive(t);
            return (
              <li key={t.href}>
                <Link
                  href={t.href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium ${active ? 'text-fg' : 'text-muted'}`}
                >
                  <span
                    className={`grid h-7 w-12 place-items-center rounded-full transition-colors ${active ? 'bg-crimson/35 text-signal' : ''}`}
                  >
                    <Icon name={t.icon} className="size-[18px]" />
                  </span>
                  {t.label}
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              aria-expanded={open}
              aria-controls="menu-mobile"
              aria-label="Menu"
              onClick={() => setOpen((v) => !v)}
              className={`flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-xs font-medium ${open ? 'text-fg' : 'text-muted'}`}
            >
              <span className={`grid h-7 w-12 place-items-center rounded-full ${open ? 'bg-crimson/35 text-signal' : ''}`}>
                <Icon name={open ? 'close' : 'menu'} className="size-[18px]" />
              </span>
              Menu
            </button>
          </li>
        </ul>
      </nav>
    </div>
  );
}
